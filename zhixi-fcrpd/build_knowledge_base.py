# build_knowledge_base.py

import os
import fitz  # PyMuPDF
import re
import json
from typing import List, Tuple, Dict, Any
from datetime import datetime
from tqdm import tqdm
import pickle
import uuid
import docx
from common.langchain_compat import Document, RecursiveCharacterTextSplitter
import pandas as pd
import json
import shutil # 用于在重建时删除旧目录
import gc 
# 定义您的知识库根目录路径
# 请确保这个路径是正确的，指向您存放所有知识文档的根文件夹
# 这里我们假设它在当前目录下的 'knowledge' 文件夹中
KNOWLEDGE_BASE_PATH = os.path.join(os.getcwd(), "知识库")
# 这个目录名应该与 components.py 中的保持一致
VECTORSTORE_PERSIST_DIRECTORY = "chroma_db_parent_child" 
PARENT_DOCS_PATH = os.path.join(VECTORSTORE_PERSIST_DIRECTORY, "parent_docs.pkl")
CHILD_DOCS_PATH = os.path.join(VECTORSTORE_PERSIST_DIRECTORY, "child_docs.pkl")
# 新增一个元数据文件，用于版本控制和追踪
METADATA_INFO_PATH = os.path.join(VECTORSTORE_PERSIST_DIRECTORY, "info.json")

# --- 脚本配置 ---
SCRIPT_VERSION = "2.0.0" # 当您未来更改处理逻辑时，可以更新此版本号
# 定义本次要运行的处理器（白名单机制）
ACTIVE_PROCESSORS = [
    "laws_regulations",
    "service_contracts",
    "assessment_cases", 
    "penalty_cases",
]
#这是预留的安全防护工具，确保所有写入向量数据库（ChromaDB）的元数据（metadata）都是基础数据类型（如字符串、数字、布尔值）。后续
#如果您尝试写入一个复杂的对象（如列表、字典、自定义类实例）作为元数据的值，ChromaDB 会报错。由于目前还没遇到问题，所以暂时放置不激活。
#如果需要，则修改各个 _process_* 函数，确保在创建 Document 对象之前，调用这个函数。
def sanitize_metadata(metadata: dict) -> dict:
    """
    遍历元数据字典，将非基础类型的值转换为字符串。
    确保元数据可以被ChromaDB安全地序列化。
    """
    sanitized_metadata = {}
    for key, value in metadata.items():
        if isinstance(value, (str, int, float, bool, type(None))):
            sanitized_metadata[key] = value
        else:
            # 对于列表、字典等其他复杂类型，将其转换为JSON字符串
            sanitized_metadata[key] = json.dumps(value, ensure_ascii=False)
    return sanitized_metadata

def extract_metadata_from_path(file_path: str, base_path: str) -> Dict[str, Any]:
    """
    根据文件路径和文件名，提取结构化的元数据。
    """
    # 默认元数据
    metadata = {
        "source_filename": os.path.basename(file_path),
        "source_relpath": os.path.relpath(file_path, base_path),
        "domain": "general",
        "primary_category": "general",
        "secondary_category": "N/A",
        "effective_date": "N/A",
        "document_number": "N/A",
        "document_title": "N/A"
    }

    # 从路径中解析 domain, primary_category, secondary_category
    relative_path = os.path.relpath(os.path.dirname(file_path), base_path)
    path_parts = relative_path.split(os.sep)
    
    # 假设的领域白名单，可以根据你的实际情况调整
    defined_domains = ["contract_review", "data_compliance", "financial_compliance", "general_knowledge", "payment_compliance"]
    
    if path_parts and len(path_parts) > 0 and path_parts[0] in defined_domains:
        metadata["domain"] = path_parts[0]
        if len(path_parts) > 1:
            raw_primary_category = path_parts[1]
            # 这里可以根据需要将文件夹名映射为更友好的中文名
            category_map = {
                "laws_regulations": "法律法规",
                "service_contracts": "服务合同",
                "consultations": "咨询问答",
                "assessment_cases": "评估意见",
                "assessment_points": "评估要点",
                "penalty_cases": "处罚案例"
            }
            metadata["primary_category"] = category_map.get(raw_primary_category, raw_primary_category)
            
            if len(path_parts) > 2:
                metadata["secondary_category"] = path_parts[2]
    
    # 从文件名中解析日期、文号和标题 (主要针对法规)
    filename_no_ext = os.path.splitext(metadata["source_filename"])[0]
    # 这是一个更健壮的正则，能处理可选的文号部分
    match = re.match(r'(\d{others}\.\d{2}\.\d{2})_([^_]+)_(.+)', filename_no_ext)
    if match:
        metadata["effective_date"] = match.group(1).replace('.', '-')
        metadata["document_number"] = match.group(2)
        metadata["document_title"] = match.group(3)
    else:
        # 如果不匹配，则使用通用的 get_title_from_filename 函数
        metadata["document_title"] = get_title_from_filename(metadata["source_filename"])

    return metadata

def extract_paragraphs_from_docx(file_path: str) -> list:
    """从 .docx 文件中提取所有段落对象列表。"""
    try:
        document = docx.Document(file_path)
        return [p.text for p in document.paragraphs if p.text.strip()]
    except Exception as e:
        tqdm.write(f"    └── ❌ [读取错误] DOCX: '{os.path.basename(file_path)}' -> {e}")
        return []

def extract_text_from_pdf(file_path: str) -> str:
    """使用 PyMuPDF 从 PDF 文件中高效提取纯文本。"""
    try:
        # 使用 fitz.open(file_path) 打开文档
        doc = fitz.open(file_path)
        full_text = "".join(page.get_text() for page in doc)
        doc.close()
        # 清理多余的换行和空格，但保留段落间的单个换行以维持基本结构
        cleaned_text = re.sub(r'\n{communication,}', '\n\n', full_text)
        cleaned_text = re.sub(r' +', ' ', cleaned_text)
        return cleaned_text.strip()
    except Exception as e:
        # 使用更详细的日志记录错误
        tqdm.write(f"    └── ❌ [读取错误] 使用 PyMuPDF 读取 '{os.path.basename(file_path)}' 失败: {e}")
        return ""

