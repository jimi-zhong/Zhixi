"""支付处投诉模块."""
from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Dict, List, Optional
from typing import Optional, List, Dict
from pathlib import Path
from dataclasses import dataclass

@dataclass
class PaymentComplaintPromptExample:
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
class PaymentComplaintPromptProfile:
    """单一投诉类别的提示词配置。"""

    key: str
    label: str
    legal_reference_notes: str
    metadata_overrides: Dict[str, str]
    system_suffix: str
    user_prompt_suffix: str
    format_instructions: str
    examples: List[PaymentComplaintPromptExample]
    example_sources: List[str]
    version: str
    prompt_instructions: str
'''默认投诉类别标识：若传入的类别不存在，默认使用 “反赌诈风险管控类”。'''
DEFAULT_COMPLAINT_CATEGORY_KEY = "anti_gambling_anti_fraud_risk_management"


_BASE_DIR = Path(__file__).resolve().parent.parent  # 指向 zhixi-fcrpd 根目录
_SAMPLE_ROOT = _BASE_DIR / "Complaint_Report_Prompt_Words"
#issue. _read_text_file：读取文本文件+
# 核心：安全读取文本文件，处理 “文件不存在” 的边界情况。
def _read_text_file(path: Path) -> str:

    """
    读取文本文件内容

    参数:
        path (Path): 文件路径对象

    返回:
        str: 文件内容，如果文件不存在则返回空字符串
    """
    if not path.exists():
        return ""  # 文件不存在时返回空字符串
    with open(path, "r", encoding="utf-8") as fp:  # 使用UTF-8编码打开文件
        return fp.read()  # 读取并返回文件内容

'''清理文本中的冗余空格、BOM 字符、连续空行，保证文本格式整洁（避免 AI 处理时受格式干扰）'''
def _normalize_text(text: str) -> str:
    lines = []
    for raw in (text or "").splitlines():  # 按行拆分文本
        stripped = raw.strip().strip("\ufeff")  # 去除首尾空格+BOM（UTF-8签名）
        if not stripped:  # 空行处理：避免连续空行
            if lines and lines[-1] == "":
                continue
            lines.append("")
            continue
        lines.append(stripped)  # 非空行保留（已去空格）
    while lines and lines[-1] == "":  # 移除末尾的空行
        lines.pop()
    return "\n".join(lines)  # 重新拼接为单行分隔的文本

'''读取 docx 文件并规范化'''
def _load_docx_text(path: Path) -> str:
    try:
        import docx2txt  # 动态导入docx解析库
    except ImportError as exc:
        raise RuntimeError("docx2txt 未安装，无法解析示例报告") from exc

    try:
        content = docx2txt.process(str(path))  # 解析docx为纯文本
    except Exception as exc:
        raise RuntimeError(f"解析 {path} 失败: {exc}") from exc

    return _normalize_text(content)  # 对解析后的文本做规范化

'''_truncate_text：文本截断（避免超长）'''
def _truncate_text(text: str, max_chars: int = 6000) -> str:
    text = text.strip()
    if len(text) <= max_chars:  # 长度未超限制，直接返回
        return text
    # 超长则截断，保留末尾提示“内容截断”
    return text[: max_chars - 20].rstrip() + "\n……（内容截断，详见原始示例）"

'''_load_examples：加载某类别的示例列表'''


def _load_examples(folder: Path, prompt_text: str, max_examples: int = 100) -> List[PaymentComplaintPromptExample]:
    docx_files = sorted(folder.glob("*.docx"))
    examples: List[PaymentComplaintPromptExample] = []
    for path in docx_files[:max_examples]:
        try:
            normalized = _truncate_text(_load_docx_text(path))
        except Exception as exc:  # pragma: no cover - 读取失败时跳过
            print(f"提示词示例解析失败: {path} -> {exc}")
            continue
        examples.append(
            PaymentComplaintPromptExample(
                instruction=_truncate_text(prompt_text, 6000),
                report_text=normalized,
                source=path.name,
            )
        )
    return examples

'''核心字典配置'''
from typing import Dict, Any

# 投诉类别配置字典（包含全部12个类别）

from typing import Dict, Any

