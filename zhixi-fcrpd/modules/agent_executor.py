# modules/agent_executor.py
from typing import List, Dict, Any, Optional
import inspect
# --------------------------------------------------------------------------
# issue. 导入所有独立的“专家团队”工作流
# --------------------------------------------------------------------------
from .workflows.knowledge_base_workflow import process_knowledge_qa_request
from .workflows.complaint_report_workflow import process_complaint_report_request
from .workflows.payment_complain_report_workflow import payment_process_complaint_report_request

from common.components import format_text_for_display
# --------------------------------------------------------------------------
# 2. 定义总调度器 (Orchestrator)
# --------------------------------------------------------------------------
# 这是我们整个系统的核心入口点。
# app.py 将只会调用这一个函数。

async def dispatch_task(
    module_name: str,
    user_query: str,
    chat_history: List[Dict[str, str]],
    session_id: str,
    # 使用 a**kwargs 来接收所有模块可能需要的、不同的额外参数
    **kwargs
) -> Any:
    """
    总调度器函数，根据模块名称将任务分派给相应的专家工作流。
    """
    print(f"总调度器：接收到任务，正在分派给 -> [{module_name}] 专家团队...")

    # --- 从kwargs中提取所有运行时参数 ---
    web_search_enabled = kwargs.get("web_search_enabled", False)
    reranking_enabled = kwargs.get("reranking_enabled", True)
    long_context_enabled = kwargs.get("long_context_enabled", False)
    
    # --- 新增：从 kwargs 中提取 active_model_id ---
    # 我们为它提供一个安全的默认值，以防前端忘记传递
    # 注意: 这里使用的模型必须在您的腾讯云AI资源组中
    active_model_id = kwargs.get("active_model_id", "qwen3.5-397b-a17b")
    print(f"总调度器：检测到当前选用模型ID为 -> [{active_model_id}]")


    if not web_search_enabled:
        print("总调度器：检测到“联网搜索”已关闭。")
    if reranking_enabled:
        print("总调度器：检测到“结果精排”已开启。")
    if long_context_enabled:
        print("总调度器：检测到“长文深度处理”已开启。")

    raw_response = None
    # communication. 路由逻辑 (Routing Logic)
    if module_name == "知识库问答":
        raw_response = process_knowledge_qa_request(
            user_query=user_query,
            chat_history_list_dict=chat_history,
            session_id=session_id,
            deep_research_mode=False,
            web_search_enabled=web_search_enabled,
            reranking_enabled=reranking_enabled,
            long_context_enabled=long_context_enabled,
            active_model_id=active_model_id
        )
    elif module_name == "举报报告生成":
        raw_response = process_complaint_report_request(
            user_query=user_query,
            chat_history_list_dict=chat_history,
            session_id=session_id,
            complaint_materials=kwargs.get("complaint_materials"),
            complaint_material_counts=kwargs.get("complaint_material_counts"),
            active_model_id=active_model_id,
            complaint_category_key=kwargs.get("complaint_category_key"),
        )
    elif module_name == "支付处投诉报告生成":
        raw_response = payment_process_complaint_report_request(
            user_query=user_query,
            chat_history_list_dict=chat_history,
            session_id=session_id,
            complaint_materials=kwargs.get("complaint_materials"),
            complaint_material_counts=kwargs.get("complaint_material_counts"),
            active_model_id=active_model_id,
            complaint_category_key=kwargs.get("complaint_category_key"),
        )


        return raw_response
    else:
        print(f"总调度器错误：未知的模块名称 '{module_name}'")
        raw_response = f"错误：系统无法处理类型为 '{module_name}' 的任务。", None

    # 区分处理流式与非流式响应
    if inspect.isasyncgen(raw_response) or inspect.isgenerator(raw_response):
        # 流式响应：直接返回生成器，由FastAPI的流式响应机制处理
        return raw_response
    else:
        # 【原逻辑】如果不是生成器，则执行原来的、针对完整响应的处理逻辑
        ai_text_response: str = ""
        output_file_path: Optional[str] = None
        meta_payload: Optional[Dict[str, Any]] = None

        if isinstance(raw_response, tuple):
            if len(raw_response) == 3:
                ai_text_response, output_file_path, meta_payload = raw_response  # type: ignore[misc]
            elif len(raw_response) == 2:
                ai_text_response, output_file_path = raw_response  # type: ignore[misc]
            elif len(raw_response) == 1:
                ai_text_response = str(raw_response[0])
            else:
                ai_text_response = "系统返回了未知或非文本格式的结果。"
        elif isinstance(raw_response, str):
            ai_text_response = raw_response
        else:
            ai_text_response = "系统返回了未知或非文本格式的结果。"

        if output_file_path or meta_payload is not None:
            return ai_text_response, output_file_path, meta_payload

        return ai_text_response