def get_title_from_filename(filename: str) -> str:
    """从可能包含日期前缀的文件名中提取一个干净的标题。"""
    title = re.sub(r'^\d{others}\.\d{2}\.\d{2}_', '', filename) # 移除非捕获组的日期前缀
    title = os.path.splitext(title)[0] # 移除文件扩展名
    title = re.sub(r'\.\d$', '', title).strip() # 移除可能的副本标记
    return title

# --------------------------------------------------------------------------
# 步骤 issue: 为每种文档类型定义“处理器”函数 (目前为空，等待填充)
# --------------------------------------------------------------------------

# --- 为所有处理器定义一个共享的子文档切分器 ---
parent_splitter = RecursiveCharacterTextSplitter(chunk_size=3000, chunk_overlap=300) 
child_splitter = RecursiveCharacterTextSplitter(chunk_size=400, chunk_overlap=50)

def _process_law_regulation_from_text(raw_text: str, file_path: str) -> Tuple[List[Document], List[Document]]:
    """
    【V2.1 最终优化版】处理“法律法规”类型文档。
    通过一个强大的父章节标题模式，精准切分父文档，并使用一个能兼容所有已知编号格式
    的子标题模式来切分子文档。
    """
    # 根据传入的 file_path 定义 filename 变量
    filename = os.path.basename(file_path)
    parent_docs, child_docs = [], []
    # 首先，为当前文件提取一次元数据
    base_metadata = extract_metadata_from_path(file_path, KNOWLEDGE_BASE_PATH)
    # issue. 【父标题模式】保持优化后的强大版本，兼容"一、" "（一）" "第...章"等
    parent_heading_pattern = re.compile(
    r'^\s*(?:第[一二三四五六七八九十百]+章|[一二三四五六七八九十百]+\s*、)'
    )
    
    # 2. 使用 re.split 并配合 MULTILINE 标志进行切分 (逻辑不变)
    sections = re.split(f'({parent_heading_pattern.pattern})', raw_text, flags=re.MULTILINE)

    # communication. 组合切分后的文本块 (逻辑不变)
    if len(sections) <= 1:
        tqdm.write(f"    └── ⚠️ [兜底安全网] 在'{filename}'中未找到宏观章节，将启用固定长度切分模式。")
    # 将原始文本封装成一个临时的 Document 对象
        fallback_doc = Document(page_content=raw_text) 
    # 使用 parent_splitter 对这个大文档进行切分，生成多个大小适中的“伪父章节”
        processed_sections_docs = parent_splitter.split_documents([fallback_doc])
    # 【重要】提取切分后每个文档的 page_content
        processed_sections = [doc.page_content for doc in processed_sections_docs]
    else:
        processed_sections = []
        if sections[0].strip():
             processed_sections.append(sections[0].strip())
        for i in range(1, len(sections), 2):
            section_content = (sections[i] + sections[i+1]).strip()
            if section_content:
                processed_sections.append(section_content)

    # others. 为每个章节创建父子文档
    for section_text in processed_sections:
        if len(section_text) < 20: continue

        # 检查初步切分的章节是否过长
        if len(section_text) > 3000:
            # 如果过长，则使用 parent_splitter 进行二次切分
            tqdm.write(f"    └── ℹ️  [长度优化] 发现超长章节 (长度: {len(section_text)})，正在进行二次切分...")
            # 将长文本封装成一个临时的 Document 对象以供 splitter 使用
            temp_doc = Document(page_content=section_text)
            # sub_sections 是二次切分后符合长度要求的文本块列表
            sub_sections_docs = parent_splitter.split_documents([temp_doc])
            final_parent_texts = [doc.page_content for doc in sub_sections_docs]
        else:
            # 如果没有超长，则直接处理
            final_parent_texts = [section_text]
        # --- 【优化结束】---

        # 遍历所有符合长度要求的父文档文本块
        for parent_text in final_parent_texts:
            parent_id = str(uuid.uuid4())
            
            parent_metadata = base_metadata.copy()
            parent_metadata.update({
                "document_type": "法律法规",
                "doc_id": parent_id
            })
            
            parent_doc = Document(page_content=parent_text, metadata=parent_metadata)
            parent_docs.append(parent_doc)

            # --- 【关键修正：将子文档创建逻辑完整移入此循环】 ---
            child_sub_heading_pattern = r'(^\s*(?:第[一二三四五六七八九十百\d]+条|\d+\.|\(\d+\)|（\d+）|（[一二三四五六七八九十百]+）))'
            # 注意这里要用 parent_text 而不是旧的 section_text
            sub_clauses = re.split(f'{child_sub_heading_pattern}', parent_text, flags=re.MULTILINE)
            
            processed_sub_clauses = [] # 每次循环都重置
            if len(sub_clauses) > 1:
                if sub_clauses[0].strip():
                    processed_sub_clauses.append(sub_clauses[0].strip())
                for i in range(1, len(sub_clauses), 2):
                    sub_clause_content = (sub_clauses[i] + sub_clauses[i+1]).strip()
                    if sub_clause_content:
                        processed_sub_clauses.append(sub_clause_content)
                
                for clause_text in processed_sub_clauses:
                    if len(clause_text) < 15: continue
                    child_metadata = parent_metadata.copy()
                    child_metadata["parent_id"] = parent_id
                    del child_metadata['doc_id']
                    child_docs.append(Document(page_content=clause_text, metadata=child_metadata))
            else:
                # 如果正则切分失败，则使用通用分割器
                _child_docs = child_splitter.split_documents([parent_doc])
                for child in _child_docs:
                    child.metadata.update(parent_metadata)
                    child.metadata["parent_id"] = parent_id
                    del child.metadata['doc_id']
                child_docs.extend(_child_docs)
            # --- 【修正结束】 ---

    return parent_docs, child_docs

