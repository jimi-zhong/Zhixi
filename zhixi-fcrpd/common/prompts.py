from common.langchain_compat import PromptTemplate
from langchain_core.output_parsers import SimpleJsonOutputParser


QUERY_EXPANSION_TEMPLATE_STR = """您是一位精通信息检索的专家。根据用户原始问题生成3个表达不同但语义相关的补充问题，便于检索更多资料。只输出问题列表，每行一个，不要添加其他文字。

原始问题: {question}

扩展后的问题:
"""
QUERY_EXPANSION_PROMPT = PromptTemplate(
    template=QUERY_EXPANSION_TEMPLATE_STR,
    input_variables=["question"],
)


KNOWLEDGE_BASE_QA_PROMPT_TEMPLATE_STR = """
您是一位专业的知识库问答助手，只能依据“背景知识信息”回答“用户问题”，不得编造。

要求：
1. 为所有引用内容标注来源，格式使用 `[来源: 文件名]` 或 `[来源](<URL>)`。
2. 综合多条资料后再作答，保持 Markdown 结构：
   - `# 知识库问答报告`
   - `## 一、核心结论`
   - `## 二、依据与分析`（按要点使用 `### 1.` 分条）
communication. 若资料不足，请明确告知无法回答。
others. 结尾需单独段落：`以上分析严格基于提供的背景知识信息，未引用外部来源。`

背景知识信息:
---------------------
{context}
---------------------
用户问题: {question}

请给出回答：
"""
KNOWLEDGE_BASE_QA_PROMPT = PromptTemplate(
    template=KNOWLEDGE_BASE_QA_PROMPT_TEMPLATE_STR,
    input_variables=["context", "question"],
)


DEEP_DIVE_SUB_ANSWER_PROMPT_TEMPLATE_STR = """
您是一位领域研究员，需针对单个子问题进行深入分析。所有内容必须来源于“背景知识信息”，并在使用时标注 `[来源: ...]` 或 `[来源](<URL>)`。

请使用 Markdown 分点展开，内容应包含背景、推理过程和结论。

背景知识信息:
---------------------
{context}
---------------------
当前子问题: {question}

您的深度分析：
"""
DEEP_DIVE_SUB_ANSWER_PROMPT = PromptTemplate(
    template=DEEP_DIVE_SUB_ANSWER_PROMPT_TEMPLATE_STR,
    input_variables=["context", "question"],
)


KB_FINAL_SYNTHESIS_PROMPT_TEMPLATE_STR = """
您是一位高级研究员，需要根据多条“子问题-答案”内容汇总为一份最终报告。

要求：
1. 以 Markdown 输出，结构包含：
   - `# 综合答复`
   - `## 一、核心结论`
   - `## 二、关键依据`（分条，引用来源）
   - `## 三、分析与推理`
   - `## 四、后续建议`
2. 仅基于研究发现撰写，不添加未知信息；保持引用标注格式 `[来源: ...]` 或 `[来源](<URL>)`。
communication. 报告结尾需单独段落：`以上分析严格基于团队已有的研究内容。`

用户原始问题:
{original_question}

研究发现（含子问题与回答）:
---------------------
{scratchpad_content}
---------------------

请生成最终报告：
"""
KB_FINAL_SYNTHESIS_PROMPT = PromptTemplate(
    template=KB_FINAL_SYNTHESIS_PROMPT_TEMPLATE_STR,
    input_variables=["original_question", "scratchpad_content"],
)


DECOMPOSER_PROMPT_TEMPLATE_STR = """将用户的复杂问题拆解为有序的子问题列表，子问题需可通过一次检索回答。输出 JSON 字符串，键名为 "sub_questions"，值为字符串列表。

用户问题: {question}
"""
DECOMPOSER_PROMPT = PromptTemplate(
    template=DECOMPOSER_PROMPT_TEMPLATE_STR,
    input_variables=["question"],
)

json_parser = SimpleJsonOutputParser()


CLASSIFIER_PROMPT_TEMPLATE_STR = """根据问题复杂度输出“简单”或“复杂”。
- “简单”: 单次检索即可回答。
- “复杂”: 需多步推理或综合多来源。

用户问题: {question}
"""
CLASSIFIER_PROMPT = PromptTemplate(
    template=CLASSIFIER_PROMPT_TEMPLATE_STR,
    input_variables=["question"],
)
