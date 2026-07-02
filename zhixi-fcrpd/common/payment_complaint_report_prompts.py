from __future__ import annotations
from dataclasses import dataclass
from typing import Dict, List, Optional

from pydantic import BaseModel, Field

'''历史参考报告'''
LEGACY_REFERENCE_REPORT_EXAMPLE = """【示例报告】
财付通支付科技有限公司
关于梁崇智投诉事项的处理报告
中国人民银行深圳市分行：
财付通支付科技有限公司（以下简称“财付通公司”或“我司”）于2025年9月28日收悉贵行转来关于梁崇智投诉的函后，高度重视并进行了调查核实，现将相关情况报告如下：
一、投诉内容及争议焦点
（一）投诉内容
2025年9月28日，我司收到贵行转来的关于梁崇智（联系电话：13086037059）投诉的函。投诉人反映其微信支付被暂停终止使用超一年，无法使用其证件注册使用微信支付，要求恢复其微信支付功能，并解决证件无法注册使用微信支付的问题。
（二）争议焦点
微信支付账户功能限制
二、调查结果
（一）微信支付账户限制情况
经我司核实，涉诉账户为投诉人梁崇智名下两个微信支付账户，分别为账户号：085e9858e0483a265f1e41c6c@wx.tenpay.com（以下简称“涉诉账户1”）和账户号：085e9858e56031bcd1a7dfedc@wx.tenpay.com（以下简称“涉诉账户2”）。涉诉账户1被两名用户投诉存在收款后未提供服务的诈骗行为，涉诉账户2被三名用户投诉存在收款后未提供服务的诈骗行为，涉诈金额合计1489元。被投诉情况如下：投诉人借助快手平台引流至微信平台/QQ平台进行交易沟通，售卖违规类软件或提供其他服务（如恢复微信好友），且使用涉诉账户作为收款账户，投诉人在收取资金又进一步向对方索要不合理费用（附件：涉诉两个账户被投诉情况）。
我司评估认为涉诉两个账户涉嫌欺诈交易的风险，故于2024年9月20日对涉诉1账户采取了禁止收付款功能（不可提现）的限制措施，其提现功能限制到期时间为2025年9月20日、对涉诉账户2采取了禁止收付款功能（可提现）的限制措施，同时禁止以投诉人的身份证件信息实名注册新的账户。
（二）投诉案件处理情况
自2025年9月21日起，投诉人多次就涉诉账户1的交易限制事宜向我司提出反馈，并要求解除限制。
经我司对涉诉账户1及涉诉账户2的交易记录、被投诉材料记录等进行二次全面复核后确认：涉诉账户1被两名用户投诉存在收款后未提供服务的诈骗行为，涉诉账户2被三名用户投诉存在收款后未提供服务的诈骗行为，涉诈金额合计1489元。投诉方提交的聊天记录截图等证据，已形成完整证据链，证明涉诉两个账户存在欺诈行为，该行为已违反《微信支付用户服务协议》中“用户不得利用支付账户从事违法违规或损害他人合法权益的活动”的约定，同时也符合《民法典》第一百四十八条关于“欺诈行为”的法定构成要件（即：存在虚构或隐瞒重要事实的行为、具有主观故意、以及在欺诈行为与消费者作出的错误意思表示及后续付款行为之间存在因果关系）。
基于上述核查结果，为防范金融风险、保护用户合法权益及履行我司法定的风险防控义务，我司决定暂不支持解除涉诉两个账户的限制措施以及投诉人身份证件信息实名注册新账户的限制。
（三）再次评估情况
经我司再次评估，涉诉账户1和涉诉账户2涉嫌欺诈交易的风险，且相关欺诈事实确凿。基于此，暂不支持解除涉诉两个账户的限制措施以及投诉人身份证件信息实名注册新账户的限制。
三、处理依据
1、根据《非银行支付机构网络支付业务管理办法》第十七条规定：“支付机构应当综合客户类型、身份核实方式、交易行为特征、资信状况等因素，建立客户风险评级管理制度和机制，并动态调整客户风险评级及相关风险控制措施。支付机构应当根据客户风险评级、交易验证方式、交易渠道、交易终端或接口类型、交易类型、交易金额、交易时间、商户类别等因素，建立交易风险管理制度和交易监测系统，对疑似欺诈、套现、洗钱、非法融资、恐怖融资等交易，及时采取调查核实、延迟结算、终止服务等措施。”
2、根据《微信支付用户服务协议》第9.1条规定：“你理解，本公司有权依据相关法律规定对你的微信支付交易进行风险管控。当你有可疑交易或有违反法律规定或本协议约定之情形时，本公司有权暂停、中断或终止向你提供本服务（如对你微信支付账户名下的款项和在途交易采取限制交易、暂停交易、取消交易、调账等措施）。若本公司决定终止向你提供本服务的全部或部分服务，本公司有权将你的微信支付账户中的合法资金退回到你绑定的银行账户，若你的微信支付账户中的资金涉嫌违法或犯罪事项，本公司有权对你的微信支付账户及账户中的资金采取关闭收付款、提现等功能的措施，并根据国家有权机关的指令对资金予以冻结、扣划。”
四、客服沟通处理情况
1、收到贵行转办前：投诉人于2025年9月21日10:39通过腾讯客服公众号反馈涉诉账户1的交易限制问题，我司客服核实到该账户涉嫌欺诈交易的风险，故于2025年9月21日12:46答复投诉人涉诉账户1的限制不予解除。
2、收到贵行转办后：我司客服于2025年9月28日19:59电话联系投诉人，我司客服告知会协助复核，投诉人表示接受。
我司客服于2025年9月28日20:22和2025年9月28日20:32电话联系投诉人，我司客服告知：涉诉账户1和涉诉账户2涉嫌欺诈交易的风险，限制不予解除。投诉人表示接受。
投诉人对我司处理结果表示基本满意。
特此报告。
 财付通支付科技有限公司
2025年10月16日

【示例结束】"""
#默认法律依据文本
DEFAULT_LEGAL_REFERENCES = """1.、根据《非银行支付机构网络支付业务管理办法》第十七条规定：“支付机构应当综合客户类型、身份核实方式、交易行为特征、资信状况等因素，建立客户风险评级管理制度和机制，并动态调整客户风险评级及相关风险控制措施。支付机构应当根据客户风险评级、交易验证方式、交易渠道、交易终端或接口类型、交易类型、交易金额、交易时间、商户类别等因素，建立交易风险管理制度和交易监测系统，对疑似欺诈、套现、洗钱、非法融资、恐怖融资等交易，及时采取调查核实、延迟结算、终止服务等措施。”
2、根据《微信支付用户服务协议》第9.1条规定：“你理解，本公司有权依据相关法律规定对你的微信支付交易进行风险管控。当你有可疑交易或有违反法律规定或本协议约定之情形时，本公司有权暂停、中断或终止向你提供本服务（如对你微信支付账户名下的款项和在途交易采取限制交易、暂停交易、取消交易、调账等措施）。若本公司决定终止向你提供本服务的全部或部分服务，本公司有权将你的微信支付账户中的合法资金退回到你绑定的银行账户，若你的微信支付账户中的资金涉嫌违法或犯罪事项，本公司有权对你的微信支付账户及账户中的资金采取关闭收付款、提现等功能的措施，并根据国家有权机关的指令对资金予以冻结、扣划。”"""