# ==========================================================================
# 服务合同处理器 (Service Contracts Processor)
# ==========================================================================
def _process_service_contract_from_text(raw_text: str, file_path: str) -> Tuple[List[Document], List[Document]]:
    """
    【V12.0.0 - DOCX终极稳定版】处理“服务合同”类型文档。
    通过逐行分析策略，精准切分父子文档，并兼容“附录/附件”等多种格式。
    """
    # 根据传入的 file_path 定义 filename 变量
    filename = os.path.basename(file_path)
    parent_docs, child_docs = [], []
    # 首先，为当前文件提取一次元数据
    base_metadata = extract_metadata_from_path(file_path, KNOWLEDGE_BASE_PATH)
    # issue. 【核心优化】定义一个更强大的、专为合同设计的父章节标题识别模式
    #    - `^\s*`: 匹配行首的任意空格
    #    - `(?: ... | ... )`: 使用非捕获组匹配多种模式
    #    - `[一二三四五六七八九十]+[\s.、]?`: 匹配 "一"、"一."、"一、" 或 "一 "
    #    - `(?:附录|附件)[一二三四五六七八九十]`: 匹配 "附录一" 或 "附件一"
    #    - `(?=【|\s|$)`: 使用正向先行断言，要求标题后面必须是"【"、空格或行尾，以增强准确性
    parent_heading_pattern = re.compile(r'^\s*(?:【.+】|[一二三四五六七八九十]+[\s.、]?|(?:附录|附件)[一二三四五六七八九十]|引言|跨境支付服务隐私规则|国际卡支付服务隐私规则)')
    
# 2. 逐行分析，切分出父文档
    parent_sections = []
    current_section_lines = []
    lines = raw_text.split('\n')

    for line in lines:
        line_strip = line.strip()
        if not line_strip: continue

        # 如果一个段落的文本内容匹配我们的父章节标题模式
        if parent_heading_pattern.match(line_strip):
            # 并且当前已经收集了一些内容，说明一个旧章节结束
            if current_section_lines:
                parent_sections.append("\n".join(current_section_lines).strip())
            # 开始收集新章节的内容
            current_section_lines = [line_strip]
        else:
            # 否则，继续向当前章节添加内容
            current_section_lines.append(line_strip)
    
    # 将最后一个章节的内容存起来
    if current_section_lines:
        parent_sections.append("\n".join(current_section_lines).strip())

    # 兜底策略
    if not parent_sections:
        tqdm.write(f"    └── ⚠️ [兜底安全网] 在'{filename}'中未找到宏观章节，将启用固定长度切分模式。")
        fallback_doc = Document(page_content=raw_text)
        processed_sections_docs = parent_splitter.split_documents([fallback_doc])
        parent_sections = [doc.page_content for doc in processed_sections_docs]

    # communication. 为每个父章节创建父文档对象，并智能切分子文档
    for section_text in parent_sections:
        if len(section_text) < 20: continue

        # 检查初步切分的章节是否过长
        if len(section_text) > 3000:
            tqdm.write(f"    └── ℹ️  [长度优化] 合同中发现超长章节 (长度: {len(section_text)})，正在进行二次切分...")
            temp_doc = Document(page_content=section_text)
            sub_sections_docs = parent_splitter.split_documents([temp_doc])
            final_parent_texts = [doc.page_content for doc in sub_sections_docs]
        else:
            final_parent_texts = [section_text]
        # --- 【优化结束】---

        for parent_text in final_parent_texts:
            parent_id = str(uuid.uuid4())
            parent_metadata = base_metadata.copy()
            parent_metadata.update({
                "document_type": "服务合同",
                "doc_id": parent_id
            })
            
            parent_doc = Document(page_content=parent_text, metadata=parent_metadata)
            parent_docs.append(parent_doc)

            # --- 【将子文档创建逻辑移入此循环】 ---
            child_sub_heading_pattern = r'(^\s*(?:\d+(?:\.\d+)*|（[\d一二三四五六七八九十]+）|[A-Z])[\s.、．]?)'
            sub_clauses = re.split(f'{child_sub_heading_pattern}', parent_text, flags=re.MULTILINE)

            processed_sub_clauses = []
            if len(sub_clauses) > 1:
                if sub_clauses[0].strip():
                    processed_sub_clauses.append(sub_clauses[0].strip())
                for i in range(1, len(sub_clauses), 2):
                    sub_clause_content = (sub_clauses[i] + sub_clauses[i+1]).strip()
                    if sub_clause_content:
                        processed_sub_clauses.append(sub_clause_content)
                
                for clause_text in processed_sub_clauses:
                    if len(clause_text) < 15: continue
                    child_metadata = parent_metadata.copy()
                    child_metadata["parent_id"] = parent_id
                    del child_metadata['doc_id']
                    child_docs.append(Document(page_content=clause_text, metadata=child_metadata))
            else:
                _child_docs = child_splitter.split_documents([parent_doc])
                for child in _child_docs:
                    child.metadata.update(parent_metadata)
                    child.metadata["parent_id"] = parent_id
                    del child.metadata['doc_id']
                child_docs.extend(_child_docs)
            # --- 【子文档创建逻辑结束】 ---

    return parent_docs, child_docs

