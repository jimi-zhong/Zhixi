"""Prompt assets for the complaint report workflow."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, Optional

from pydantic import BaseModel, Field

LEGACY_REFERENCE_REPORT_EXAMPLE = """【示例报告】
财付通支付科技有限公司
关于陈坚文投诉事项处理报告
中国人民银行深圳市分行：
财付通支付科技有限公司（以下简称“财付通公司”或“我司”）于2025年6月24日收悉贵行转来关于陈坚文投诉的函后，高度重视并进行了调查核实，现将相关情况报告如下：
一、投诉内容及争议焦点
（一）投诉内容
2025年6月24日，我司收到贵行转来的关于陈坚文（联系电话：13726540537、13632734788）投诉的函。投诉人反映其微信支付账号已长时间受限，尝试通过电话反馈无法接通，要求解除微信支付限制。
（二）争议焦点
微信支付账户功能限制
二、调查结果
（一）微信支付账户限制情况
经我司核实，涉诉账户为投诉人陈坚文名下微信支付账户（账户号：085e9858e103eb5583010c0e8@wx.tenpay.com，下称“微信支付账户1”），该微信支付账户被多名用户投诉欺诈交易，被投诉情况如下：投诉人通过快手平台引流至微信渠道，与用户达成钥匙扣、服装、鞋等商品的线上交易；用户支付完货款后，投诉人未按约定履行发货义务，反而向用户提供虚假物流单号，并以“快递遗失”为由推诿责任；经用户多次催促沟通后，投诉人仍持续拖延处理，后续一直沉默无回应（详见附件：微信支付账户1被投诉情况汇总）。我司评估认为微信支付账户1涉嫌欺诈交易的风险，故于2022年3月10日对微信支付账户1采取了禁止收付款功能（不可提现）的限制措施，并禁止以投诉人的身份证件信息实名注册新的微信账户。
同时，基于同主体风险防控原则，我司于2022年3月11日对投诉人名下的其他三个微信支付账户（①账户号：085e9858e9e1db06ee7ced2a4@wx.tenpay.com，下称“微信支付账户2”；②账户号：085e9858efeec13103d0cdde3@wx.tenpay.com，下称“微信支付账户3”；③账户号：085e9858e58499e2293601137@wx.tenpay.com，下称“微信支付账户4”）采取了禁止收付款功能（可提现）的限制措施。
随后，投诉人于2022年3月19日04:55:37注销了微信支付账户4。
（二）投诉处理过程及核实情况
2023年4月4日，投诉人首次通过客服热线95017向我司反馈微信支付账户1的功能限制问题，投诉人声称自己并无欺诈行为，针对微信支付账户1被投诉的交易，部分属于对方还款，部分是因物流问题未成功发货的交易，且无法提供相关证明资料。
经我司对交易记录进行溯源，并结合用户投诉内容等多方面核实，发现投诉人名下多个微信支付账户存在大量被投诉记录，具体情况如下：（一）微信支付账户1于2022年2月26日至2023年4月2日期间被6名用户投诉“出售钥匙扣、衣服、鞋子等商品，收款不发货，给虚假快递单号，谎称快递丢件，拖延时间，最终不回复消息失联”；（2）微信支付账户2于2023年5月23日被1名用户投诉“买了他的商品，购买之前他保证过可以退货，我买了不合适，想退，他貌似把我拉黑了不回信息退不了，金额196”；（communication）微信支付账户4于2023年2月25日至2023年4月16日期间被13名用户投诉“交易服饰商品，收款不发货，拖延时间不回复消息，最终失联”。前述投诉内容均指向“收款后未实际发货”、“提供虚假物流单号”等疑似欺诈交易情形，尽管投诉人否认存在欺诈行为，但未提供任何有效证明材料（包括交易双方聊天记录、物流单号信息、还款凭证等）来佐证。我司综合评估认为无法排除投诉人名下微信支付账户的欺诈交易风险，故暂不支持解除微信支付账户1的功能限制。
考虑到投诉人名下无其他可用于日常支付的账户，且其名下微信支付账户近期无新增投诉记录，我司酌情评估后决定可为其提供以下二选一的特殊处理方案：协助其注册一个新的微信支付账户，或者解除名下无违规账户（即微信支付账户3）的限制措施，以满足其日常生活的使用需求。为此，我司客服于2023年4月6日电话联系投诉人并引导其补充手持身份证件的照片进行身份核验，投诉人表示接受。
随后，投诉人于2023年4月14日通过腾讯客服公众号提供了手持身份证件照片，申请解除微信支付账户（账户号：085e9858e7626b3e13051880e@wx.tenpay.com）的实名认证拦截。经我司核实，投诉人在2023年4月14日当天操作实名认证新的微信支付账户（账户号：085e9858e7626b3e13051880e@wx.tenpay.com）时被拦截3次，我司审核资料无误后于当天协助解除了该微信支付账户的实名认证拦截限制。投诉人于2023年4月15日19:20:55对微信支付账户（账户号：085e9858e7626b3e13051880e@wx.tenpay.com，下称“微信支付账户5”）进行了实名认证，于2024年8月31日12:16：23注销了微信支付账户3。
后续，投诉人于2025年6月15日通过腾讯客服公众号再次向我司反馈微信支付账户1的限制问题。经我司核实，投诉人此前否认存在欺诈行为，但目前仍未提供任何有效证明材料（包括交易双方聊天记录、物流单号信息、还款凭证等）佐证其主张。我司评估认为无法排除投诉人名下微信支付账户的欺诈交易风险，故暂不支持解除微信支付账户1的功能限制。考虑到投诉人已将微信支付账户1中疑似欺诈交易的资金予以转移，该账户当前余额仅3.72元（金额较小），且限制时间已超过3年，持续限制提现功能的实际风险防控意义有限，我司评估认为可解除微信支付账户1的提现功能限制。但为持续监测风险，仍维持账户收付款功能的限制，防止潜在违规行为。
我司客服于2025年6月15日电话联系投诉人，我司客服告知：已协助申请解除微信支付账户1的提现功能限制（一个工作日后可提取账户内剩余资金），但收付款限制不予解除。投诉人表示接受，并于2025年6月16日14:52:08提现了微信支付账户1内的剩余资金3.72元。
（三）再次评估情况
经我司再次核实，自2023年4月4日起，投诉人多次向我司反馈微信支付账户1的限制问题。我司核查到投诉人名下多个微信支付账户存在同类型投诉（均为收款后未履约发货），并已多次引导投诉人进行举证。投诉人虽主张部分交易为“借款还款”或“物流异常”，但始终未提交有效反证材料（如交易真实性证明、物流履约记录等）。结合其历史交易行为模式及风险特征，我司评估认为无法排除微信支付账户1、微信支付账户2和微信支付账户4的欺诈交易风险【备注：投诉人于2022年3月19日04:55:37注销了微信支付账户4，于2024年8月31日12:16：23注销了微信支付账户3】。基于风险防控原则，为维护用户资金安全及平台交易秩序，故暂不支持解除微信支付账户1的功能限制。但我司已于2023年4月6日为其提供了特殊处理方案，投诉人已接受该方案并在我司客服协助下于2023年4月15日完成了新的微信支付账户的实名注册（即微信支付账户5）。此方案为最终处理结果，我司客服建议投诉人使用名下其他状态正常的微信支付账户。
三、处理依据
1、根据《非银行支付机构网络支付业务管理办法》第十七条规定：“支付机构应当综合客户类型、身份核实方式、交易行为特征、资信状况等因素，建立客户风险评级管理制度和机制，并动态调整客户风险评级及相关风险控制措施。支付机构应当根据客户风险评级、交易验证方式、交易渠道、交易终端或接口类型、交易类型、交易金额、交易时间、商户类别等因素，建立交易风险管理制度和交易监测系统，对疑似欺诈、套现、洗钱、非法融资、恐怖融资等交易，及时采取调查核实、延迟结算、终止服务等措施。”
2、根据《微信支付用户服务协议》第9.1条规定：“你理解，本公司有权依据相关法律规定对你的微信支付交易进行风险管控。当你有可疑交易或有违反法律规定或本协议约定之情形时，本公司有权暂停、中断或终止向你提供本服务（如对你微信支付账户名下的款项和在途交易采取限制交易、暂停交易、取消交易、调账等措施）。若本公司决定终止向你提供本服务的全部或部分服务，本公司有权将你的微信支付账户中的合法资金退回到你绑定的银行账户，若你的微信支付账户中的资金涉嫌违法或犯罪事项，本公司有权对你的微信支付账户及账户中的资金采取关闭收付款、提现等功能的措施，并根据国家有权机关的指令对资金予以冻结、扣划。”
四、客服沟通处理情况
1、收到贵行转办前：投诉人于2023年4月4日10:58通过客服热线反馈微信支付账户1的交易限制问题，我司客服于2023年4月5日17:19电话联系投诉人，我司客服告知微信账户1被他人投诉收款不发货，投诉人表示：自己不存在欺诈他人的行为，在被投诉的交易中，部分是对方归还给自己的钱，还有未发货成功的情况（是物流方面出现问题所致）。我司客服询问是否可以提供相关的证明资料？投诉人表示无法提供，要求再次核实。我司客服告知会再次协助核实。
我司客服于2023年4月6日11:11电话联系投诉人，我司客服告知：其名下多个微信支付账户被多人投诉收款不发货，涉嫌违规的风险，账户限制不予解除。鉴于投诉人名下无可用的账户，可补充手持身份证件照片，我司可协助开通一个新的账户。投诉人表示接受。
投诉人于2023年4月14日16:48通过腾讯客服公众号提供手持身份证件照片，申请解除实名认证微信支付账户：085e9858e7626b3e13051880e@wx.tenpay.com的拦截限制。我司客服核实资料无误后于当天协助解除了该微信支付账户的实名认证拦截限制。
投诉人于2025年6月15日12:31通过腾讯客服公众号再次反馈微信支付账户1的限制问题。经我司客服核实，微信支付账户1当前余额为3.72元，金额较小且限制时间较长，我司评估认为可解除微信支付账户1的提现功能限制。故我司客服于2025年6月15日16:26电话联系投诉人，我司客服告知：已协助申请解除微信支付账户1的提现功能限制，一个工作日后可提取账户内剩余资金，但收付款限制不予解除。
2、收到贵行转办后：我司客服于2025年6月24日15:15电话联系投诉人，投诉人未接听电话，故我司客服于2025年6月24日15:17发送短信引导投诉人保持手机畅通或关闭电话拦截功能。
我司客服于2025年6月24日16:47电话联系投诉人，投诉人表示手机号：13726540537、13632734788都是自己的，当前需要处理微信支付账户1的限制问题，我司客服引导投诉人耐心等待，投诉人接受，并要求后续联系手机号：13632734788。
我司客服于2025年6月25日17:38电话联系投诉人，我司客服告知暂不支持解除微信支付账户1的限制措施，投诉人表示了解但不接受。
我司客服于2025年6月30日10:30和2025年6月30日10:31电话联系投诉人，我司客服告知：经我司核实，投诉人自2023年4月4日起多次向我司反馈微信账户的限制问题，期间客服已多次引导投诉人进行举证，但投诉人表示无法提供证明资料。在此情况下，我司难以排除投诉人名下微信账户的风险，所以限制无法解除。但是鉴于投诉人名下无可用的账户，因此我司经过酌情评估后，提供了特殊处理方案：投诉人可以补充手持身份证件照片，我司会协助开通一个新的账户。投诉人接受该方案，并于2023年4月14日16:48通过腾讯客服公众号提交了手持身份证件照片。客服在核实资料无误后，于当天协助解除了实名认证微信支付账户（085e9858e7626b3e13051880e@wx.tenpay.com）的实名认证拦截限制。投诉人在2023年4月15日对该微信账户完成了实名认证。此方案已是最终处理方案，微信支付账户1的限制不予解除，建议使用名下其他状态正常的账户。投诉人听完后挂断电话。
我司客服于2025年6月30日10:32再次电话联系投诉人，投诉人表示不要再给自己打电话了，随后投诉人直接挂断电话。
投诉人对我司处理结果表示不满意。
特此报告。
 财付通支付科技有限公司