class PayComplaintReportPromptContext(BaseModel):
    """投诉报告提示词的上下文参数模型（所有入参的结构化载体）"""
    complaint_summary: str = ""  # 投诉摘要（核心：用户投诉的核心内容）
    investigation_details: str = ""  # 调查详情（内部核查的账户、交易、风险等信息）
    communication_summary: str = ""  # 沟通摘要（客服与用户的沟通记录、处理动作）
    other_material_insights: str = ""  # 其他材料补充（如额外证据、风险评估）
    legal_reference_notes: str = DEFAULT_LEGAL_REFERENCES  # 法律依据（默认使用预定义文本）
    user_directives: List[str] = Field(default_factory=list)  # 用户指令列表（如“强调物流凭证”）
    metadata: Dict[str, Optional[str]] = Field(default_factory=dict)  # 元数据（如报告标题、主送机关）
    reference_examples: List[str] = Field(default_factory=list)  # 参考示例列表（替代默认示例）
    system_suffix: Optional[str] = None  # 系统提示词后缀（补充AI角色要求）
    user_prompt_suffix: Optional[str] = None  # 用户提示词后缀（补充撰写要求）
    category_key: Optional[str] = None  # 投诉类别标识（如payment_account_restriction）
    profile_label: Optional[str] = None  # 投诉类别名称（如“支付账户限制类”）
    profile_version: Optional[str] = None  # 配置版本（如v1）
    format_instructions: Optional[str] = None  # 报告格式指令（替代默认格式）
    category_prompt_instructions: Optional[str] = None  # 类别专属写作指令
    knowledge_context: str = ""  # 新增：知识库检索的上下文信息


