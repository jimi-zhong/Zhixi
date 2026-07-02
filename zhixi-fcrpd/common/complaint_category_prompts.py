"""Category-aware prompt assets for投诉举报模块."""

from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Dict, List, Optional


@dataclass
class ComplaintPromptExample:
    """具体示例，包含原始指令与对应报告。"""

    instruction: str
    report_text: str
    source: str

    def as_reference_block(self) -> str:
        parts: List[str] = []
        if self.instruction:
            parts.append("【示例指令】\n" + self.instruction.strip())
        if self.report_text:
            parts.append("【示例报告】\n" + self.report_text.strip())
        parts.append(f"（来源：{self.source}）")
        return "\n\n".join(parts)


@dataclass
class ComplaintPromptProfile:
    """单一举报类别的提示词配置。"""

    key: str
    label: str
    legal_reference_notes: str
    metadata_overrides: Dict[str, str]
    system_suffix: str
    user_prompt_suffix: str
    format_instructions: str
    examples: List[ComplaintPromptExample]
    example_sources: List[str]
    version: str
    prompt_instructions: str


DEFAULT_COMPLAINT_CATEGORY_KEY = "payment_account_restriction"

_BASE_DIR = Path(__file__).resolve().parent.parent
_SAMPLE_ROOT = _BASE_DIR / "sample"


def _read_text_file(path: Path) -> str:
    if not path.exists():
        return ""
    with open(path, "r", encoding="utf-8") as fp:
        return fp.read()


def _normalize_text(text: str) -> str:
    lines = []
    for raw in (text or "").splitlines():
        stripped = raw.strip().strip("\ufeff")
        if not stripped:
            if lines and lines[-1] == "":
                continue
            lines.append("")
            continue
        lines.append(stripped)
    while lines and lines[-1] == "":
        lines.pop()
    return "\n".join(lines)


def _load_docx_text(path: Path) -> str:
    try:
        import docx2txt  # type: ignore
    except ImportError as exc:  # pragma: no cover - 依赖缺失不常见
        raise RuntimeError("docx2txt 未安装，无法解析示例报告") from exc

    try:
        content = docx2txt.process(str(path))
    except Exception as exc:  # pragma: no cover - 个别文件可能损坏
        raise RuntimeError(f"解析 {path} 失败: {exc}") from exc

    return _normalize_text(content)


def _truncate_text(text: str, max_chars: int = 6000) -> str:
    text = text.strip()
    if len(text) <= max_chars:
        return text
    return text[: max_chars - 20].rstrip() + "\n……（内容截断，详见原始示例）"


def _load_examples(folder: Path, prompt_text: str, max_examples: int = 2) -> List[ComplaintPromptExample]:
    docx_files = sorted(folder.glob("*.docx"))
    examples: List[ComplaintPromptExample] = []
    for path in docx_files[:max_examples]:
        try:
            normalized = _truncate_text(_load_docx_text(path))
        except Exception as exc:  # pragma: no cover - 读取失败时跳过
            print(f"提示词示例解析失败: {path} -> {exc}")
            continue
        examples.append(
            ComplaintPromptExample(
                instruction=_truncate_text(prompt_text, 6000),
                report_text=normalized,
                source=path.name,
            )
        )
    return examples