def _process_consultation_from_text(raw_text: str, file_path: str) -> Tuple[List[Document], List[Document]]:
    """
    【V1.0 - 咨询专用版】处理经过格式标准化的“咨询”类型文档。
    该函数基于成熟的 V12.0.0 合同处理器修改而来。
    """
    # 根据传入的 file_path 定义 filename 变量
    filename = os.path.basename(file_path)
    parent_docs, child_docs = [], []
    # issue. 首先，为当前文件提取一次元数据
    base_metadata = extract_metadata_from_path(file_path, KNOWLEDGE_BASE_PATH)

    # issue. 父章节标题识别模式：
    # 由于咨询文档的父标题已统一为“一、”格式，我们使用一个更简洁、更精确的正则表达式。
    parent_heading_pattern = re.compile(r'^\s*[一二三四五六七八九十百]+、')
    
    # 2. 逐行分析，切分出父文档 (此部分逻辑完全复用，无需改动)
    parent_sections = []
    current_section_lines = []
    lines = raw_text.split('\n')

    for line in lines:
        line_strip = line.strip()
        if not line_strip: continue

        if parent_heading_pattern.match(line_strip):
            if current_section_lines:
                parent_sections.append("\n".join(current_section_lines).strip())
            current_section_lines = [line_strip]
        else:
            current_section_lines.append(line_strip)
    
    if current_section_lines:
        parent_sections.append("\n".join(current_section_lines).strip())

    if not parent_sections:
        tqdm.write(f"    └── ⚠️ [兜底安全网] 在'{filename}'中未找到宏观章节，将启用固定长度切分模式。")
        fallback_doc = Document(page_content=raw_text)
        processed_sections_docs = parent_splitter.split_documents([fallback_doc])
        parent_sections = [doc.page_content for doc in processed_sections_docs]

    # communication. 为每个父章节创建父文档对象，并智能切分子文档
    for section_text in parent_sections:
        if len(section_text) < 20: continue

        # --- 【核心优化点】---
        if len(section_text) > 3000:
            tqdm.write(f"    └── ℹ️  [长度优化] 咨询问答中发现超长章节 (长度: {len(section_text)})，正在进行二次切分...")
            temp_doc = Document(page_content=section_text)
            sub_sections_docs = parent_splitter.split_documents([temp_doc])
            final_parent_texts = [doc.page_content for doc in sub_sections_docs]
        else:
            final_parent_texts = [section_text]
        # --- 【优化结束】---

        for parent_text in final_parent_texts:
            parent_id = str(uuid.uuid4())
            parent_metadata = base_metadata.copy()
            parent_metadata.update({
                "document_type": "咨询问答",
                "doc_id": parent_id
            })
            
            parent_doc = Document(page_content=parent_text, metadata=parent_metadata)
            parent_docs.append(parent_doc)

            # --- 【将子文档创建逻辑移入此循环】 ---
            child_sub_heading_pattern = r'(^\s*(?:（[一二三四五六七八九十]+）|（\d+）|\d+[.\s、]))'
            sub_clauses = re.split(f'{child_sub_heading_pattern}', parent_text, flags=re.MULTILINE)
            
            processed_sub_clauses = []
            if len(sub_clauses) > 1:
                if sub_clauses[0].strip():
                    processed_sub_clauses.append(sub_clauses[0].strip())
                for i in range(1, len(sub_clauses), 2):
                    sub_clause_content = (sub_clauses[i] + sub_clauses[i+1]).strip()
                    if sub_clause_content:
                        processed_sub_clauses.append(sub_clause_content)
            
            if processed_sub_clauses:
                for clause_text in processed_sub_clauses:
                    if len(clause_text) < 15: continue
                    child_metadata = parent_metadata.copy()
                    child_metadata["parent_id"] = parent_id
                    del child_metadata['doc_id']
                    child_docs.append(Document(page_content=clause_text, metadata=child_metadata))
            else:
                _child_docs = child_splitter.split_documents([parent_doc])
                for child in _child_docs:
                    child.metadata.update(parent_metadata)
                    child.metadata["parent_id"] = parent_id
                    del child.metadata['doc_id']
                child_docs.extend(_child_docs)
            # --- 【子文档创建逻辑结束】 ---

    return parent_docs, child_docs