2025年6月27日
【示例结束】"""
DEFAULT_LEGAL_REFERENCES = """1、根据《非银行支付机构网络支付业务管理办法》第十七条规定：“支付机构应当综合客户类型、身份核实方式、交易行为特征、资信状况等因素，建立客户风险评级管理制度和机制，并动态调整客户风险评级及相关风险控制措施。支付机构应当根据客户风险评级、交易验证方式、交易渠道、交易终端或接口类型、交易类型、交易金额、交易时间、商户类别等因素，建立交易风险管理制度和交易监测系统，对疑似欺诈、套现、洗钱、非法融资、恐怖融资等交易，及时采取调查核实、延迟结算、终止服务等措施。”
2、根据《微信支付用户服务协议》第9.1条规定：“你理解，本公司有权依据相关法律规定对你的微信支付交易进行风险管控。当你有可疑交易或有违反法律规定或本协议约定之情形时，本公司有权暂停、中断或终止向你提供本服务（如对你微信支付账户名下的款项和在途交易采取限制交易、暂停交易、取消交易、调账等措施）。若本公司决定终止向你提供本服务的全部或部分服务，本公司有权将你的微信支付账户中的合法资金退回到你绑定的银行账户，若你的微信支付账户中的资金涉嫌违法或犯罪事项，本公司有权对你的微信支付账户及账户中的资金采取关闭收付款、提现等功能的措施，并根据国家有权机关的指令对资金予以冻结、扣划。”"""


class ComplaintReportPromptContext(BaseModel):
    complaint_summary: str = ""
    investigation_details: str = ""
    communication_summary: str = ""
    other_material_insights: str = ""
    legal_reference_notes: str = DEFAULT_LEGAL_REFERENCES
    user_directives: List[str] = Field(default_factory=list)
    metadata: Dict[str, Optional[str]] = Field(default_factory=dict)
    reference_examples: List[str] = Field(default_factory=list)
    system_suffix: Optional[str] = None
    user_prompt_suffix: Optional[str] = None
    category_key: Optional[str] = None
    profile_label: Optional[str] = None
    profile_version: Optional[str] = None
    format_instructions: Optional[str] = None
    category_prompt_instructions: Optional[str] = None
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
……（结合“投诉举报问题”材料生成）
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


def build_complaint_report_prompt(context: ComplaintReportPromptContext):
    """
    创建投诉举报报告的提示词模板，向大模型提供结构化上下文信息。
    """
    from common.langchain_compat import ChatPromptTemplate

    reference_examples = list(context.reference_examples or [])
    if not reference_examples:
        try:
            from common.complaint_category_prompts import (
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
        "以下为投诉举报材料的整理内容，请撰写正式报告：\n"
        "【投诉举报问题材料摘要】\n{complaint_summary}\n\n"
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

    return prompt.partial(
        complaint_summary=context.complaint_summary.strip() or "未提供相关材料。",
        investigation_details=context.investigation_details.strip() or "未提供相关材料。",
        communication_summary=context.communication_summary.strip() or "未提供相关材料。",
        other_material_insights=context.other_material_insights.strip() or "无其他补充材料。",
        knowledge_context=knowledge_context_part,  # 新增：知识库上下文参数绑定
        legal_reference_notes=context.legal_reference_notes.strip(),
        category_prompt_instructions=category_instr or "请参考示例指令。",
        user_directives=user_directives,
        formatted_structure=formatted_structure,
        structured_output_spec=STRUCTURED_OUTPUT_SPEC,
    )


@dataclass
class DirectiveClassifierResult:
    is_instruction: bool
    normalized_instruction: Optional[str]
    reason: str


def build_directive_classifier_prompt(user_message: str) -> str:
    """
    返回用于分类用户输入的提示词文案。
    """
    return DIRECTIVE_CLASSIFIER_PROMPT.format(user_message=user_message.strip())