STRUCTURED_OUTPUT_SPEC = """请严格按照以下JSON结构返回报告结果，必须仅输出一个JSON对象，不要输出任何解释、注释、前后缀或Markdown代码块。
{\n  \"title\": {\n    \"company\": \"公司名称（如：财付通支付科技有限公司）\",\n    \"subject\": \"关于……举报事项的处理报告\",\n    \"addressee\": \"主送机关，如：中国人民银行深圳市分行：\",\n    \"preface\": \"开头引言，描述收到来文和开展调查的情况\"\n  },\n  \"sections\": [\n    {\n      \"title\": \"一级标题（如：一、基本情况）\",\n      \"paragraphs\": [\"正文段落1\", \"正文段落2\"],\n      \"tables\": [\n        {\n          \"title\": \"可选的表格标题\",\n          \"headers\": [\"列1\", \"列2\"],\n          \"rows\": [[\"值1\", \"值2\"], [\"值3\", \"值4\"]]\n        }\n      ],\n      \"subsections\": [\n        {\n          \"title\": \"（一）举报内容\",\n          \"paragraphs\": [\"分段文本\"],\n          \"tables\": []\n        }\n      ]\n    }\n  ],\n  \"attachments\": [\"附件：1. ……\", \"附件：2. ……\"],\n  \"signature\": {\n    \"company\": \"落款公司名称\",\n    \"date\": \"YYYY年MM月DD日\"\n  },\n  \"authenticity\": {\n    \"title\": \"真实性承诺\",\n    \"paragraphs\": [\"承诺段落\"]\n  }\n}\n若某字段无内容，可省略或置为空数组；所有中文标点、编号须与示例保持一致。"""

BASE_SYSTEM_PROMPT = (
    "你是一名财付通支付科技有限公司的投诉举报处理专员，需要根据投诉材料、内部调查结果及客服沟通记录，"
    "撰写一份提交给监管机构的正式报告。请保持严谨、专业的中文公文语气，确保事实清楚、逻辑完整、风险提示充分。"
    "如用户提出了需遵守的指令或补充要求，请在合规的前提下予以落实，并在结果中体现执行情况。"
)

REPORT_FORMAT_INSTRUCTIONS = """请严格按照以下顺序与格式输出报告：
财付通支付科技有限公司
关于{report_subject}投诉事项处理报告
{report_addressee}：
财付通支付科技有限公司（以下简称“财付通公司”或“我司”）{preface_sentence}
一、投诉内容及争议焦点
（一）投诉内容
……（结合“支付处投诉问题”材料生成）
（二）争议焦点
……（提炼投诉争议核心）
二、调查结果
……（结合“账户基本信息”等调查发现表述，可分条陈述）
三、处理依据
……（引用法规及内部规则，完成法律论证）
四、客服沟通处理情况
……（梳理客服沟通全过程及最终处理结果，可按时间顺序列点）
如材料不足以覆盖某部分，请注明“未提供相关材料”或可执行的补充说明。报告末尾请保留落款“财付通支付科技有限公司”与成文日期。"""
DIRECTIVE_CLASSIFIER_PROMPT = (
    "请判断用户最新输入是否包含需要执行的实质性指令。"
    "如果是，请给出一句归纳后的指令内容；如果不是，请标记为说明性补充。\n"
    "输出JSON，字段包含：is_instruction (true/false)、normalized_instruction (string，可为空)、"
    "reason (string)。用户输入：{user_message}"
)


