# modules/workflows/knowledge_base_workflow.py
import time  # 导入time模块，用于在元数据中添加时间戳
import json
from typing import List, Dict, Optional, Iterator, AsyncIterator, Any
from langchain_core.messages import HumanMessage, AIMessage, BaseMessage, \
    SystemMessage  # 确保导入BaseMessage, SystemMessage
from langchain_core.runnables import RunnableConfig, RunnableParallel
from langgraph.graph import StateGraph, END
# from langgraph.checkpoint.memory import MemorySaver # 如果不使用历史，可以注释掉
import asyncio
from common.types import DialogueState
from common.components import (
    get_core_components,
    format_langchain_messages_to_str,
    format_docs_for_context,
    format_docs_with_metadata_for_context,
    smart_truncate,
    rerank_documents,
    deduplicate_documents,
    tag_source,
    apply_source_bias,
    enforce_source_ratio,
    serialize_documents_for_frontend,
)
from common.prompts import (
    KNOWLEDGE_BASE_QA_PROMPT,
    DEEP_DIVE_SUB_ANSWER_PROMPT,
    QUERY_EXPANSION_PROMPT,
    CLASSIFIER_PROMPT,
    DECOMPOSER_PROMPT,
    KB_FINAL_SYNTHESIS_PROMPT,
    json_parser,
)
from common.langchain_compat import ChatPromptTemplate, StrOutputParser  # 确保导入


# 1. 节点函数
async def contextualize_question_node(state: DialogueState, config: RunnableConfig):
    print("正在理解对话上下文...")
    core = config['configurable']['core_components']
    llm = core["llm"]
    _condense_q_prompt = ChatPromptTemplate.from_messages([
        ("system", "鉴于以下对话历史和一个后续问题，请将后续问题改写成一个独立的、无需参考对话历史就能理解的问题。"),
        ("user", "对话历史:\n{chat_history}\n\n后续问题: {question}\n\n独立的、可直接用于检索的问题:")
    ])
    contextualize_q_chain = _condense_q_prompt | llm | StrOutputParser()
    history_str = "\n".join([f"{msg.type}: {msg.content}" for msg in state["messages"][:-1]])
    current_question = state["messages"][-1].content
    if not history_str:
        standalone_question = current_question
    else:
        standalone_question = await contextualize_q_chain.ainvoke(
            {"chat_history": history_str, "question": current_question})
    print(f"独立问题: {standalone_question}")
    return {"standalone_question": standalone_question, "messages": state["messages"]}


# --- 新增节点 ---
def mode_router_node(state: DialogueState):
    """
    【修正版】模式选择路由节点
    正确地从state中读取deep_research_mode标志。
    """
    print("正在决策分析模式...")
    # 从图的状态(state)中安全地获取deep_research_mode标志
    is_deep_mode = state.get("deep_research_mode", False)

    if is_deep_mode:
        print("决策：深度问答模式已激活，启动复杂问题分析流程。")
        return "deep_research_path"
    else:
        print("决策：标准模式，启动高效问答流程。")
        return "standard_path"


# --- 标准模式相关节点 ---

async def query_expansion_node(state: DialogueState, config: RunnableConfig):
    """【标准模式增强】查询扩展节点"""
    print("正在执行[标准模式]: 查询扩展...")
    core = config['configurable']['core_components']
    llm = core["llm"]
    expansion_chain = QUERY_EXPANSION_PROMPT | llm | StrOutputParser()
    generated_str = await expansion_chain.ainvoke({"question": state["standalone_question"]})
    # 将原始问题和扩展后的问题合并
    all_queries = [state["standalone_question"]] + [q.strip() for q in generated_str.split('\n') if q.strip()]
    print(f"已生成 {len(all_queries)} 个相关查询。")
    return {"expanded_queries": all_queries}