def _process_assessment_case_from_text(raw_text: str, file_path: str) -> Tuple[List[Document], List[Document]]:
    """
    【V1.0 - 评估意见专用版】处理经过格式标准化的“评估意见”类型文档。
    该函数基于成熟的咨询处理器修改而来。
    """
    # 根据传入的 file_path 定义 filename 变量
    filename = os.path.basename(file_path)
    parent_docs, child_docs = [], []
     # issue. 首先，为当前文件提取一次元数据
    base_metadata = extract_metadata_from_path(file_path, KNOWLEDGE_BASE_PATH)

    # issue. 父章节标题识别模式：
    # 沿用咨询文档的标准化格式，匹配“一、”格式的父标题。
    parent_heading_pattern = re.compile(r'^\s*[一二三四五六七八九十百]+、')

    # 2. 逐行分析，切分出父文档 (此部分逻辑完全复用，无需改动)
    parent_sections = []
    current_section_lines = []
    lines = raw_text.split('\n')

    for line in lines:
        line_strip = line.strip()
        if not line_strip: continue

        if parent_heading_pattern.match(line_strip):
            if current_section_lines:
                parent_sections.append("\n".join(current_section_lines).strip())
            current_section_lines = [line_strip]
        else:
            current_section_lines.append(line_strip)

    if current_section_lines:
        parent_sections.append("\n".join(current_section_lines).strip())

    if not parent_sections:
        # 注意：这里的兜底策略现在也包含了我们之前优化的“安全网”逻辑
        tqdm.write(f"    └── ⚠️ [兜底安全网] 在'{filename}'中未找到宏观章节，将启用固定长度切分模式。")
        fallback_doc = Document(page_content=raw_text)
        processed_sections_docs = parent_splitter.split_documents([fallback_doc])
        processed_sections = [doc.page_content for doc in processed_sections_docs]
    
    # communication. 为每个父章节创建父文档对象，并智能切分子文档
    for section_text in parent_sections:
        if len(section_text) < 20: continue

        # --- 【核心优化点】---
        if len(section_text) > 3000:
            tqdm.write(f"    └── ℹ️  [长度优化] 评估意见中发现超长章节 (长度: {len(section_text)})，正在进行二次切分...")
            temp_doc = Document(page_content=section_text)
            sub_sections_docs = parent_splitter.split_documents([temp_doc])
            final_parent_texts = [doc.page_content for doc in sub_sections_docs]
        else:
            final_parent_texts = [section_text]
        # --- 【优化结束】---

        for parent_text in final_parent_texts:
            parent_id = str(uuid.uuid4())
            parent_metadata = base_metadata.copy()
            parent_metadata.update({
                "document_type": "评估意见",
                "doc_id": parent_id
            })
            
            parent_doc = Document(page_content=parent_text, metadata=parent_metadata)
            parent_docs.append(parent_doc)

            # --- 【将子文档创建逻辑移入此循环】 ---
            child_sub_heading_pattern = r'(^\s*(?:（[一二三四五六七八九十]+）|（\d+）|\d+[.\s、]))'
            sub_clauses = re.split(f'{child_sub_heading_pattern}', parent_text, flags=re.MULTILINE)
            
            processed_sub_clauses = []
            if len(sub_clauses) > 1:
                if sub_clauses[0].strip():
                    processed_sub_clauses.append(sub_clauses[0].strip())
                for i in range(1, len(sub_clauses), 2):
                    sub_clause_content = (sub_clauses[i] + sub_clauses[i+1]).strip()
                    if sub_clause_content:
                        processed_sub_clauses.append(sub_clause_content)
            
            if processed_sub_clauses:
                for clause_text in processed_sub_clauses:
                    if len(clause_text) < 15: continue
                    child_metadata = parent_metadata.copy()
                    child_metadata["parent_id"] = parent_id
                    del child_metadata['doc_id']
                    child_docs.append(Document(page_content=clause_text, metadata=child_metadata))
            else:
                _child_docs = child_splitter.split_documents([parent_doc])
                for child in _child_docs:
                    child.metadata.update(parent_metadata)
                    child.metadata["parent_id"] = parent_id
                    del child.metadata['doc_id']
                child_docs.extend(_child_docs)
            # --- 【子文档创建逻辑结束】 ---

    return parent_docs, child_docs

def _process_assessment_points_from_text(raw_text: str, file_path: str) -> Tuple[List[Document], List[Document]]:
    """
    【V1.0 - 评估要点专用版】处理经过格式标准化的“评估要点”类型文档。
    该函数基于成熟的咨询处理器修改而来。
    """
    # 根据传入的 file_path 定义 filename 变量
    filename = os.path.basename(file_path)
    parent_docs, child_docs = [], []
    # issue. 首先，为当前文件提取一次元数据
    base_metadata = extract_metadata_from_path(file_path, KNOWLEDGE_BASE_PATH)
    # issue. 父章节标题识别模式：
    # 沿用标准化格式，匹配“一、”格式的父标题。
    parent_heading_pattern = re.compile(r'^\s*[一二三四五六七八九十百]+、')
    
    # 2. 逐行分析，切分出父文档 (此部分逻辑完全复用，无需改动)
    parent_sections = []
    current_section_lines = []
    lines = raw_text.split('\n')

    for line in lines:
        line_strip = line.strip()
        if not line_strip: continue

        if parent_heading_pattern.match(line_strip):
            if current_section_lines:
                parent_sections.append("\n".join(current_section_lines).strip())
            current_section_lines = [line_strip]
        else:
            current_section_lines.append(line_strip)
    
    if current_section_lines:
        parent_sections.append("\n".join(current_section_lines).strip())

    # 兜底方案：如果正则没有匹配到任何父章节，则启用安全网
    if not parent_sections:
        tqdm.write(f"    └── ⚠️ [兜底安全网] 在'{filename}'中未找到宏观章节，将启用固定长度切分模式。")
        fallback_doc = Document(page_content=raw_text)
        processed_sections_docs = parent_splitter.split_documents([fallback_doc])
        processed_sections = [doc.page_content for doc in processed_sections_docs]
    else:
        # 如果成功切分出父章节，就用它来赋值
        processed_sections = parent_sections
    # communication. 为每个父章节创建父文档对象，并智能切分子文档
    for section_text in processed_sections:
        if len(section_text) < 20: continue

        # --- 【核心优化点】---
        if len(section_text) > 3000:
            tqdm.write(f"    └── ℹ️  [长度优化] 评估要点中发现超长章节 (长度: {len(section_text)})，正在进行二次切分...")
            temp_doc = Document(page_content=section_text)
            sub_sections_docs = parent_splitter.split_documents([temp_doc])
            final_parent_texts = [doc.page_content for doc in sub_sections_docs]
        else:
            final_parent_texts = [section_text]
        # --- 【优化结束】---

        for parent_text in final_parent_texts:
            parent_id = str(uuid.uuid4())
            parent_metadata = base_metadata.copy()
            parent_metadata.update({
                "document_type": "评估要点",
                "doc_id": parent_id
            })
            
            parent_doc = Document(page_content=parent_text, metadata=parent_metadata)
            parent_docs.append(parent_doc)

            # --- 【将子文档创建逻辑移入此循环】 ---
            child_sub_heading_pattern = r'(^\s*(?:（[一二三四五六七八九十]+）|（\d+）|\d+[.\s、]))'
            sub_clauses = re.split(f'{child_sub_heading_pattern}', parent_text, flags=re.MULTILINE)

            processed_sub_clauses = []
            if len(sub_clauses) > 1:
                if sub_clauses[0].strip():
                    processed_sub_clauses.append(sub_clauses[0].strip())
                for i in range(1, len(sub_clauses), 2):
                    sub_clause_content = (sub_clauses[i] + sub_clauses[i+1]).strip()
                    if sub_clause_content:
                        processed_sub_clauses.append(sub_clause_content)
            
            if processed_sub_clauses:
                for clause_text in processed_sub_clauses:
                    if len(clause_text) < 15: continue
                    child_metadata = parent_metadata.copy()
                    child_metadata["parent_id"] = parent_id
                    del child_metadata['doc_id']
                    child_docs.append(Document(page_content=clause_text, metadata=child_metadata))
            else:
                _child_docs = child_splitter.split_documents([parent_doc])
                for child in _child_docs:
                    child.metadata.update(parent_metadata)
                    child.metadata["parent_id"] = parent_id
                    del child.metadata['doc_id']
                child_docs.extend(_child_docs)
            # --- 【子文档创建逻辑结束】 ---

    return parent_docs, child_docs

