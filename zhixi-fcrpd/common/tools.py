# 文件路径: 开发版本/common/tools.py
# 描述: 存放全系统可复用的、原子化的基础能力工具
import os
import threading
from typing import List, Optional, Set
from langchain_core.tools import tool
from common.langchain_compat import SimpleJsonOutputParser

# 引用项目内的核心组件和Prompt
from common.components import get_core_components, format_docs_for_context
from common.prompts import CLASSIFIER_PROMPT, DECOMPOSER_PROMPT, KNOWLEDGE_BASE_QA_PROMPT
from common.langchain_compat import StrOutputParser, TavilySearch

# --- “原子”工具定义 ---

@tool
def simple_knowledge_base_qa(query: str) -> str:
    """
    一个基础的RAG工具，当需要根据内部知识库回答一个简单、明确的问题时使用。
    输入是一个问题，输出是基于知识库的直接回答。
    """
    # 在通用环境下避免依赖 Streamlit，会用打印替代
    print(f"原子工具: simple_knowledge_base_qa -> 查询: {query}")
    # 从环境或默认选择一个模型ID
    active_model_id = os.getenv("DEFAULT_MODEL_ID", "DeepSeek V3.1")
    core = get_core_components(active_model_id=active_model_id)
    llm = core["llm"]
    retriever = core["retriever"]

    # 注意：这里的RAG链非常基础，是其他复杂逻辑的基石
    rag_chain = {
        "context": (lambda x: x["question"]) | retriever | format_docs_for_context,
        "question": lambda x: x["question"]
    } | KNOWLEDGE_BASE_QA_PROMPT | llm | StrOutputParser()

    return rag_chain.invoke({"question": query})


# --- Tavily API Key 轮询管理 ---

class TavilyKeyPool:
    """
    管理多个 Tavily API Keys 的轮询和自动降级

    支持：
    - Round-robin 轮询策略
    - 自动标记失败的 key
    - 线程安全
    """

    def __init__(self, keys: List[str]):
        if not keys:
            raise ValueError("TavilyKeyPool requires at least one API key")

        self.keys = keys
        self.current_index = 0
        self.failed_keys: Set[str] = set()
        self.lock = threading.Lock()

        print(f"[tavily] Initialized key pool with {len(keys)} keys")

    def get_next_key(self, skip_failed: bool = True) -> Optional[str]:
        """
        获取下一个可用的 API key

        Args:
            skip_failed: 是否跳过已标记为失败的 key

        Returns:
            可用的 API key，如果所有 key 都失败则返回 None
        """
        with self.lock:
            attempts = 0
            max_attempts = len(self.keys)

            while attempts < max_attempts:
                key = self.keys[self.current_index]
                self.current_index = (self.current_index + 1) % len(self.keys)
                attempts += 1

                # 跳过已知失败的 key
                if skip_failed and key in self.failed_keys:
                    continue

                return key

            # 所有 key 都失败了
            return None

    def mark_key_failed(self, key: str) -> None:
        """标记某个 key 为失败状态（额度用尽或不可用）"""
        with self.lock:
            if key not in self.failed_keys:
                self.failed_keys.add(key)
                masked_key = f"{key[:10]}***{key[-4:]}" if len(key) > 14 else "***"
                print(f"[tavily] Key {masked_key} marked as exhausted/failed")

    def get_available_count(self) -> int:
        """获取当前可用 key 的数量"""
        with self.lock:
            return len(self.keys) - len(self.failed_keys)

    def reset_failed_keys(self) -> None:
        """重置所有失败标记（例如每月初调用）"""
        with self.lock:
            self.failed_keys.clear()
            print(f"[tavily] Reset all failed keys, {len(self.keys)} keys available")

    def get_stats(self) -> dict:
        """获取当前状态统计"""
        with self.lock:
            return {
                "total_keys": len(self.keys),
                "available_keys": len(self.keys) - len(self.failed_keys),
                "failed_keys": len(self.failed_keys),
            }


# 2. 从环境变量中读取 Tavily API Keys
# 优先使用 TAVILY_API_KEYS（逗号分隔的多个 key）
# 兼容旧配置 TAVILY_API_KEY（单个 key）
tavily_api_keys_str = os.getenv("TAVILY_API_KEYS")
tavily_api_key_single = os.getenv("TAVILY_API_KEY")

# 解析 API keys
tavily_keys: List[str] = []
if tavily_api_keys_str:
    # 解析逗号分隔的多个 key
    tavily_keys = [key.strip() for key in tavily_api_keys_str.split(",") if key.strip()]
    print(f"[tavily] Loaded {len(tavily_keys)} API keys from TAVILY_API_KEYS")
elif tavily_api_key_single:
    # 兼容旧的单 key 配置
    tavily_keys = [tavily_api_key_single]
    print(f"[tavily] Loaded issue API key from TAVILY_API_KEY (legacy mode)")

# communication. 初始化 Key Pool 和 web_search_tool
if not tavily_keys:
    # 在非 Streamlit 环境中不要抛 UI 级错误，保持静默降级
    print("警告：未检测到 TAVILY_API_KEY 或 TAVILY_API_KEYS，联网搜索功能将不可用。")
    tavily_key_pool = None
    web_search_tool = None
elif TavilySearch is None:
    print("警告：未安装 langchain-tavily，联网搜索功能将不可用。请运行 'pip install langchain-tavily' 以启用该功能。")
    tavily_key_pool = None
    web_search_tool = None
else:
    # 创建 Key Pool
    tavily_key_pool = TavilyKeyPool(tavily_keys)

    # 初始化默认的 web_search_tool（用于简单场景）
    # 注意：在 retrieval_orchestrator.py 中会动态使用 key pool 中的 key
    web_search_tool = TavilySearch(
        name="web_search",
        tavily_api_key=tavily_keys[0],  # 使用第一个 key 作为默认值
        max_results=3,
        description="当需要查询最新的法律法规、新闻、司法判例或内部知识库没有的信息时，使用此工具搜索互联网。"
    )