async def standard_retrieval_node(state: DialogueState, config: RunnableConfig):
    """【标准模式】内部知识库检索 (使用扩展查询)"""
    print("正在执行[标准模式]: 知识库检索...")
    core = config['configurable']['core_components']
    retriever = core["retriever"]
    queries = state.get("expanded_queries", [state.get("standalone_question")])
    docs = []
    for q in queries:
        docs.extend(await retriever.ainvoke(q))
    print(f"知识库检索到 {len(docs)} 篇相关文档。")
    return {"kb_docs": docs}


async def fuse_and_rerank_node(state: DialogueState, config: RunnableConfig):
    """【核心修改】增加诊断信息，并使用更健壮的逻辑"""
    print("正在执行: 合并与重排所有信息...")

    # --- 1. 【诊断探针】打印进入此节点时，state中的真实数据 ---
    kb_docs = state.get("kb_docs", [])

    print(f"fuse_and_rerank 节点接收到: 知识库文档数量 = {len(kb_docs)}")

    for doc in kb_docs:
        tag_source(doc, "local")

    all_docs = kb_docs

    # --- 2. 检查合并后的结果 ---
    if not all_docs:
        print("合并后文档列表为空，流程终止。请检查上方调试信息，确认前序节点的数据是否成功传入。")
        return {"final_docs_str": "抱歉，未能从任何来源检索到有效信息来回答您的问题。"}

    # --- 3. 调用去重和重排序 ---
    unique_docs = deduplicate_documents(all_docs)
    print(f"合并去重后共 {len(unique_docs)} 篇文档。")

    is_reranking_enabled = state.get("reranking_enabled", True)
    is_long_context_enabled = state.get("long_context_enabled", False)

    # --- 2. 执行可选的重排序 ---
    reranked_docs = unique_docs
    if is_reranking_enabled:
        print("决策：结果精排已开启，执行 reranking...")
        core = config['configurable']['core_components']
        reranker = core.get("reranker")
        if reranker and unique_docs:
            reranked_docs = await rerank_documents(unique_docs, state["standalone_question"])
    else:
        print("决策：结果精排已关闭，跳过 reranking 步骤。")

    reranked_docs = apply_source_bias(reranked_docs)

    # --- 3. 【核心逻辑】根据两个开关的状态，动态决定 TOP_N 和 context_limit ---
    TOP_N = 0
    context_limit = 0

    if is_long_context_enabled:
        # --- 长文深度处理模式 ---
        print("决策：长文深度处理已开启。")
        context_limit = 90000
        if is_reranking_enabled:
            # 模式：长文 + 精排 (高质量深度分析)
            TOP_N = 50
            print(f"    - 模式：长文+精排。文档上限(TOP_N)={TOP_N}，字符上限={context_limit}")
        else:
            # 模式：长文 + 非精排 (最大化召回的深度分析)
            TOP_N = 70
            print(f"    - 模式：长文+非精排。文档上限(TOP_N)={TOP_N}，字符上限={context_limit}")
    else:
        # --- 标准处理模式 ---
        print("决策：标准处理模式已开启。")
        context_limit = 30000
        if is_reranking_enabled:
            # 模式：标准 + 精排 (默认高质量)
            TOP_N = 25
            print(f"    - 模式：标准+精排。文档上限(TOP_N)={TOP_N}，字符上限={context_limit}")
        else:
            # 模式：标准 + 非精排 (速度优先)
            TOP_N = 30
            print(f"    - 模式：标准+非精排。文档上限(TOP_N)={TOP_N}，字符上限={context_limit}")

    # --- 4. 应用截断并格式化 ---
    balanced_docs = enforce_source_ratio(
        reranked_docs,
        0.6,
        target_count=TOP_N if TOP_N else None,
    )
    final_docs = smart_truncate(balanced_docs, context_limit)

    print(f"最终选定 {len(final_docs)} 篇文档作为上下文。")

    final_docs_str = format_docs_with_metadata_for_context(final_docs)

    return {"final_docs": final_docs, "final_docs_str": final_docs_str}