CATEGORY_CONFIG: Dict[str, Dict[str, object]] = {
    "transaction_information": {
        "label": "交易信息类",
        "folder": "01_transaction_information",
        "prompt_file": "transaction_information-prompts.txt",
        "legal_refs": """1、《支付结算管理办法》第三十六条：支付机构需按照监管要求保存、展示交易流水，为监管核查和消费者查询提供支撑。
2、《电子商务法》第三十一条：平台经营者应保障交易信息真实、完整并做好留痕。
3、《消费者权益保护法》第二十条：经营者须向消费者提供真实、完整的交易信息和凭证。""",
        "system_suffix": "该类举报重点在于核实交易记录、对账依据及信息披露，请清晰展示核查过程和可供调阅的证据。",
        "user_prompt_suffix": "请强调交易明细如何留痕、可否提供截图/账单，以及我司给予举报人的说明。",
        "format_instructions": """建议采用以下结构：
一、基本情况（含举报事项、举报账户、交易概况、涉诉主体等子项）。
二、事实经过及处理情况（列出我司调取流水、回溯日志、与举报人沟通的节点）。
三、关于本次举报的意见（逐条回应客户对交易真实性、信息披露及补偿诉求的主张）。
结尾保留附件说明与真实性承诺。""",
        "metadata": {
            "report_subject": "交易信息核查",
        },
        "version": "v1",
    },
    "payment_account_restriction": {
        "label": "支付账户限制类",
        "folder": "02_payment_account_restriction",
        "prompt_file": "payment_account_restriction-prompts.txt",
        "legal_refs": """1、《非银行支付机构网络支付业务管理办法》第十七条：支付机构应根据客户风险评级与交易行为采取风险控制措施，并可在必要时执行额度限制。
2、《中华人民共和国反洗钱法》第三条：金融机构应建立反洗钱内部控制制度，对可疑交易及时采取限制、调查等措施。
3、《微信支付用户服务协议》第2.4条：财付通有权根据国家法律法规、行业规范及监管要求，对账户功能、限额与服务进行调整。""",
        "system_suffix": "当前案件属于支付账户限额/风控争议，需重点阐述限额依据、风控证据及用户举证处理。",
        "user_prompt_suffix": "请在报告第三部分详细说明限额措施的法律依据，并澄清对零钱通等资金赎回功能的影响。",
        "format_instructions": """遵循以下结构与措辞：
一、举报事实核查情况（逐条列明举报内容、举报账户基本情况、涉诉账户管控情况，可增设（四）等补充条目）。
二、事实经过及处理情况（按时间顺序描述客服沟通过程与处理动作）。
三、关于本次举报的意见（逐条回应举报主张，引用法律法规和协议条款说明处理依据）。
正文末尾列出“附件：……”并附上《真实性承诺》，保留公司落款与成文日期。""",
        "metadata": {
            "report_subject": "支付账户限制",
            "report_addressee": "中国人民银行深圳市分行",
        },
        "version": "v1",
    },
    "withdrawal_service_fee": {
        "label": "提现服务费类",
        "folder": "03_withdrawal_service_fee",
        "prompt_file": "withdrawal_service_fee-prompts.txt",
        "legal_refs": """1、《价格法》第二十九条：经营者应严格执行明码标价制度，不得实施价格欺诈。
2、《非银行支付机构网络支付业务管理办法》第二十四条：支付机构应披露服务费用并提前告知收费标准。
3、《消费者权益保护法》第二十六条：格式条款涉及费用时应以显著方式提示。""",
        "system_suffix": "本案需阐明提现收费政策、费率调整流程和用户告知记录，突出收费合规性。",
        "user_prompt_suffix": "请在意见部分附上费率公示链接或截图描述，并说明针对该举报已采取的补偿或解释措施。",
        "format_instructions": """可沿用以下结构：
一、基本情况（包含举报诉求、交易核查、收费项目说明等）。
二、事实经过及处理情况（说明客服接诉、费用核对、与用户沟通及退费动作）。
三、关于本次举报的意见（逐项说明收费合法性、费用告知、后续优化计划）。
保持附件列表与真实性承诺。""",
        "metadata": {
            "report_subject": "提现费用争议",
        },
        "version": "v1",
    },
    "real_name_verification": {
        "label": "实名认证类",
        "folder": "04_real_name_verification",
        "prompt_file": "real_name_verification-prompts.txt",
        "legal_refs": """1、《反洗钱法》第十六条：金融机构需依法履行客户身份识别义务。
2、《反电信网络诈骗法》第十五条：网络身份信息应当真实、准确，并建立异常核验机制。
3、《支付机构客户身份识别和客户资料及交易记录保存管理办法》第二条：支付机构必须持续更新实名认证材料。""",
        "system_suffix": "围绕实名认证/资料校验争议，请明示核验依据、资料缺失项以及后续协助方案。",
        "user_prompt_suffix": "可在“事实经过”中列出通知用户补充材料的时间线，并说明加急处理路径。",
        "format_instructions": """建议结构：
一、基本情况（列明举报内容、实名账户、争议点）。
二、事实经过及处理情况（时间轴描述核验、驳回、补件、客服沟通）。
三、关于本次举报的意见（回应实名要求依据、整改动作、补偿安排）。
仍需附真实性承诺。""",
        "metadata": {
            "report_subject": "实名认证核查",
        },
        "version": "v1",
    },
    "transaction_limit": {
        "label": "交易年限额类",
        "folder": "05_transaction_limit",
        "prompt_file": "transaction_limit-prompts.txt",
        "legal_refs": """1、《支付机构反洗钱和反恐怖融资管理办法》第二十三条：支付机构应根据风险等级设置交易限额。
2、《非银行支付机构监督管理条例》第二十二条：需建立额度管理和风险预警机制。
3、《银行卡收单业务管理办法》第三十七条：收单机构可根据风险情况调整限额并应保留依据。""",
        "system_suffix": "本类案件聚焦年累计限额或单日限额机制，请交代限额产生依据与自动恢复条件。",
        "user_prompt_suffix": "在意见部分补充“若客户提供××材料后，可提请豁免/上调限额”的描述。",
        "format_instructions": """正文可分：
一、基本情况（举报要点、涉诉账户、限额规则）。
二、事实经过及处理情况（通知、申诉、风控复核、系统记录）。
三、关于本次举报的意见（逐条说明是否支持放宽限额，并列法律依据）。
附上附件与真实性承诺。""",
        "metadata": {
            "report_subject": "交易额度管理",
        },
        "version": "v1",
    },
    "merchant_management": {
        "label": "特约商户管理类",
        "folder": "06_merchant_management",
        "prompt_file": "merchant_management-prompts.txt",
        "legal_refs": """1、《非银行支付机构网络支付业务管理办法》第二十一条：支付机构应当审核特约商户真实交易背景并开展持续管理。
2、《中国人民银行关于加强支付受理终端及相关业务管理的通知》：明确收单机构需对商户入网、巡检、风险处置进行记录。
3、《网络交易监督管理办法》第九条、第十条：平台需核实入驻主体真实信息并制止违法违规交易。""",
        "system_suffix": "当前案件聚焦特约商户/合作机构管理，请详列商户基本信息、巡检、风控处置与后续整改计划。",
        "user_prompt_suffix": "若涉及多个商户，请分段分别列明名称、编码、风控动作与附件指引。",
        "format_instructions": """遵照样例输出：
一、基本情况（含举报内容、交易核查、涉诉支付账户、涉诉商户等子目，逐项说明）。
二、事实经过及处理情况（描述接诉、核查、与商户沟通及管控措施）。
三、关于本次举报的回复（说明商户管理责任、整改方案与风险控制，逐条回应）。
正文结束后列出附件并附《真实性承诺》。""",
        "metadata": {
            "report_subject": "特约商户管理",
        },
        "version": "v1",
    },
    "unlicensed_operation": {
        "label": "无证经营类",
        "folder": "07_unlicensed_operation",
        "prompt_file": "unlicensed_operation-prompts.txt",
        "legal_refs": """1、《支付结算管理办法》第三条：从事支付结算业务需取得相应许可。
2、《中国人民银行关于防范买卖支付账户（银行卡）风险的通知》：明确对无证收款、套码行为的查处要求。
3、《无证无照经营查处办法》第六条：监管机关可责令停止违法经营并予以处罚。""",
        "system_suffix": "请重点说明涉诉主体是否具备许可、我们的核查动作以及对违规终端采取的封禁措施。",
        "user_prompt_suffix": "建议列明与地方监管、警方的沟通情况，体现协同处置。",
        "format_instructions": """结构参考：
一、基本情况（举报内容、涉诉商户/个人、终端信息）。
二、事实经过及处理情况（接诉、核查、现场或线上巡检、处理结果）。
三、关于本次举报的回复（依法说明违规认定、已采取或计划中的整改措施）。
保留附件及真实性承诺。""",
        "metadata": {
            "report_subject": "无证经营查处",
        },
        "version": "v1",
    },
    "localized_physical_merchant": {
        "label": "实体商户本地化经营类",
        "folder": "08_localized_physical_merchant",
        "prompt_file": "localized_physical_merchant-prompts.txt",
        "legal_refs": """1、《支付机构客户身份识别和客户资料及交易记录保存管理办法》第六条：需持续掌握商户经营地点与真实业务。
2、《关于进一步加强支付结算管理防范电信网络新型违法犯罪有关事项的通知》：要求落实“本地化经营”核验。
3、《非银行支付机构网络支付业务管理办法》第二十一条：商户迁址或变更经营范围需重新评估。""",
        "system_suffix": "该类案件需突出商户经营地核查、巡检照片、整改期限及关闭风险。",
        "user_prompt_suffix": "请附上“现场核查情况说明”，写明是否已要求迁回本地或下线。",
        "format_instructions": """建议：
一、基本情况（举报概述、商户资料、经营范围）。
二、事实经过及处理情况（巡检安排、核查证据、沟通日志）。
三、关于本次举报的意见（说明是否判定非本地经营及对应整改方案）。
附真实性承诺。""",
        "metadata": {
            "report_subject": "实体商户本地化核查",
        },
        "version": "v1",
    },
    "barcode_payment": {
        "label": "条码支付类",
        "folder": "09_barcode_payment",
        "prompt_file": "barcode_payment-prompts.txt",
        "legal_refs": """1、《条码支付业务规范（试行）》：规定静态/动态条码的限额及风险控制要点。
2、《非银行支付机构网络支付业务管理办法》第二十四条：要求加强条码受理终端管理。
3、《关于加强条码支付业务安全管理的通知》：明确可疑条码的排查与暂停机制。""",
        "system_suffix": "条码类举报需交代涉诉终端、码牌归属、异常交易与处置措施。",
        "user_prompt_suffix": "若涉及第三方商户，请注明码牌巡检记录与整改函。",
        "format_instructions": """正文可包含：
一、基本情况（举报内容、条码编号、归属主体）。
二、事实经过及处理情况（监测记录、巡检、暂停、恢复、与用户沟通）。
三、关于本次举报的意见（说明认定结论及风险防控举措）。
保持附件与真实性承诺。""",
        "metadata": {
            "report_subject": "条码受理管理",
        },
        "version": "v1",
    },
    "outsourcing_provider": {
        "label": "外包服务商类",
        "folder": "10_outsourcing_provider",
        "prompt_file": "outsourcing_provider-prompts.txt",
        "legal_refs": """1、《支付机构信息科技外包风险管理指引》：要求明确信息科技外包的管理职责与审计要求。
2、《金融业信息技术外包风险管理指引》第二十二条：金融机构需对外包服务实施评估与监督。
3、《商业银行代理外包管理办法》相关条款：强调对外包机构的资质审核与持续管理。""",
        "system_suffix": "此类举报聚焦外包服务合规性，请披露合作方资质、合同要点、监督与整改措施。",
        "user_prompt_suffix": "可补充“我们已派驻××团队驻场复核/解除合作”的动作。",
        "format_instructions": """建议：
一、基本情况（举报内容、外包范围、合作方信息）。
二、事实经过及处理情况（合同审批、现场巡检、问题整改）。
三、关于本次举报的意见（说明责任划分、后续处罚或优化计划）。
附真实性承诺。""",
        "metadata": {
            "report_subject": "外包服务管理",
        },
        "version": "v1",
    },
    "personal_information_protection": {
        "label": "个人信息保护类",
        "folder": "11_personal_information_protection",
        "prompt_file": "personal_information_protection-prompts.txt",
        "legal_refs": """1、《个人信息保护法》第六条、第十三条：规定处理个人信息需有合法事由并遵循最小必要原则。
2、《网络安全法》第四十二条：网络运营者应对用户信息严格保密。
3、《中华人民共和国数据安全法》第三十一条：关键信息基础设施运营者需做好数据分类与安全管理。""",
        "system_suffix": "请详述涉及的数据范围、收集目的、权限控制以及用户授权记录。",
        "user_prompt_suffix": "在意见部分说明是否已完成数据删除/脱敏，并提供整改时限。",
        "format_instructions": """可参照：
一、基本情况（举报要点、账号信息、涉数据类型）。
二、事实经过及处理情况（取证、系统排查、通知用户、整改）。
三、关于本次举报的意见（合法性判断、整改承诺、追责安排）。
附真实性承诺。""",
        "metadata": {
            "report_subject": "个人信息保护",
        },
        "version": "v1",
    },
    "anti_money_laundering": {
        "label": "洗钱类举报",
        "folder": "12_anti_money_laundering",
        "prompt_file": "anti_money_laundering-prompts.txt",
        "legal_refs": """1、《反洗钱法》第四条、第十六条：支付机构必须履行客户身份识别和大额/可疑交易报告义务。
2、《金融机构大额和可疑交易报告管理办法》：规定上报标准与流程。
3、《支付机构反洗钱和反恐怖融资管理办法》第二十六条：要求建立客户风险评级及黑名单管理。""",
        "system_suffix": "需重点阐述交易监测模型、可疑交易报送、账户管控及与公安/人行协同情况。",
        "user_prompt_suffix": "请在意见部分交代客户若需解除管控需补充的材料及预计时限。",
        "format_instructions": """建议：
一、基本情况（举报内容、账户信息、风险等级）。
二、事实经过及处理情况（监测触发、冻结/延迟支付、报备流程）。
三、关于本次举报的意见（说明核查结论、持续风控措施、与监管沟通）。
附真实性承诺。""",
        "metadata": {
            "report_subject": "反洗钱核查",
        },
        "version": "v1",
    },
    "antitrust_unfair_competition": {
        "label": "垄断和不正当竞争类举报",
        "folder": "13_antitrust_unfair_competition",
        "prompt_file": "antitrust_unfair_competition-prompts.txt",
        "legal_refs": """1、《反垄断法》第十七条：禁止具有市场支配地位的经营者滥用地位。
2、《反不正当竞争法》第八条、第十二条：禁止捏造、散布虚假信息或采取不正当手段排挤竞争对手。
3、《电子商务法》第三十五条：平台应制定公平、透明的排名与流量分配规则。""",
        "system_suffix": "请阐明合作政策、费率规则及第三方准入标准，说明不存在垄断/搭售。",
        "user_prompt_suffix": "可附“我们已主动向××监管报备此政策并接受社会监督”的句式。",
        "format_instructions": """正文参考：
一、基本情况（举报事项、所涉政策、商户群体）。
二、事实经过及处理情况（政策制定背景、沟通情况、整改计划）。
三、关于本次举报的意见（从法律角度逐条回应垄断或不正当竞争指控）。
附真实性承诺。""",
        "metadata": {
            "report_subject": "竞争行为合规",
        },
        "version": "v1",
    },
    "fraud_victim": {
        "label": "被诈骗类",
        "folder": "14_fraud_victim",
        "prompt_file": "fraud_victim-prompts.txt",
        "legal_refs": """1、《非银行支付机构网络支付业务管理办法》第二十四条：支付机构对余额支付交易应当进行限额和风险监测。
2、《支付机构反洗钱和反恐怖融资管理办法》第二十条：支付机构应建立交易监测机制，识别疑似欺诈交易并采取控制措施。
3、《个人信息保护法》第六条、第九条：处理客户信息需最小必要、用途明确，并妥善记录调查行为。""",
        "system_suffix": "本案围绕客户被骗或遭非授权扣款，请逐条澄清涉案交易、资金去向与客服反馈，确保与示例语气一致。",
        "user_prompt_suffix": "在“事实经过及处理情况”段需转为文字描述，不能使用表格形式，确保内容结构清晰。",
        "format_instructions": """报告主体应包括：
一、基本情况（结合子项说明举报内容、涉案交易核查、涉诉商户/支付账户等信息），其中：
（二）交易核查情况：基于订单截图/交易流水，必须包含交易起止时间、总笔数、总金额、支付/收支类型、验证方式（密码/指纹/刷脸），且必须转为文字描述，不能使用表格形式。
二、事实经过及处理情况（首先总结，按照联系方式字段，说明联系电话有多少次客服记录，按照表格投诉内容字段、客服处理结果以及建议方案字段，整理客诉记录反馈的主要问题和处理结果。然后再详细说明每一次客服服务记录经过，内容包括来单时间年月日、投诉渠道、投诉内容、客服回复时间（如果为/则当时回访）、客服处理结果及建议方案。内容来源严格按照表格原文，不得随意增减，且必须转为文字描述，不能使用表格形式）。
三、关于本次举报的回复（对举报人提出的每一项诉求或指控逐条回应，并引用相应法规/协议）。
结尾保持附件清单与《真实性承诺》，落款为财付通支付科技有限公司。""",
        "metadata": {
            "report_subject": "支付被骗争议",
            "preface_sentence": "收到贵行转办关于客户被骗争议的函后，立即组织调查核实并汇总证据，具体如下：",
        },
        "version": "v1",
    },
    "account_breach": {
        "label": "被盗类",
        "folder": "15_account_breach",
        "prompt_file": "account_breach-prompts.txt",
        "legal_refs": """1、《非银行支付机构监督管理条例》第二十条、第二十四条：支付机构应落实交易验证责任，无法证明用户过错的情况下承担相应责任。
2、《非银行支付机构网络支付业务管理办法》第十九条、第二十二条：需采取有效措施验证交易合法性，确保要素独立与交易可追溯。
3、《最高人民法院关于审理银行卡民事纠纷案件若干问题的规定（2021）》第十二条：明确支付机构在盗刷纠纷中的赔付责任与举证要求。""",
        "system_suffix": "该类案件需突出盗刷路径、风控拦截记录、涉诉账户验证方式，并逐条回应用户诉求。",
        "user_prompt_suffix": "请在“关于本次举报的回复”部分对应用户每项主张给出结论性回应，必要时以编号列点。",
        "format_instructions": """请生成以下结构：
一、基本情况（逐项说明举报内容、交易核查、涉诉账户/亲属卡信息等）。
二、事实经过及处理情况（按时间线描述报案、客服响应、风控动作、证据收集等）。
三、关于本次举报的回复（对举报人提出的若干主张逐条答复，交代赔付责任及法规依据）。
最后保留附件说明及《真实性承诺》。""",
        "metadata": {
            "report_subject": "支付账户被盗",
        },
        "version": "v1",
    },
    "gambling_control": {
        "label": "赌博类",
        "folder": "16_gambling_control",
        "prompt_file": "gambling_control-prompts.txt",
        "legal_refs": """1、《治安管理处罚法》第二十六条：禁止组织或参与赌博活动，金融机构应协助监管打击涉赌账户。
2、《网络安全法》第二十四条：网络运营者不得为违法犯罪活动提供网络接入、服务器托管等服务。
3、《关于进一步加强支付结算管理防范电信网络新型违法犯罪有关事项的通知》：要求支付机构强化涉赌账户识别与拦截。""",
        "system_suffix": "涉赌举报需明确涉案账户、资金去向、拦截措施以及向监管/公安报告情况。",
        "user_prompt_suffix": "请在意见部分列明账户后续如何处置（冻结、止付、销户）以及协查进展。",
        "format_instructions": """结构示例：
一、基本情况（举报重点、涉案账户、关联商户）。
二、事实经过及处理情况（监测预警、止付、上报公安/人行、客服通知）。
三、关于本次举报的意见（表明我司态度、持续风控、配合执法计划）。
附真实性承诺。""",
        "metadata": {
            "report_subject": "涉赌账户核查",
        },
        "version": "v1",
    },
}


