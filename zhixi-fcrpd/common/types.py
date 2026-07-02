# In common/types.py

from typing import List, Dict, Tuple, Type, TypedDict, Annotated, Sequence, Optional, Any
import operator
from langchain_core.messages import BaseMessage
from common.langchain_compat import Document # 【重要】确保导入Document类型
from pydantic import BaseModel, Field


class ComplaintMaterials(BaseModel):
    issue_files: List[str] = Field(default_factory=list)
    account_files: List[str] = Field(default_factory=list)
    communication_files: List[str] = Field(default_factory=list)
    others_files: List[str] = Field(default_factory=list)

class PaymentComplaintMaterials(BaseModel):
    issue_files: List[str] = Field(default_factory=list)
    account_files: List[str] = Field(default_factory=list)
    communication_files: List[str] = Field(default_factory=list)
    others_files: List[str] = Field(default_factory=list)


class ComplaintMaterialCounts(BaseModel):
    issue: int = 0
    account: int = 0
    communication: int = 0
    others: int = 0

class PaymentComplaintMaterialCounts(BaseModel):
    issue: int = 0
    account: int = 0
    communication: int = 0
    others: int = 0


class ComplaintReportSection(BaseModel):
    key: str
    title: str
    content: str

class PaymentComplaintReportSection(BaseModel):
    key: str
    title: str
    content: str


class ComplaintReportMeta(BaseModel):
    module_name: str = "举报报告生成"
    session_id: Optional[str] = None
    directives_applied: List[str] = Field(default_factory=list)
    materials: ComplaintMaterials = Field(default_factory=ComplaintMaterials)
    material_counts: ComplaintMaterialCounts = Field(default_factory=ComplaintMaterialCounts)
    word_download_url: Optional[str] = None
    complaint_category_key: Optional[str] = None
    prompt_profile_label: Optional[str] = None
    prompt_profile_version: Optional[str] = None
    prompt_example_sources: List[str] = Field(default_factory=list)
    structured_report: Optional[Dict[str, Any]] = None

class PaymentComplaintReportMeta(BaseModel):
    module_name: str = "支付处投诉报告生成"
    session_id: Optional[str] = None
    directives_applied: List[str] = Field(default_factory=list)
    materials: PaymentComplaintMaterials = Field(default_factory=PaymentComplaintMaterials)
    material_counts: PaymentComplaintMaterialCounts = Field(default_factory=PaymentComplaintMaterialCounts)
    word_download_url: Optional[str] = None
    complaint_category_key: Optional[str] = None
    prompt_profile_label: Optional[str] = None
    prompt_profile_version: Optional[str] = None
    prompt_example_sources: List[str] = Field(default_factory=list)
    structured_report: Optional[Dict[str, Any]] = None



class ReportTable(BaseModel):
    title: Optional[str] = None
    headers: List[str] = Field(default_factory=list)
    rows: List[List[str]] = Field(default_factory=list)
class PaymentReportTable(BaseModel):
    title: Optional[str] = None
    headers: List[str] = Field(default_factory=list)
    rows: List[List[str]] = Field(default_factory=list)


class ReportSubSection(BaseModel):
    title: Optional[str] = None
    paragraphs: List[str] = Field(default_factory=list)
    tables: List[ReportTable] = Field(default_factory=list)

class PaymentReportSubSection(BaseModel):
    title: Optional[str] = None
    paragraphs: List[str] = Field(default_factory=list)
    tables: List[PaymentReportTable] = Field(default_factory=list)



class ReportSection(BaseModel):
    title: str
    paragraphs: List[str] = Field(default_factory=list)
    subsections: List[ReportSubSection] = Field(default_factory=list)
    tables: List[ReportTable] = Field(default_factory=list)

class PaymentReportSection(BaseModel):
    title: str
    paragraphs: List[str] = Field(default_factory=list)
    subsections: List[PaymentReportSubSection] = Field(default_factory=list)
    tables: List[PaymentReportTable] = Field(default_factory=list)


class ReportTitleBlock(BaseModel):
    company: str = "财付通支付科技有限公司"
    subject: str = "关于投诉事项处理报告"
    addressee: str = "中国人民银行深圳市分行："
    preface: Optional[str] = None

class PaymentReportTitleBlock(BaseModel):
    company: str = "财付通支付科技有限公司"
    subject: str = "关于支付处投诉事项处理报告"
    addressee: str = "中国人民银行深圳市分行："
    preface: Optional[str] = None


class ReportSignature(BaseModel):
    company: str = "财付通支付科技有限公司"
    date: Optional[str] = None
class PaymentReportSignature(BaseModel):
    company: str = "财付通支付科技有限公司"
    date: Optional[str] = None

class ReportAuthenticity(BaseModel):
    title: str = "真实性承诺"
    paragraphs: List[str] = Field(default_factory=list)