async def answer_generation_node(state: DialogueState, config: RunnableConfig):
    print("正在执行: 生成最终答案（流式）...")
    core = config['configurable']['core_components']
    llm = core["llm"]
    context = state.get("final_docs_str")
    question = state.get("standalone_question") or state.get("current_question") or ""
    if not context or "未能从任何来源" in context:
        async def _noc():
            yield "抱歉，未能找到足够的信息来回答您的问题。"

        return {"generation_stream": _noc()}
    generation_chain = KNOWLEDGE_BASE_QA_PROMPT | llm | StrOutputParser()
    stream = generation_chain.astream({"question": question, "context": context})
    return {"generation_stream": stream}


# --- 深度问答模式相关节点 ---
# (decomposer, router_after_rag_step, final_synthesis基本不变, deep_rag_sub_step将调用新逻辑)
async def decomposer_node(state: DialogueState, config: RunnableConfig):
    print("正在执行[深度模式]: 将复杂问题拆解为子问题...")
    core = config['configurable']['core_components']
    llm = core["llm"]
    decomposer_chain = DECOMPOSER_PROMPT | llm | json_parser
    result = await decomposer_chain.ainvoke({"question": state["standalone_question"]})
    sub_questions = result.get("sub_questions", [])
    print(f"已将问题拆解为 {len(sub_questions)} 个步骤。")
    return {"sub_questions": sub_questions, "scratchpad": [], "current_sub_question_index": 0}


RERANKER_INPUT_LIMIT = 150


async def deep_rag_sub_step_node(state: DialogueState, config: RunnableConfig):
    """子问题研究节点，仅依赖内部知识库检索"""
    core = config['configurable']['core_components']
    index = state["current_sub_question_index"]
    sub_question = state["sub_questions"][index]
    print(f"正在研究子问题 {index + 1}/{len(state['sub_questions'])}: {sub_question}")

    # 1. 查询扩展
    expansion_chain = QUERY_EXPANSION_PROMPT | core["llm"] | StrOutputParser()
    expansion_output = await expansion_chain.ainvoke({"question": sub_question})
    sub_queries = [sub_question] + [q.strip() for q in expansion_output.split('\n') if q.strip()]

    # 2. 内部检索
    kb_docs = []
    for q in sub_queries:
        # --- 语法修正 ---
        retrieved_docs = await core["retriever"].ainvoke(q)
        kb_docs.extend(retrieved_docs)
    print(f"子问题知识库检索到 {len(kb_docs)} 篇文档。")

    for doc in kb_docs:
        tag_source(doc, "local")

    all_sub_docs = deduplicate_documents(kb_docs)
    if len(all_sub_docs) > RERANKER_INPUT_LIMIT:
        print(f"检索文档数量 ({len(all_sub_docs)}) 超过限制 ({RERANKER_INPUT_LIMIT})，将进行截断。")
        docs_for_rerank = all_sub_docs[:RERANKER_INPUT_LIMIT]
    else:
        docs_for_rerank = all_sub_docs

    # --- 阻塞点修正：添加 await ---
    reranked_docs = await rerank_documents(docs_for_rerank, sub_question) if core.get("reranker") else docs_for_rerank
    reranked_docs = apply_source_bias(reranked_docs)
    balanced_sub_docs = enforce_source_ratio(reranked_docs, 0.6)
    final_sub_docs = smart_truncate(balanced_sub_docs, 15000)
    sub_context = format_docs_with_metadata_for_context(final_sub_docs)

    # 5. 生成子答案
    sub_answer_chain = DEEP_DIVE_SUB_ANSWER_PROMPT | core["llm"] | StrOutputParser()
    sub_answer = await sub_answer_chain.ainvoke({"question": sub_question, "context": sub_context})

    sources_str = "\n".join(list(set(doc.metadata.get("source", "未知来源") for doc in final_sub_docs)))
    new_scratchpad_entry = (
        f"子问题: {sub_question}\n"
        f"研究答案: {sub_answer}\n"
        f"参考来源:\n{sources_str}"
    )

    updated_scratchpad = state.get("scratchpad", []) + [new_scratchpad_entry]
    return {"scratchpad": updated_scratchpad, "current_sub_question_index": state["current_sub_question_index"] + 1}