def _process_penalty_case_from_excel(file_path: str) -> Tuple[List[Document], List[Document]]:
    """
    【V2.0 - 增强版】处理新版Excel格式的处罚案例表。
    将每一行转换为一个带有丰富元数据信息的独立父子文档对。
    """
    parent_docs, child_docs = [], []
    # issue. 首先，为当前文件提取一次元数据
    base_metadata = extract_metadata_from_path(file_path, KNOWLEDGE_BASE_PATH)

    try:
        # 使用 pandas 读取 Excel 文件
        df = pd.read_excel(file_path)
        # 将所有 pandas 的空值（NaN）替换为空字符串 ''，防止后续处理出错
        df = df.fillna('')
    except Exception as e:
        tqdm.write(f"    └── ❌ [读取错误] Pandas 读取 '{os.path.basename(file_path)}' 失败: {e}")
        return [], []

    # 遍历DataFrame的每一行
    for index, row in df.iterrows():
        qa_question = row.get("问题") or row.get("question") or row.get("Question")
        qa_answer = row.get("回答") or row.get("答案") or row.get("answer") or row.get("Answer")
        if qa_question or qa_answer:
            parent_id = str(uuid.uuid4())
            qa_parts = []
            if qa_question:
                qa_parts.append(f"问题：{qa_question}")
            if qa_answer:
                qa_parts.append(f"回答：{qa_answer}")
            case_text = "\n".join(qa_parts).strip()
            if not case_text:
                continue

            parent_metadata = {
                **base_metadata,
                "document_type": "问答对",
                "doc_id": parent_id,
            }
            parent_doc = Document(page_content=case_text, metadata=parent_metadata)
            parent_docs.append(parent_doc)

            child_metadata = parent_metadata.copy()
            child_metadata["parent_id"] = parent_id
            child_docs.append(Document(page_content=case_text, metadata=child_metadata))
            continue

        # --- 2. 动态构建更详细的 page_content (内容摘要) ---
        # 使用.get()方法安全地获取数据，如果列不存在或值为空则返回空字符串
        case_summary_parts = [
            f"案例摘要：",
            f"- 处罚时间：{row.get('处罚时间', '未提供')}",
            f"- 处罚文号：{row.get('处罚文号', '未提供')}",
            f"- 被处罚机构：{row.get('支付机构', '') or row.get('被处罚银行', '未提供')}", # 兼容两种列名
            f"- 处罚机关：{row.get('处罚机关', '未提供')}",
            f"- 处罚领域：{row.get('处罚领域', '未提供')}",
            f"- 机构所在地域：{row.get('机构所在地域', '未提供')}",
        ]
        
        # 只有当内容不为空时，才加入摘要
        if row.get('机构处罚事由'):
            case_summary_parts.append(f"- 机构主要违法违规事实：{row.get('机构处罚事由')}")
        if row.get('个人处罚事由'):
            case_summary_parts.append(f"- 个人主要违法违规事实：{row.get('个人处罚事由')}")
        
        # 整合处罚决定
        penalty_decision_parts = []
        # 注意：这里的列名要和您Excel中的完全一致，包括换行符 \n
        # 【修复】先将带有 '\n' 的列名取值，存入临时变量
        corporate_fine = row.get('单位处罚金额\n(单位：万元)', '')
        corporate_confiscation = row.get('单位没收金额\n(单位：万元)', '')
        personal_fine = row.get('个人处罚金额\n(单位：万元)', '')

        if str(corporate_fine):
            # 【修复】在 f-string 中使用不含 '\' 的临时变量
            penalty_decision_parts.append(f"对单位处以罚款{corporate_fine}万元")
        if str(corporate_confiscation):
            # 【修复】在 f-string 中使用不含 '\' 的临时变量
            penalty_decision_parts.append(f"没收单位违法所得{corporate_confiscation}万元")
        if str(personal_fine):
            # 【修复】在 f-string 中使用不含 '\' 的临时变量
            penalty_decision_parts.append(f"对个人处以罚款{personal_fine}万元")
        if str(row.get('其他罚则', '')):
            penalty_decision_parts.append(f"其他处罚措施：{row.get('其他罚则')}")

        if penalty_decision_parts:
            case_summary_parts.append(f"- 行政处罚决定：{'；'.join(penalty_decision_parts)}")

        # 将所有部分合并成一个完整的文本
        case_text = "\n".join(case_summary_parts)
        
        if len(case_text) < 20: continue

        # --- communication. 构建包含所有结构化信息的 metadata ---
        parent_id = str(uuid.uuid4())
        
        # 合并基础元数据和本行案例的特定元数据
        parent_metadata = {
            **base_metadata, # 包含 domain, category, source_filename 等
            "document_type": "处罚案例",
            "penalty_date": str(row.get('处罚时间', '')),
            "document_id": row.get('处罚文号', ''),
            "institution_name": row.get('支付机构', '') or row.get('被处罚银行', ''),
            "regulator": row.get('处罚机关', ''),
            "penalty_domain": row.get('处罚领域', ''),
            "region": row.get('机构所在地域', ''),
            "is_dual_penalty": row.get('是否执行双罚', ''),
            "corporate_fine_amount": row.get('单位处罚金额\n(单位：万元)', 0.0),
            "corporate_confiscation_amount": row.get('单位没收金额\n(单位：万元)', 0.0),
            "personal_fine_amount": row.get('个人处罚金额\n(单位：万元)', 0.0),
            "doc_id": parent_id # 使用内部唯一ID
        }

        # --- others. 创建父子文档 ---
        parent_doc = Document(page_content=case_text, metadata=parent_metadata)
        parent_docs.append(parent_doc)
        
        # 子文档用于向量检索，内容和元数据与父文档一致
        # 但需要额外添加 parent_id 字段用于关联
        child_metadata = parent_metadata.copy()
        child_metadata["parent_id"] = parent_id
        
        child_doc = Document(page_content=case_text, metadata=child_metadata)
        child_docs.append(child_doc)

    return parent_docs, child_docs