class PaymentReportAuthenticity(BaseModel):
    title: str = "真实性承诺"
    paragraphs: List[str] = Field(default_factory=list)


class StructuredComplaintReport(BaseModel):
    title: ReportTitleBlock
    sections: List[ReportSection] = Field(default_factory=list)
    attachments: List[str] = Field(default_factory=list)
    signature: ReportSignature = Field(default_factory=ReportSignature)
    authenticity: Optional[ReportAuthenticity] = None

class PaymentStructuredComplaintReport(BaseModel):
    title: PaymentReportTitleBlock
    sections: List[PaymentReportSection] = Field(default_factory=list)
    attachments: List[str] = Field(default_factory=list)
    signature: ReportSignature = Field(default_factory=PaymentReportSignature)
    authenticity: Optional[PaymentReportAuthenticity] = None
# --- LangGraph State Definition ---
class DialogueState(TypedDict, total=False):
    """
    【修改版】
    定义图（Graph）中节点之间传递的状态。
    'total=False' 意味着并非所有键在每一步都必须存在。
    """
    # --- 基础对话状态 ---
    messages: Annotated[Sequence[BaseMessage], operator.add]
    current_question: str
    current_module: str

    # --- 意图与领域 (法律评估模块使用) ---
    intent: Optional[str]
    selected_legal_domain: Optional[str]

    # --- RAG 核心字段 (已重构和补充) ---
    standalone_question: Optional[str]         # 改写后的独立问题
    expanded_queries: Optional[List[str]]      # 扩展后的查询列表
    
    # 【核心修复】新增以下字段用于存储不同来源的文档
    kb_docs: List[Document]                    # 从知识库检索到的文档
    web_docs: List[Document]                   # 从网络搜索到的文档
    final_docs: List[Document]                 # 合并重排后，最终用于生成答案的文档
    final_docs_str: str                        # 格式化后（含元数据），送入LLM的最终上下文

    # 【逻辑替换】以下旧字段可被上述新字段替代，予以删除
    # retrieved_document_chunks: Optional[List[dict]]
    # retrieved_context: Optional[str]
    
    generation: str                            # AI生成的最终答案（完整文本模式）
    # 【新增】流式答案迭代器（由最终答案节点写入，Orchestrator从这里读取并SSE输出）
    generation_stream: Any

    # --- 会话与模型上下文 ---
    session_id: Optional[str]
    active_model_id: Optional[str]
    user_query: Optional[str]
    review_mode: Optional[str]
    standard_profile: Optional[str]

    # --- RAG 流程控制字段 ---
    web_search_enabled: bool                   # 【新增】用于判断是否执行网络搜索
    deep_research_mode: bool                   # 【新增】用于判断是否进入深度问答模式
    reranking_enabled: bool
    long_context_enabled: bool
    # next_step: Optional[str]                   # 旧的路由字段，在新流程中不再需要
    sub_questions: Optional[List[str]]         # 用于复杂问题路径
    scratchpad: List                           # 用于存储 (子问题, 子答案) 对
    current_sub_question_index: int

    # --- 合同审核 V2 新增字段 ---
    uploaded_contract_file_path: Optional[str]
    original_contract_text_for_llm: Optional[str]
    contract_sections: List[Dict[str, Any]]
    contract_digest: Optional[str]
    structured_revision_suggestions: Optional[Any]
    modified_word_file_path: Optional[str]
    #revision_summary_text: Optional[str]
    generation: str
    standpoint_instruction: str # 新增一个立场指令字段，方便在节点间传递

    # --- 【新增】为分层审核流程增加的字段 ---
    substantive_query: Optional[str]                   # 存储用户具体的、实质性的审查要求
    risk_hotspots: Optional[List[str]]                 # 存储第一阶段识别出的所有待办任务（风险点）
    current_hotspot_index: int                         # 用于追踪循环进度的索引
    accumulated_suggestions: List[Dict[str, Any]]      # 用于累积存储第二阶段循环中，每一次深入分析产出的修改建议
    low_confidence_tasks: List[str]
    missing_clause_alerts: List[str]
    attachment_alerts: List[str]
    invalid_citations: List[str]
    overall_alerts: List[str]
    observability_records: List[Dict[str, Any]]
    escalation_suggested: bool
    escalation_reason: Optional[str]
    local_expert_candidates: Dict[str, List[str]]
    local_expert_results: List[Dict[str, Any]]
    analysis_history: List[Dict[str, Any]]
    summary_meta_payload: Optional[Dict[str, Any]]
    interactive_use_kb_guidance: bool
    interactive_max_risk_points: Optional[int]
    user_decisions_pending: bool
    risk_decisions: Dict[str, str]
    risk_notes: Dict[str, str]
    word_generate_payload: Optional[Dict[str, Any]]
    word_generate_url: Optional[str]
    word_download_url: Optional[str]