def router_after_rag_step_node(state: DialogueState):
    if state["current_sub_question_index"] >= len(state["sub_questions"]):
        return "synthesize"
    else:
        return "continue"


async def final_synthesis_node(state: DialogueState, config: RunnableConfig):
    print("正在汇总所有研究发现...")
    core = config['configurable']['core_components']
    llm = core["llm"]
    scratchpad_content = "\n\n".join(state["scratchpad"])
    synthesis_chain = KB_FINAL_SYNTHESIS_PROMPT | llm | StrOutputParser()
    stream = synthesis_chain.astream({
        "original_question": state["standalone_question"],
        "scratchpad_content": scratchpad_content
    })
    # --- 核心修改：返回的键名统一为 generation_stream ---
    return {"generation_stream": stream}


# --- 2. 构建最终的、带智能路由的LangGraph流程图 ---
def build_knowledge_qa_graph():
    print("知识库问答模块：构建决策图...")
    graph = StateGraph(DialogueState)

    # 添加所有节点
    graph.add_node("contextualizer", contextualize_question_node)
    graph.add_node("query_expander", query_expansion_node)
    graph.add_node("kb_retrieval", standard_retrieval_node)
    graph.add_node("fuse_and_rerank", fuse_and_rerank_node)
    graph.add_node("answer_generator", answer_generation_node)
    graph.add_node("decomposer", decomposer_node)
    graph.add_node("deep_rag_sub_step", deep_rag_sub_step_node)
    graph.add_node("final_synthesizer", final_synthesis_node)

    # 设置图的入口和初始路由
    graph.set_entry_point("contextualizer")
    graph.add_conditional_edges("contextualizer", mode_router_node, {
        "standard_path": "query_expander",
        "deep_research_path": "decomposer"
    })

    # 【核心修改】定义简化的标准模式线性流程
    graph.add_edge("query_expander", "kb_retrieval")
    graph.add_edge("kb_retrieval", "fuse_and_rerank")
    graph.add_edge("fuse_and_rerank", "answer_generator")
    graph.add_edge("answer_generator", END)

    # 定义深度问答的流程 (保持不变)
    graph.add_edge("decomposer", "deep_rag_sub_step")
    graph.add_conditional_edges("deep_rag_sub_step", router_after_rag_step_node, {
        "continue": "deep_rag_sub_step",
        "synthesize": "final_synthesizer"
    })
    graph.add_edge("final_synthesizer", END)

    return graph.compile()


# 编译一次图，供后续使用
compiled_qa_graph = build_knowledge_qa_graph()


async def _wrap_text_as_stream(text: str):
    yield text


# 辅助函数：从最终状态中提取流或文本（健壮版）
def _extract_final_output_stream(final_graph_state: Optional[Dict[str, Any]]) -> Optional[AsyncIterator[str]]:
    if not final_graph_state or not isinstance(final_graph_state, dict):
        return _wrap_text_as_stream("知识库问答未能完成，未收到最终处理结果。")

    # ① 顶层直取（标准路径）
    for k in ("generation_stream", "final_stream", "answer_stream"):
        if k in final_graph_state and final_graph_state[k] is not None:
            return final_graph_state[k]
    for k in ("generation", "final_answer", "answer", "output_text"):
        if isinstance(final_graph_state.get(k), str) and final_graph_state.get(k):
            return _wrap_text_as_stream(final_graph_state[k])

    # ② 兼容：某些实现可能把节点输出包在一个 dict 值里
    for v in final_graph_state.values():
        if isinstance(v, dict):
            for k in ("generation_stream", "final_stream", "answer_stream"):
                if k in v and v[k] is not None:
                    return v[k]
            for k in ("generation", "final_answer", "answer", "output_text"):
                if isinstance(v.get(k), str) and v.get(k):
                    return _wrap_text_as_stream(v[k])

    # ③ 兜底
    return _wrap_text_as_stream("知识库问答未能完成，未收到最终处理结果。")