CATEGORY_CONFIG: Dict[str, Dict[str, object]] = {
    # issue. 反赌博反欺诈风险管理
    "anti_gambling_anti_fraud_risk_management": {
        "label": "反赌诈风险管控类",
        "folder": "01_anti_gambling_anti_fraud_risk_management",
        "prompt_file": "prompts.txt",
        "legal_refs": """1、《中华人民共和国反电信网络诈骗法》第二十三条：银行业金融机构、非银行支付机构应当建立完善涉诈资金监测、识别、拦截、止付、冻结、返还机制，提升涉诈资金处置能力。
2、《支付结算管理办法》第三十六条：商业银行应当对支付指令的受理、审核、发送、执行等环节进行有效控制，确保支付指令的完整性、准确性和及时性。
3、《非银行支付机构网络支付业务管理办法》第二十七条：支付机构应当建立健全风险监测系统，对网络支付业务进行实时监测，发现异常交易的，应当及时采取延迟结算、暂停交易、限制账户功能等风险控制措施。
4、《中华人民共和国反洗钱法》第十二条：金融机构应当按照规定建立和实施客户身份识别制度。""",
        "system_suffix": "该类投诉重点在于核实交易记录的真实性、交易对手方资质、资金流向是否符合反赌博反欺诈相关监管要求，需重点分析交易时间、金额、频率等特征是否异常。",
        "user_prompt_suffix": "请强调交易明细如何留痕、异常交易的识别依据，以及针对风险交易的处置建议。",
        "format_instructions": """建议采用以下结构：
一、投诉内容及争议焦点（含投诉内容：争议焦点等子项）。
二、调查结果（（一）微信支付账户限制情况（1、涉诉账户基本信息：2、账户管控情况等子类）、（二）投诉处理过程及核实情况（需要原始事实，还原调查结果描述，处理情况说明）、（三）再次评估情况等子类）。
三、处理依据（逐指支撑投诉处理结论的政策、制度或协议根源，需实现“来源清晰、条款可查、逻辑自洽”，明确两类依据及表述规范）。
四、客服沟通处理情况（对《财付通消费者投诉处理反馈表》中“与金融消费者的沟通情况”模块进行标准化优化）
结尾保留附件说明与真实性承诺。""",
        "metadata": {
            "report_subject": "反赌诈风险管控核查"
        },
        "version": "v1"
    },

    # 2. 个人反洗钱合规
    "personal_anti_money_laundering_compliance": {
        "label": "个人反洗钱合规履职",
        "folder": "02_personal_anti_money_laundering_compliance",
        "prompt_file": "prompts.txt",
        "legal_refs": """1、《中华人民共和国反洗钱法》第十六条：金融机构应当按照规定建立客户身份资料和交易记录保存制度。
2、《金融机构客户身份识别和客户身份资料及交易记录保存管理办法》（银发〔2007〕2号）第十七条：金融机构在与客户的业务关系存续期间，应当采取持续的客户身份识别措施。
2、《非银行支付机构反洗钱和反恐怖融资管理办法》（中国人民银行令〔2021〕第1号）第二十条：支付机构应当对个人客户开展客户身份识别，核实客户身份信息，了解客户交易目的和交易性质。
3、《中华人民共和国反恐怖主义法》第二十四条：金融机构和特定非金融机构应当依法履行反恐怖融资义务，建立健全反恐怖融资内部控制制度。""",
        "system_suffix": "该类投诉聚焦个人客户的身份核验、交易行为是否符合反洗钱合规要求，需分析个人资金来源、交易目的、身份信息真实性等核心要点。",
        "user_prompt_suffix": "请明确个人反洗钱合规的核查要点、身份核验的关键环节，以及不合规行为的整改建议。",
        "format_instructions": """遵循以下结构与措辞：
一、投诉内容及争议焦点（含投诉内容，争议焦点等子项）。
二、调查结果（（一）微信支付账户限制情况（1、涉诉账户基本信息：2、账户管控情况等子类）、（二）与投诉人沟通情况情况（需要原始事实，还原调查结果描述，处理情况说明）、（三）再次评估情况等子类）。
三、处理依据（逐指支撑投诉处理结论的政策、制度或协议根源，需实现“来源清晰、条款可查、逻辑自洽”，明确两类依据及表述规范）。
四、客服沟通处理情况（对《财付通消费者投诉处理反馈表》中“与金融消费者的沟通情况”模块进行标准化优化，具体调整规则及要求如下：
（1）日期规范：沟通日期需完整标注为【××年××月××日××：××：××】格式；若沟通无明确时间节点（如仅提及“当日联系”但无时分），则无需填写日期，保证时间记录的准确性与必要性。
（2）术语统一：将沟通主体“我方人员”类表述统一替换为“我司客服”，投诉对象“用户”统一规范为“投诉人”，强化身份识别的专业性与一致性。
（3）渠道表述完整：“95017/客服热线”类表述，统一修正为“客服热线95017”。
（4）表达完整性：沟通记录需满足主谓宾结构完整，语句逻辑连贯、表述流畅，避免碎片化信息，但不可篡改沟通内容
）
结尾保留附件说明与真实性承诺。""",
        "metadata": {
            "report_subject": "个人反洗钱合规核查"
        },
        "version": "v1"
    },

    # communication. 有权机关监管
    "authorized_authorities_supervision": {
        "label": "有权机关管控",
        "folder": "03_authorized_authorities_supervision",
        "prompt_file": "prompts.txt",
        "legal_refs": """1、《中华人民共和国刑事诉讼法》第一百四十四条：人民检察院、公安机关根据侦查犯罪的需要，可以依照规定查询、冻结犯罪嫌疑人的存款、汇款、债券、股票、基金份额等财产。
2、《银行业金融机构协助人民检察院公安机关国家安全机关查询冻结工作规定》（银监发〔2014〕53号）第三条：银行业金融机构应当依法协助人民检察院、公安机关、国家安全机关查询、冻结单位或个人在本机构的涉案存款、汇款等财产。
3、《非银行支付机构协助查询、冻结、扣划工作管理办法》（银发〔2016〕34号）第四条：支付机构应当依法协助有权机关办理查询、冻结、扣划业务，不得拖延、拒绝、阻挠。
4、《中华人民共和国行政强制法》第二十九条：冻结存款、汇款应当由法律规定的行政机关实施，不得委托给其他行政机关或者组织；其他任何行政机关或者组织不得冻结存款、汇款。""",
        "system_suffix": "该类投诉围绕配合有权机关（公安、检察、法院等）开展查询、冻结、扣划等监管操作的合规性，需核实操作流程、审批手续、反馈时效是否符合规定。",
        "user_prompt_suffix": "请说明有权机关监管操作的合规流程、存在的问题及改进方向，重点强调配合监管的责任与义务。",
        "format_instructions": """可沿用以下结构：
一、投诉内容及争议焦点（含投诉内容：争议焦点等子项）。
二、调查结果（（一）有权机关管控情况、（二）与投诉人沟通情况（需要聚焦投诉人反馈的“原始事实”，需完整还原，写我司的处理情况，体现内部主动核实的动作与结果”，突出调查的“主动性”与“时效性”）、（三）再次评估情况（针对投诉事件的最终处理态度，主要围绕“事实清晰、合规有据、引导明确、协助到位”的核心逻辑）等子类）。
三、处理依据（指支撑投诉处理结论的政策、制度或协议根源，需实现“来源清晰、条款可查、逻辑自洽”，明确两类依据及表述规范）。
四、客服沟通处理情况（对《财付通消费者投诉处理反馈表》中“与金融消费者的沟通情况”模块进行标准化优化）
结尾保留附件说明与真实性承诺。""",
        "metadata": {
            "report_subject": "有权机关监管配合核查"
        },
        "version": "v1"
    },

    # others. 交易纠纷
    "transaction_disputes": {
        "label": "交易纠纷",
        "folder": "04_transaction_disputes",
        "prompt_file": "prompts.txt",
        "legal_refs": """1、《中华人民共和国消费者权益保护法》第五十三条：经营者以预收款方式提供商品或者服务的，应当按照约定提供。未按照约定提供的，应当按照消费者的要求履行约定或者退回预付款；并应当承担预付款的利息、消费者必须支付的合理费用。
2、《非银行支付机构支付业务办法》（中国人民银行令〔2010〕第2号）第四十六条：支付机构应当建立健全交易纠纷处理机制，妥善处理交易纠纷。
2、《网络交易监督管理办法》（国家市场监督管理总局令第37号）第二十一条：网络交易经营者应当建立便捷、有效的投诉举报处理机制，公开投诉举报方式，及时受理并处理投诉举报。
3、《中华人民共和国民法典》第五百七十七条：当事人一方不履行合同义务或者履行合同义务不符合约定的，应当承担继续履行、采取补救措施或者赔偿损失等违约责任。""",
        "system_suffix": "该类投诉核心是买卖双方、支付方与收款方之间的交易争议，需核实交易事实、责任归属、退款/赔付的合理性，重点分析纠纷产生的原因及处置方案。",
        "user_prompt_suffix": "请清晰梳理交易纠纷的事实脉络、责任划分依据，以及可落地的纠纷解决建议。",
        "format_instructions": """建议结构：
一、投诉内容及争议焦点（含投诉内容：争议焦点等子项）。
二、调查结果（（一）交易核查情况、（二）与投诉人沟通情况（需要聚焦投诉人反馈的“原始事实”，需完整还原，写我司的处理情况，体现内部主动核实的动作与结果”，突出调查的“主动性”与“时效性”）、（三）再次评估情况（针对投诉事件的最终处理态度，需结合“调查事实+平台规则+监管要求”）等子类）。
三、处理依据（指支撑投诉处理结论的政策、制度或协议根源，需实现“来源清晰、条款可查、逻辑自洽”，明确两类依据及表述规范）。
四、客服沟通处理情况（对《财付通消费者投诉处理反馈表》中“与金融消费者的沟通情况”模块进行标准化优化）
结尾保留附件说明与真实性承诺。""",
        "metadata": {
            "report_subject": "交易纠纷核查与处置"
        },
        "version": "v1"
    },

    # 5. 用户被骗交易
    "user_defrauded_transactions": {
        "label": "用户被骗交易",
        "folder": "05_user_defrauded_transactions",
        "prompt_file": "prompts.txt",
        "legal_refs": """1、《中华人民共和国刑法》第二百六十六条：诈骗公私财物，数额较大的，处三年以下有期徒刑、拘役或者管制，并处或者单处罚金；数额巨大或者有其他严重情节的，处三年以上十年以下有期徒刑，并处罚金。
2、《中华人民共和国反电信网络诈骗法》第三十八条：银行业金融机构、非银行支付机构违反本法规定，未履行涉诈资金监测、识别、拦截、止付、冻结、返还义务的，由有关主管部门责令改正，给予警告，没收违法所得，并处违法所得一倍以上十倍以下罚款。
3、《电信网络诈骗及其关联违法犯罪联合惩戒办法》（公通字〔2022〕14号）第七条：金融机构、支付机构应当严格落实客户身份识别制度，加强对涉诈异常交易的监测、识别和阻断。
4、《非银行支付机构网络支付业务管理办法》第二十八条：支付机构应当建立风险准备金制度和交易赔付制度，并对不能有效证明因客户原因导致的资金损失先行赔付。""",
        "system_suffix": "该类投诉针对用户因电信诈骗、网络诈骗等导致的资金损失，需核实被骗过程、资金流向、平台风控措施是否到位，提出止损及追偿建议。",
        "user_prompt_suffix": "请详细分析被骗交易的风控漏洞、资金溯源结果，以及针对用户的止损建议和平台的整改措施。",
        "format_instructions": """报告主体应包括：
一、投诉内容及争议焦点（含投诉内容：争议焦点等子项）。
二、调查结果（（一）交易核查情况、（二）与投诉人沟通情况（需要聚焦投诉人反馈的“原始事实”，需完整还原，写我司的处理情况，体现内部主动核实的动作与结果”，突出调查的“主动性”与“时效性”）、（三）再次评估情况（针对投诉事件的最终处理态度，需结合“调查事实+平台规则+监管要求”）等子类）。
三、处理依据（指支撑投诉处理结论的政策、制度或协议根源，需实现“来源清晰、条款可查、逻辑自洽”，明确两类依据及表述规范）。
四、客服沟通处理情况（对《财付通消费者投诉处理反馈表》中“与金融消费者的沟通情况”模块进行标准化优化）
结尾保留附件说明与真实性承诺。""",
        "metadata": {
            "report_subject": "用户被骗交易核查与止损",
            "preface_sentence": "收到贵行转办关于客户被骗争议的函后，立即组织调查核实并汇总证据，具体如下："
        },
        "version": "v1"
    },

    # 6. 商户风险处置
    "merchant_risk_disposal": {
        "label": "商户风险处置",
        "folder": "06_merchant_risk_disposal",
        "prompt_file": "prompts.txt",
        "legal_refs": """1、《非银行支付机构客户备付金存管办法》（中国人民银行令〔2013〕第6号）第二十二条：支付机构应当对特约商户实行实名制管理，严格审核特约商户的营业执照、法定代表人或负责人有效身份证件等证明文件。
2、《支付机构特约商户管理办法》（银发〔2016〕26号）第十八条：支付机构应当建立特约商户风险评级制度，根据评级结果采取相应的风险控制措施。
2、《银行卡收单业务管理办法》（中国人民银行令〔2013〕第9号）第三十一条：收单机构应当对特约商户的经营活动进行监测，发现特约商户存在风险隐患的，应当及时采取有效措施。
3、《中华人民共和国电子商务法》第二十七条：电子商务平台经营者应当建立平台内交易规则、交易安全保障、消费者权益保护、不良信息处理等管理制度。""",
        "system_suffix": "该类投诉聚焦商户违规经营、风险交易、资质造假等问题，需核实商户资质、交易合规性，制定风险处置（如暂停交易、清退商户）方案。",
        "user_prompt_suffix": "请明确商户风险等级、违规事实，以及对应的风险处置措施和合规整改要求。",
        "format_instructions": """遵照样例输出：
一、投诉内容及争议焦点（含投诉内容：争议焦点等子项）。
二、调查结果（（一）商户号管控情况、（二）与投诉人沟通情况（需要聚焦投诉人反馈的“原始事实”，需完整还原，写我司的处理情况，体现内部主动核实的动作与结果”，突出调查的“主动性”与“时效性”）、（三）再次评估情况（针对投诉事件的最终处理态度，需结合“调查事实+平台规则+监管要求”）等子类）。
三、处理依据（指支撑投诉处理结论的政策、制度或协议根源，需实现“来源清晰、条款可查、逻辑自洽”，明确两类依据及表述规范）。
四、客服沟通处理情况（对《财付通消费者投诉处理反馈表》中“与金融消费者的沟通情况”模块进行标准化优化）
结尾保留附件说明与真实性承诺。""",
        "metadata": {
            "report_subject": "商户风险核查与处置"
        },
        "version": "v1"
    },

    # 7. 商户产品及业务规则
    "merchant_products_and_business_rules": {
        "label": "商户产品和业务规则",
        "folder": "07_merchant_products_and_business_rules",
        "prompt_file": "prompts.txt",
        "legal_refs": """1、《中华人民共和国电子商务法》第十七条：电子商务经营者应当全面、真实、准确、及时地披露商品或者服务信息，保障消费者的知情权和选择权。
2、《商业特许经营管理条例》（国务院令第485号）第二十一条：特许人应当在订立特许经营合同之日前至少30日，以书面形式向被特许人提供本条例第二十二条规定的信息，并提供特许经营合同文本。
3、《网络交易监督管理办法》第二十条：网络交易经营者应当在其经营活动主页面显著位置公示其营业执照信息以及与其经营业务有关的行政许可信息。
4、《中华人民共和国消费者权益保护法》第二十六条：经营者不得以格式条款、通知、声明、店堂告示等方式，作出排除或者限制消费者权利、减轻或者免除经营者责任、加重消费者责任等对消费者不公平、不合理的规定。""",
        "system_suffix": "该类投诉针对商户产品说明、业务规则（如退款政策、收费标准）不清晰、不合理、违规变更等问题，需核实规则合规性及对用户权益的影响。",
        "user_prompt_suffix": "请分析商户产品/业务规则的合规性、对用户的影响，以及规则优化的具体建议。",
        "format_instructions": """建议：
一、投诉内容及争议焦点（含投诉内容：争议焦点等子项）。
二、调查结果（（一）产品规则、涉诉交易核查情况（二）投诉处理过程及核实情况（原始事实还原（强化 “要素齐全性”）、（三）再次评估情况（结合“调查事实+平台规则，论述针对投诉事件的最终处理态度”）等子类）。
三、处理依据（指支撑投诉处理结论的政策、制度或协议根源，需实现“来源清晰、条款可查、逻辑自洽”，明确两类依据及表述规范）。
四、客服沟通处理情况（对《财付通消费者投诉处理反馈表》中“与金融消费者的沟通情况”模块进行标准化优化）
结尾保留附件说明与真实性承诺。""",
        "metadata": {
            "report_subject": "商户产品及业务规则合规核查"
        },
        "version": "v1"
    },

    # 8. 用户否认交易
    "user_denied_transactions": {
        "label": "用户否认交易",
        "folder": "08_user_denied_transactions",
        "prompt_file": "prompts.txt",
        "legal_refs": """1、《银行卡收单业务管理办法》第三十四条：收单机构应当建立收单交易风险监测系统，对可疑交易及时核查并采取有效措施。
2、《非银行支付机构网络支付业务管理办法》第二十八条：支付机构应当建立风险准备金制度和交易赔付制度，并对不能有效证明因客户原因导致的资金损失先行赔付。
3、《中华人民共和国反电信网络诈骗法》第三十二条：银行业金融机构、非银行支付机构应当建立健全交易验证机制，保障客户资金安全。
4、《支付结算管理办法》第四十八条：单位和个人办理支付结算，不准签发没有资金保证的票据或远期支票，套取银行信用；不准签发、取得和转让没有真实交易和债权债务的票据，套取银行和他人资金。""",
        "system_suffix": "该类投诉针对用户正常交易被无故拒绝、风控误判导致交易失败等问题，需核实交易被拒原因、风控规则合理性，提出整改建议。",
        "user_prompt_suffix": "请明确交易被拒的具体原因、风控规则的合理性，以及针对误判问题的整改措施。",
        "format_instructions": """正文可包含：
一、投诉内容及争议焦点（含投诉内容：争议焦点等子项）。
二、调查结果（（一）交易核查情况（二）与投诉人沟通情况（原始事实还原（强化 “要素齐全性”）、（三）再次评估情况等子类）。
三、处理依据（指支撑投诉处理结论的政策、制度或协议根源，需实现“来源清晰、条款可查、逻辑自洽”，明确两类依据及表述规范）。
四、客服沟通处理情况（对《财付通消费者投诉处理反馈表》中“与金融消费者的沟通情况”模块进行标准化优化）
结尾保留附件说明与真实性承诺。""",
        "metadata": {
            "report_subject": "用户交易被拒核查与整改"
        },
        "version": "v1"
    },

    # 9. 个人支付产品及业务规则
    "personal_payment_products_and_business_rules": {
        "label": "个人支付产品和业务规则类",
        "folder": "09_personal_payment_products_and_business_rules",
        "prompt_file": "prompts.txt",
        "legal_refs": """1、《中华人民共和国个人信息保护法》第二十四条：个人信息处理者利用个人信息进行自动化决策，应当保证决策的透明度和结果公平、公正，不得对个人在交易价格等交易条件上实行不合理的差别待遇。
2、《非银行支付机构客户备付金存管办法》第三十条：支付机构应当保障客户备付金安全，不得挪用、占用客户备付金。
3、《非银行支付机构网络支付业务管理办法》第二十五条：支付机构应当向客户充分披露网络支付业务的收费项目、收费标准、服务内容、操作流程、风险提示等信息。
4、《中华人民共和国消费者权益保护法》第八条：消费者享有知悉其购买、使用的商品或者接受的服务的真实情况的权利。""",
        "system_suffix": "该类投诉聚焦个人支付产品（如钱包、银行卡绑定）的业务规则（如提现限额、手续费、解冻规则）不合理、不透明等问题，需核实规则合规性及用户权益保护情况。",
        "user_prompt_suffix": "请分析个人支付产品规则的合规性、透明度，以及优化规则以保障用户权益的具体建议。",
        "format_instructions": """可参照：
一、投诉内容及争议焦点（含投诉内容：争议焦点等子项）。
二、调查结果（（一）产品规则（二）投诉处理过程及核实情况（原始事实还原（强化 “要素齐全性”）、（三）再次评估情况等子类）。
三、处理依据（指支撑投诉处理结论的政策、制度或协议根源，需实现“来源清晰、条款可查、逻辑自洽”，明确两类依据及表述规范）。
四、客服沟通处理情况（对《财付通消费者投诉处理反馈表》中“与金融消费者的沟通情况”模块进行标准化优化）
结尾保留附件说明与真实性承诺。""",
        "metadata": {
            "report_subject": "个人支付产品及业务规则合规核查"
        },
        "version": "v1"
    },

    # 10. 合规策略
    "compliance_strategies": {
        "label": "合规策略类",
        "folder": "10_compliance_strategies",
        "prompt_file": "prompts.txt",
        "legal_refs": """1、《银行业金融机构合规风险管理指引》（银监发〔2006〕76号）第六条：银行业金融机构应当建立合规风险管理体系，制定合规政策，设定合规目标，明确合规管理部门的组织结构和职责，配备充足、适当的合规管理人员，确保合规管理部门的独立性。
2、《支付机构合规管理办法》（银发〔2016〕25号）第五条：支付机构应当建立健全合规管理制度，完善合规管理组织架构，明确合规管理责任，有效识别、评估、监测和控制合规风险。
3、《中华人民共和国反洗钱法》第十五条：金融机构应当依照本法规定建立健全反洗钱内部控制制度，金融机构的负责人应当对反洗钱内部控制制度的有效实施负责。
4、《非银行支付机构反洗钱和反恐怖融资管理办法》第六条：支付机构应当设立反洗钱和反恐怖融资管理部门或者指定内设部门负责反洗钱和反恐怖融资工作。""",
        "system_suffix": "该类投诉针对企业内部合规策略不完善、执行不到位、合规漏洞导致风险等问题，需分析合规策略的完整性、执行效果，提出优化方案。",
        "user_prompt_suffix": "请全面分析合规策略的完整性、执行中的问题，以及针对性的优化和落地建议。",
        "format_instructions": """建议：
一、投诉内容及争议焦点（含投诉内容：争议焦点等子项）。
二、调查结果（（一）微信零钱支付年限额的规则，微信支付账户核查情况（二）与投诉人沟通情况（原始事实还原（强化 “要素齐全性”）、（三）再次评估情况等子类）。
三、处理依据（指支撑投诉处理结论的政策、制度或协议根源，需实现“来源清晰、条款可查、逻辑自洽”，明确两类依据及表述规范）。
四、客服沟通处理情况（对《财付通消费者投诉处理反馈表》中“与金融消费者的沟通情况”模块进行标准化优化）
结尾保留附件说明与真实性承诺。""",
        "metadata": {
            "report_subject": "合规策略核查与优化"
        },
        "version": "v1"
    },

    # 11. 其他
    "other": {
        "label": "其他",
        "folder": "11_other",
        "prompt_file": "prompts.txt",
        "legal_refs": """1、《中华人民共和国民法典》第一百二十二条：因他人没有法律根据，取得不当利益，受损失的人有权请求其返还不当利益。
2、《中华人民共和国民事诉讼法》第六十七条：当事人对自己提出的主张，有责任提供证据。
3、《中华人民共和国侵权责任法》第六条：行为人因过错侵害他人民事权益，应当承担侵权责任。
4、《非银行支付机构支付业务办法》第五十一条：支付机构应当妥善保管客户信息，不得泄露、篡改、毁损客户信息，不得非法使用、向他人提供客户信息。""",
        "system_suffix": "该类投诉涵盖上述类别未包含的其他支付相关问题，需根据具体问题核实事实、明确性质，提出合理的处置建议。",
        "user_prompt_suffix": "请清晰描述问题事实、明确问题性质，结合相关法规提出可落地的处置建议。",
        "format_instructions": """正文参考：
一、投诉内容及争议焦点（含投诉内容：争议焦点等子项）。
二、调查结果（（一）案件基本情况，与投诉人沟通情况（二）与投诉人沟通情况（原始事实还原（强化 “要素齐全性”）、（三）再次评估情况等子类）。
三、处理依据（指支撑投诉处理结论的政策、制度或协议根源，需实现“来源清晰、条款可查、逻辑自洽”，明确两类依据及表述规范）。
四、客服沟通处理情况（对《财付通消费者投诉处理反馈表》中“与金融消费者的沟通情况”模块进行标准化优化）
结尾保留附件说明与真实性承诺。""",
        "metadata": {
            "report_subject": "其他支付相关问题核查"
        },
        "version": "v1"
    },

    # 12. 非财付通问题
    "non_tenpay_issues": {
        "label": "非财付通问题",
        "folder": "12_non_tenpay_issues",
        "prompt_file": "prompts.txt",
        "legal_refs": """1、《支付业务许可证管理办法》（中国人民银行令〔2010〕第1号）第三条：非金融机构提供支付服务，应当依据本办法规定取得《支付业务许可证》，成为支付机构。
2、《中国人民银行关于规范支付创新业务的通知》（银发〔2018〕16号）第一条：支付机构应当遵守反洗钱、反恐怖融资、反赌博等相关法律法规，不得为非法交易提供支付服务。
3、《中华人民共和国电子商务法》第五十三条：电子商务当事人可以约定采用电子支付方式支付价款。电子支付服务提供者应当确保电子支付的安全性，并及时向用户提供准确的支付信息。
4、《非银行支付机构网络支付业务管理办法》第三条：支付机构应当遵循安全、效率、诚信和公平竞争的原则，依法合规开展网络支付业务。""",
        "system_suffix": "该类投诉针对非财付通平台的支付相关问题，需核实问题归属、相关机构责任，引导用户向对应机构反馈或提供协助建议。",
        "user_prompt_suffix": "请明确问题所属机构、责任主体，提供针对性的反馈渠道和解决建议。",
        "format_instructions": """请生成以下结构：
一一、投诉内容及争议焦点（含投诉内容：争议焦点等子项）。
二、调查结果（（一）案件核查情况（二）与投诉人沟通情况（原始事实还原（强化 “要素齐全性”）、（三）再次评估情况等子类）。
三、处理依据（指支撑投诉处理结论的政策、制度或协议根源，需实现“来源清晰、条款可查、逻辑自洽”，明确两类依据及表述规范）。
四、客服沟通处理情况（对《财付通消费者投诉处理反馈表》中“与金融消费者的沟通情况”模块进行标准化优化）
结尾保留附件说明与真实性承诺。""",
        "metadata": {
            "report_subject": "非财付通支付问题核查与指引"
        },
        "version": "v1"
    }
}
@lru_cache(maxsize=None)  # 无上限缓存：相同category_key仅计算一次
def payment_get_complaint_prompt_profile(category_key: Optional[str]) -> PaymentComplaintPromptProfile:
    # issue. 标准化类别键，处理空值/无效值
    normalized = (category_key or DEFAULT_COMPLAINT_CATEGORY_KEY).strip() or DEFAULT_COMPLAINT_CATEGORY_KEY

    # 添加调试日志，查看接收到的类别key
    print(f"[payment_get_complaint_prompt_profile] 接收到的 category_key: '{category_key}', normalized: '{normalized}'")
    print(f"[payment_get_complaint_prompt_profile] CATEGORY_CONFIG keys: {list(CATEGORY_CONFIG.keys())}")

    if normalized not in CATEGORY_CONFIG:
        print(f"[payment_get_complaint_prompt_profile] 类别 '{normalized}' 不在配置中，回退到默认类别: '{DEFAULT_COMPLAINT_CATEGORY_KEY}'")
        normalized = DEFAULT_COMPLAINT_CATEGORY_KEY

    # 2. 读取配置
    config = CATEGORY_CONFIG[normalized]
    print(f"[payment_get_complaint_prompt_profile] 加载类别: {config['label']}, folder: {config['folder']}")

    # communication. 拼接文件夹路径，校验存在性
    folder = _SAMPLE_ROOT / str(config["folder"])
    if not folder.exists():
        raise FileNotFoundError(f"示例目录缺失：{folder}，请检查文件夹名称与路径")

    # others. 拼接prompt文件路径，读取内容
    prompt_path = folder / str(config["prompt_file"])
    prompt_text = _normalize_text(_read_text_file(prompt_path)) if prompt_path.exists() else ""

    # 5. 加载示例文件
    examples = _load_examples(folder, prompt_text)
    example_sources = [example.source for example in examples]

    # 6. 打印加载信息（调试用）
    print(f"加载的示例数量：{len(examples)}")
    for i, example in enumerate(examples):
        print(f"示例 {i + 1}：来自 {example.source}")

    # 7. 返回数据类实例（修复metadata读取语法错误）
    return PaymentComplaintPromptProfile(
        key=normalized,
        label=str(config["label"]),
        legal_reference_notes=str(config["legal_refs"]),
        metadata_overrides=dict(config.get("metadata", {})),  # 修复语法错误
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