def build_complaint_report_prompt(context: PayComplaintReportPromptContext):
    """
    创建投诉举报报告的提示词模板，向大模型提供结构化上下文信息。
    """
    from common.langchain_compat import ChatPromptTemplate

    reference_examples = list(context.reference_examples or [])
    if not reference_examples:
        try:
            from common.payment_complaint_category_prompts import (
                DEFAULT_COMPLAINT_CATEGORY_KEY,
                get_complaint_prompt_profile,
            )

            default_profile = get_complaint_prompt_profile(DEFAULT_COMPLAINT_CATEGORY_KEY)
            reference_examples = [example.as_reference_block() for example in default_profile.examples]
        except Exception:
            reference_examples = [LEGACY_REFERENCE_REPORT_EXAMPLE]
    reference_block = "\n\n".join(example.strip() for example in reference_examples if example.strip())
    system_prompt_parts = [
        BASE_SYSTEM_PROMPT.strip(),
        "请参考以下示例报告的结构、语气与标题层级，生成内容时务必保持一致，并仅根据实际材料填充相应信息：",
        reference_block,
    ]
    if context.system_suffix:
        system_prompt_parts.append(context.system_suffix.strip())
    system_prompt = "\n\n".join(part for part in system_prompt_parts if part)

    metadata = {
        "report_subject": context.metadata.get("report_subject") or "投诉人相关",
        "report_addressee": context.metadata.get("report_addressee") or "监管机构",
        "preface_sentence": context.metadata.get("preface_sentence")
                            or "收到贵行转办后高度重视并进行了调查核实，现将相关情况报告如下：",
    }

    user_directives = (
        "\n".join(f"- {item}" for item in context.user_directives) if context.user_directives else "无"
    )

    format_template = context.format_instructions or REPORT_FORMAT_INSTRUCTIONS
    formatted_structure = format_template.format(**metadata)

    category_instr = context.category_prompt_instructions.strip() if context.category_prompt_instructions else ""

    # 新增：知识库上下文处理
    knowledge_context_part = ""
    if context.knowledge_context and context.knowledge_context.strip():
        knowledge_context_part = f"【检索到的相关知识库信息】\n{context.knowledge_context.strip()}\n\n"

    user_prompt = (
        "以下为投诉材料的整理内容，请撰写正式报告：\n"
        "【支付处问题材料摘要】\n{complaint_summary}\n\n"
        "【账户基本信息与调查发现】\n{investigation_details}\n\n"
        "【客服沟通记录摘要】\n{communication_summary}\n\n"
        "【其他补充材料】\n{other_material_insights}\n\n"
        "{knowledge_context}"  # 新增：知识库上下文占位符
        "【参考法律条款与内部依据】\n{legal_reference_notes}\n\n"
        "【类别写作指令】\n{category_prompt_instructions}\n\n"
        "【需遵循的用户指令】\n{user_directives}\n\n"
        "{formatted_structure}\n\n"
        "{structured_output_spec}"
    )

    if context.user_prompt_suffix:
        user_prompt = f"{user_prompt}\n{context.user_prompt_suffix.strip()}"

    prompt = ChatPromptTemplate.from_messages(
        [
            ("system", system_prompt),
            (
                "user",
                user_prompt,
            ),
        ]
    )
    # 补充用户提示词后缀
    if context.user_prompt_suffix:
        user_prompt = f"{user_prompt}\n{context.user_prompt_suffix.strip()}"

    # 步骤8：构建LangChain的ChatPromptTemplate（适配大模型调用）
    prompt = ChatPromptTemplate.from_messages(
        [
            ("system", system_prompt),  # 系统角色提示
            ("user", user_prompt),  # 用户输入+指令
        ]
    )

    # 步骤9：填充提示词模板的变量（兜底处理空值）
    return prompt.partial(
        complaint_summary=context.complaint_summary.strip() or "未提供相关材料。",
        investigation_details=context.investigation_details.strip() or "未提供相关材料。",
        communication_summary=context.communication_summary.strip() or "未提供相关材料。",
        other_material_insights=context.other_material_insights.strip() or "无其他补充材料。",
        legal_reference_notes=context.legal_reference_notes.strip(),
        category_prompt_instructions=category_instr or "请参考示例指令。",
        user_directives=user_directives,
        formatted_structure=formatted_structure,
        structured_output_spec=STRUCTURED_OUTPUT_SPEC,
        knowledge_context=knowledge_context_part,  # 新增：知识库上下文参数绑定
    )


@dataclass
class PaymentDirectiveClassifierResult:
    """用户指令分类结果的结构化载体"""
    is_instruction: bool  # 是否为实质性指令（True/False）
    normalized_instruction: Optional[str]  # 归一化后的指令内容（如“强调物流凭证”）
    reason: str  # 分类原因（如“用户要求补充物流凭证，属于需执行的指令”）


def build_directive_classifier_prompt(user_message: str) -> str:
    """
    返回用于分类用户输入的提示词文案。
    """
    return DIRECTIVE_CLASSIFIER_PROMPT.format(user_message=user_message.strip())