# --- 3. 修改工作流入口函数 (保持不变) ---
async def process_knowledge_qa_request(
        user_query: str,
        chat_history_list_dict: List[dict],
        session_id: str,
        active_model_id: str,
        deep_research_mode: bool = False,
        web_search_enabled: bool = False,
        reranking_enabled: bool = True,
        long_context_enabled: bool = False,
) -> AsyncIterator[Dict[str, Any]]:
    core_components = get_core_components(active_model_id=active_model_id)
    if not core_components:
        yield {"event": "assistant", "data": "错误：核心组件未能加载，请检查后端日志。"}
        await asyncio.sleep(0)
        return

    lc_messages = [HumanMessage(content=msg["content"]) if msg["role"] == "user" else AIMessage(content=msg["content"])
                   for msg in chat_history_list_dict]
    lc_messages.append(HumanMessage(content=user_query))
    # 【新增】将开关状态存入图的初始状态
    initial_graph_state = DialogueState(
        messages=lc_messages,
        current_question=user_query,
        deep_research_mode=deep_research_mode,
        web_search_enabled=web_search_enabled,
        reranking_enabled=reranking_enabled,
        long_context_enabled=long_context_enabled,
        active_model_id=active_model_id,
    )
    config = RunnableConfig(
        configurable={"thread_id": session_id, "core_components": core_components}
    )
    # 1. 流式输出“思考过程”
    # 我们迭代图的执行过程，每执行完一个节点，就将节点名称作为“思考步骤”产出
    # 基于“状态键出现”来驱动进度提示（更稳健）
    progress_by_keys = [
        ("standalone_question", "1. 正在理解对话上下文..."),
        ("expanded_queries", "2. 正在进行查询扩展..."),
        ("kb_docs", "3. 正在检索内部知识库..."),
        ("final_docs_str", "4. 正在融合与重排序信息..."),
        ("generation_stream", "5. 正在生成最终答案..."),
    ]
    final_graph_state: Dict[str, Any] = {}
    announced: set = set()
    try:
        async for state_update in compiled_qa_graph.astream(initial_graph_state, config=config, stream_mode="values"):
            final_graph_state.update(state_update)
            for key, text in progress_by_keys:
                if key in state_update and key not in announced:
                    announced.add(key)
                    yield {"event": "progress", "data": text}
                    await asyncio.sleep(0)

    except Exception as e:
        import traceback
        print("知识库问答流程执行出错:", traceback.format_exc())
        yield {"event": "assistant", "data": f"抱歉，处理您的知识库问答请求时发生内部错误: {e}"}
        await asyncio.sleep(0)
        return

    # --- 使用新的、更健壮的提取逻辑 ---
    final_stream = _extract_final_output_stream(final_graph_state)

    if final_stream:
        async for chunk in final_stream:
            if chunk is None:
                continue
            text = getattr(chunk, "content", None)
            if text is None:
                text = str(chunk)
            yield {"event": "assistant", "data": text}
            await asyncio.sleep(0)
    else:
        # 这个错误现在只会在图完全没产生任何输出时出现
        yield {"event": "assistant", "data": "知识库问答未能完成，未收到最终处理结果。"}
        await asyncio.sleep(0)

    final_docs_list = final_graph_state.get("final_docs", []) or []
    sources_payload = serialize_documents_for_frontend(final_docs_list)
    retrieval_stats = {
        "local": len(final_graph_state.get("kb_docs", []) or []),
        "web": len(final_graph_state.get("web_docs", []) or []),
    }
    meta_payload = {
        "sources": sources_payload,
        "retrieval_stats": retrieval_stats,
    }
    yield {"event": "done", "data": json.dumps(meta_payload, ensure_ascii=False)}
    await asyncio.sleep(0)