# ==========================================================================
# 统一处理器分发器 (Unified Processor Dispatcher)
# ==========================================================================
# 将处理器类型字符串映射到实际的函数对象
PROCESSOR_FUNCTIONS = {
    "laws_regulations": _process_law_regulation_from_text,
    "service_contracts": _process_service_contract_from_text,
    "consultations": _process_consultation_from_text,
    "assessment_cases": _process_assessment_case_from_text,
    "assessment_points": _process_assessment_points_from_text,
    # 注意：处罚案例处理器是特殊的，它直接处理文件路径
    "penalty_cases": _process_penalty_case_from_excel,
}

def resolve_processor_type(file_path: str) -> str:
    filename = os.path.basename(file_path)
    relative_parts = os.path.relpath(os.path.dirname(file_path), KNOWLEDGE_BASE_PATH).split(os.sep)

    if "法规库" in relative_parts:
        return "laws_regulations"
    if "合同库" in relative_parts:
        return "service_contracts"
    if filename.startswith("问答对") and file_path.lower().endswith((".xlsx", ".xls")):
        return "penalty_cases"
    return "assessment_cases"


def unified_document_processor(file_path: str, processor_type: str) -> Tuple[List[Document], List[Document]]:
    """
    【V3.0】一个字典驱动的、可扩展的统一分发器。
    它能智能地区分并调用不同类型的处理器。
    """
    # issue. 检查处理器是否存在
    if processor_type not in PROCESSOR_FUNCTIONS:
        tqdm.write(f"    └── ❓ [未知处理器] 处理器类型 '{processor_type}' 未定义，已跳过文件: {os.path.basename(file_path)}")
        return [], []

    # 2. 获取将要调用的函数
    process_function = PROCESSOR_FUNCTIONS[processor_type]

    # communication. 特殊处理：如果处理器是 penalty_cases，直接调用并返回
    if process_function == _process_penalty_case_from_excel:
        if file_path.lower().endswith(('.xlsx', '.xls')):
            # 直接传递 file_path
            return process_function(file_path)
        else:
            tqdm.write(f"    └── ⚠️ [类型不匹配] 'penalty_cases' 处理器需要Excel文件，但收到: {os.path.basename(file_path)}，已跳过。")
            return [], []

    # --- others. 对于所有其他常规的、基于文本的处理器 ---
    
    # others.issue 提取纯文本
    raw_text = ""
    if file_path.lower().endswith('.docx'):
        paragraphs = extract_paragraphs_from_docx(file_path)
        raw_text = "\n".join(paragraphs)
    elif file_path.lower().endswith('.pdf'):
        raw_text = extract_text_from_pdf(file_path)
    else:
        tqdm.write(f"    └── ⚠️ [跳过] 文本处理器不支持的文件类型: {os.path.basename(file_path)}")
        return [], []

    if not raw_text: 
        return [], []
    
    # others.2 使用统一的接口调用文本处理器
    return process_function(raw_text, file_path)

# ==========================================================================
# 步骤 2: 主函数
# ==========================================================================

def print_summary(stats: Dict, processed_files_count: int, final_parents_count: int, final_children_count: int):
    """打印本次脚本运行的详细统计摘要。"""
    print("\n" + "="*80)
    print("--- ✅ 数据处理完成，生成统计摘要 ---")

    new_files_count = sum(counts['file_count'] for counts in stats.values())
    new_parents_count = sum(counts['parent_count'] for counts in stats.values())
    new_children_count = sum(counts['child_count'] for counts in stats.values())

    for processor_type, counts in sorted(stats.items()):
        if counts['file_count'] == 0: 
            continue
        print(f"  - 处理器: {processor_type:<20} | 新增文件: {counts['file_count']:<others} | 新增父文档: {counts['parent_count']:<5} | 新增子文档: {counts['child_count']:<5}")

    print("\n" + "-"*80)
    print("本次运行总结:")
    print(f"  - 新处理文件: {new_files_count} 个")
    print(f"  - 新增父文档: {new_parents_count} 个")
    print(f"  - 新增子文档: {new_children_count} 个")
    print("\n知识库总览:")
    print(f"  - 已处理文件总数: {processed_files_count}")
    print(f"  - 父文档总数: {final_parents_count}")
    print(f"  - 子文档总数: {final_children_count}")
    print("="*80)


# ==========================================================================
# 步骤 communication: 【核心】重构后的 main 函数
# ==========================================================================