@lru_cache(maxsize=None)
def get_complaint_prompt_profile(category_key: Optional[str]) -> ComplaintPromptProfile:
    normalized = (category_key or DEFAULT_COMPLAINT_CATEGORY_KEY).strip() or DEFAULT_COMPLAINT_CATEGORY_KEY
    if normalized not in CATEGORY_CONFIG:
        normalized = DEFAULT_COMPLAINT_CATEGORY_KEY

    config = CATEGORY_CONFIG[normalized]
    folder = _SAMPLE_ROOT / str(config["folder"])
    if not folder.exists():
        raise FileNotFoundError(f"示例目录缺失: {folder}")

    prompt_path = folder / str(config["prompt_file"])
    prompt_text = _normalize_text(_read_text_file(prompt_path)) if prompt_path.exists() else ""

    examples = _load_examples(folder, prompt_text)
    example_sources = [example.source for example in examples]

    print(f"加载的示例数量: {len(examples)}")
    for i, example in enumerate(examples):
        print(f"示例 {i + 1}: 来自 {example.source}")

    return ComplaintPromptProfile(
        key=normalized,
        label=str(config["label"]),
        legal_reference_notes=str(config["legal_refs"]),
        metadata_overrides=dict(config.get("metadata", {})),
        system_suffix=str(config["system_suffix"]),
        user_prompt_suffix=str(config["user_prompt_suffix"]),
        format_instructions=str(config.get("format_instructions", "")),
        examples=examples,
        example_sources=example_sources,
        version=str(config["version"]),
        prompt_instructions=prompt_text,
    )


def list_available_complaint_categories() -> List[Dict[str, str]]:
    return [
        {"key": key, "label": str(config["label"])}
        for key, config in CATEGORY_CONFIG.items()
    ]
