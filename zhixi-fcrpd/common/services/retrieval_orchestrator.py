"""Coordinate parallel retrieval across internal knowledge base and web sources."""

from __future__ import annotations

import time
from typing import Any, Dict, Iterable, List, Sequence, Tuple

import httpx
from common.langchain_compat import Document, TavilySearch

from common.tools import web_search_tool, tavily_key_pool

_WEB_CACHE: Dict[Tuple[str, ...], Tuple[float, List[Document]]] = {}
_WEB_CACHE_TTL = 180.0


def _is_rate_limit_error(exc: Exception) -> bool:
    """
    判断异常是否为 Tavily API 额度用尽错误

    检查：
    - HTTP 429 (Too Many Requests)
    - HTTP 402 (Payment Required)
    - 错误消息中包含限流关键词
    """
    # 检查 HTTP 状态码
    if isinstance(exc, httpx.HTTPStatusError):
        if exc.response.status_code in [429, 402]:
            return True

    # 检查错误消息
    error_msg = str(exc).lower()
    rate_limit_keywords = [
        "rate limit",
        "monthly limit",
        "quota exceeded",
        "limit exceeded",
        "too many requests",
    ]
    return any(keyword in error_msg for keyword in rate_limit_keywords)


def _cache_web_get(queries: Sequence[str]) -> List[Document]:
    key = tuple(queries)
    payload = _WEB_CACHE.get(key)
    if not payload:
        return []
    ts, docs = payload
    if time.time() - ts > _WEB_CACHE_TTL:
        return []
    # shallow copy to avoid metadata mutation leaking
    return [
        Document(page_content=d.page_content, metadata=dict(d.metadata))
        for d in docs
    ]


def _cache_web_set(queries: Sequence[str], docs: List[Document]) -> None:
    key = tuple(queries)
    _WEB_CACHE[key] = (
        time.time(),
        [Document(page_content=d.page_content, metadata=dict(d.metadata)) for d in docs],
    )


async def _fetch_web_docs(expanded_queries: Sequence[str]) -> List[Document]:
    """
    从 Tavily 获取网络搜索结果

    支持：
    - 多 API key 自动轮询和降级
    - 缓存机制
    - 错误恢复
    """
    if TavilySearch is None or web_search_tool is None:
        # 如果未安装 langchain-tavily 或未配置 API key，则跳过联网搜索
        return []
    if web_search_tool is None:
        return []

    cached = _cache_web_get(expanded_queries)
    if cached:
        return cached

    snippets: List[Dict[str, Any]] = []

    for query in expanded_queries:
        # 如果没有 key pool，使用默认的 web_search_tool
        if tavily_key_pool is None:
            try:
                result = await web_search_tool.ainvoke({"query": query})
                if isinstance(result, dict):
                    snippets.extend(result.get("results", []))
            except Exception as exc:
                print(f"[tavily] Request failed: {exc}")
            continue

        # 有 key pool，使用增强的重试逻辑
        max_attempts = tavily_key_pool.get_available_count()
        if max_attempts == 0:
            print(f"[tavily] All keys exhausted, skipping query: {query[:50]}...")
            continue

        success = False
        for attempt in range(max_attempts):
            current_key = tavily_key_pool.get_next_key()
            if not current_key:
                print(f"[tavily] No available keys for query: {query[:50]}...")
                break

            try:
                # 使用当前 key 创建临时工具实例
                tool = TavilySearch(tavily_api_key=current_key, max_results=3)
                result = await tool.ainvoke({"query": query})

                # ✅ 成功，添加结果
                if isinstance(result, dict):
                    snippets.extend(result.get("results", []))
                success = True
                break

            except Exception as exc:
                # 判断是否为额度用尽错误
                if _is_rate_limit_error(exc):
                    tavily_key_pool.mark_key_failed(current_key)
                    remaining = tavily_key_pool.get_available_count()
                    print(f"[tavily] Key exhausted, {remaining} keys remaining, retrying... (attempt {attempt + 1}/{max_attempts})")
                    continue  # 🔄 自动重试下一个 key
                else:
                    # 其他错误（网络问题等），不标记 key 为失败
                    print(f"[tavily] Request error: {type(exc).__name__}: {str(exc)[:100]}")
                    break  # 不重试，继续下一个查询

        if not success:
            print(f"[tavily] Failed to fetch results for query: {query[:50]}...")

    # 解析结果
    docs: List[Document] = []
    for item in snippets:
        if not isinstance(item, dict):
            continue
        content = item.get("content")
        if not content:
            continue
        url = item.get("url", "网络来源")
        metadata = {
            "source": url,
            "source_url": url,
            "title": item.get("title", ""),
            "source_type": "web",
        }
        docs.append(Document(page_content=content, metadata=metadata))

    _cache_web_set(expanded_queries, docs)
    return docs


async def gather_network_sources(
    queries: Sequence[str],
    llm,
) -> Dict[str, List[Document]]:
    """Fetch Tavily web search results."""
    if not queries:
        return {"web_docs": []}

    try:
        web_docs = await _fetch_web_docs(queries)
    except Exception as exc:  # pragma: no cover - best effort
        print(f"[retrieval_orchestrator] Web search failed: {exc}")
        web_docs = []

    return {"web_docs": web_docs}