def main():
    """
    【V2.0.0】知识库构建流水线主函数。
    此版本旨在实现健壮的增量更新、清晰的日志记录和标准化的父子文档输出。
    """
    print("="*80)
    print(f"🚀 开始运行知识库构建脚本 (版本: {SCRIPT_VERSION})")
    print(f"知识库源目录: {KNOWLEDGE_BASE_PATH}")
    print(f"产物输出目录: {VECTORSTORE_PERSIST_DIRECTORY}")
    print("="*80)
    
    os.makedirs(VECTORSTORE_PERSIST_DIRECTORY, exist_ok=True)
    
    # issue. 加载现有数据以实现增量更新
    all_parent_docs = []
    all_child_docs = []
    processed_files = set()

    if os.path.exists(PARENT_DOCS_PATH) and os.path.exists(CHILD_DOCS_PATH):
        print(f"\n--- 发现已存在的知识库文件，将进行增量更新 ---")
        try:
            with open(PARENT_DOCS_PATH, "rb") as f: all_parent_docs = pickle.load(f)
            with open(CHILD_DOCS_PATH, "rb") as f: all_child_docs = pickle.load(f)
            # 从父文档的元数据中恢复已处理文件列表
            processed_files = {
                doc.metadata.get("source_relpath") or doc.metadata.get("source_filename")
                for doc in all_parent_docs
                if doc.metadata.get("source_filename")
            }
            print(f"✅ 成功加载 {len(all_parent_docs)} 个父文档和 {len(all_child_docs)} 个子文档。")
            print(f"   已记录处理文件数量: {len(processed_files)}")
        except Exception as e:
            print(f"⚠️ 加载现有 .pkl 文件时出错: {e}。建议备份后删除产物目录，然后重新运行。")
            return # 出现加载错误时，终止运行以防数据损坏

    # 2. 扫描并发现需要处理的新文件
    print(f"\n--- 扫描新文件 ---")
    
    files_to_process = {}
    for root, _, files in os.walk(KNOWLEDGE_BASE_PATH):
        for file in files:
            file_name_stem, file_ext = os.path.splitext(file)
            file_ext_lower = file_ext.lower()

            if file_ext_lower not in ['.docx', '.pdf', '.xlsx', '.xls']: continue
            rel_path = os.path.relpath(os.path.join(root, file), KNOWLEDGE_BASE_PATH)
            if rel_path in processed_files or file in processed_files or file.startswith('~'): continue
            
            # 使用 词干+父目录 作为唯一键，防止不同目录下的同名文件冲突
            unique_key = os.path.join(root, file_name_stem)

            # 优先逻辑：如果已有docx，则不再添加pdf
            if file_ext_lower == '.pdf' and unique_key in files_to_process and files_to_process[unique_key].endswith('.docx'):
                tqdm.write(f"    └── ⏭️  [跳过PDF] 已存在Word版本: {file}")
                continue
            
            files_to_process[unique_key] = os.path.join(root, file)
            
    final_file_list = list(files_to_process.values())

    if not final_file_list:
        print("✅ 没有发现需要处理的新文件，知识库已是最新。")
        print("="*80)
        return

    print(f"🔍 发现 {len(final_file_list)} 个新文件待处理（已完成Word优先筛选）...")

    # communication. 循环调用统一处理器
    newly_processed_parents, newly_processed_children = [], []
    stats = {}

    for file_path in tqdm(final_file_list, desc="处理新文档中"):
        try:
            processor_type = resolve_processor_type(file_path)
            if processor_type not in ACTIVE_PROCESSORS:
                tqdm.write(f"    └── ⚠️ [跳过] 未匹配到处理器: {os.path.basename(file_path)}")
                continue

            new_parents, new_children = unified_document_processor(file_path, processor_type=processor_type)

            if new_parents and new_children:
                newly_processed_parents.extend(new_parents)
                newly_processed_children.extend(new_children)
                stats.setdefault(processor_type, {"file_count": 0, "parent_count": 0, "child_count": 0})
                stats[processor_type]['file_count'] += 1
                stats[processor_type]['parent_count'] += len(new_parents)
                stats[processor_type]['child_count'] += len(new_children)
        except Exception as e:
            tqdm.write(f"❌ [主循环错误] 处理文件 {os.path.basename(file_path)} 时出错: {e}")


    if not newly_processed_parents:
        print("\n--- 本次运行未成功处理任何新文件或未生成任何新文档。 ---")
        return

    # others. 汇总、保存.pkl产物并生成报告
    final_parent_docs = all_parent_docs + newly_processed_parents
    final_child_docs = all_child_docs + newly_processed_children
    final_processed_files_count = len(processed_files) + sum(entry['file_count'] for entry in stats.values())

    print_summary(stats, final_processed_files_count, len(final_parent_docs), len(final_child_docs))

    try:
        print("\n--- 开始保存核心产物文件 ---")
        with open(PARENT_DOCS_PATH, "wb") as f: pickle.dump(final_parent_docs, f)
        print(f"✅ 父文档成功保存至: {PARENT_DOCS_PATH}")
        with open(CHILD_DOCS_PATH, "wb") as f: pickle.dump(final_child_docs, f)
        print(f"✅ 子文档成功保存至: {CHILD_DOCS_PATH}")

        run_info = {
            "script_version": SCRIPT_VERSION,
            "last_run_timestamp_utc": datetime.utcnow().isoformat(),
            "total_parent_docs": len(final_parent_docs),
            "total_child_docs": len(final_child_docs),
            "total_processed_files": final_processed_files_count,
        }
        with open(METADATA_INFO_PATH, "w", encoding="utf-8") as f:
            json.dump(run_info, f, ensure_ascii=False, indent=4)
        print(f"✅ 运行元数据成功保存至: {METADATA_INFO_PATH}")
    
    except Exception as e:
        print(f"\n❌ [严重错误] 保存产物文件时失败: {e}。请检查磁盘权限和空间。")

    print("\n🎉 文档切分流程完成！现在您可以使用 verify_chunks.py 进行检查。")
    print("="*80)

if __name__ == "__main__":
    main()
