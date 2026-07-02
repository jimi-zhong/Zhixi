# modules/workflows/complaint_report_workflow.py

from __future__ import annotations

import base64
import json
import mimetypes
import os
import re
import time
from typing import Any, Dict, Generator, List, Optional, Tuple

from langchain_core.documents import Document
from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import ValidationError

from common.components import (
    build_chat_model,
    deduplicate_documents,
    format_docs_with_metadata_for_context,
    get_core_components,
    load_documents,
    smart_truncate,
    tag_source,
)
from common.payment_complaint_category_prompts import (
    DEFAULT_COMPLAINT_CATEGORY_KEY,
    payment_get_complaint_prompt_profile,
)
from common.payment_complaint_report_prompts import (
    PayComplaintReportPromptContext,
    PaymentDirectiveClassifierResult,
    build_complaint_report_prompt,
    build_directive_classifier_prompt,
    DEFAULT_LEGAL_REFERENCES,
)
from common.payment_complaint_word_generator import generate_complaint_report_word
from common.types import (
    ComplaintMaterialCounts,
    ComplaintMaterials,
    ComplaintReportMeta,
    StructuredComplaintReport,
    ReportSection,
    ReportTitleBlock,
    ReportSignature,
    ReportAuthenticity,
)
from common.payment_complaint_category_prompts import payment_get_complaint_prompt_profile

MAX_SECTION_CHARS = 6000
MAX_PDF_IMAGE_PAGES = 3
# AI摘要的token目标值
SUMMARY_TARGET_TOKENS = 1000

SECTION_KEY_TO_TITLE = {
    "issue": "投诉举报内容",
    "account": "账户基本信息",
    "communication": "客服沟通情况",
    "others": "其他材料",
}

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".gif", ".bmp", ".webp"}


def _estimate_tokens(text: str) -> int:
    """
    估算文本的token数量
    使用经验公式：中文字符按1.5 tokens计算，英文单词按1 token计算
    """
    if not text:
        return 0
    
    # 统计中文字符数
    chinese_chars = len(re.findall(r'[\u4e00-\u9fff]', text))
    # 统计非中文字符数（假设英文单词平均长度为5）
    non_chinese_chars = len(text) - chinese_chars
    english_words = non_chinese_chars / 5
    
    # 总token估算：中文1.5 tokens/字符，英文1 token/单词
    estimated_tokens = int(chinese_chars * 1.5 + english_words)
    return estimated_tokens


def _calculate_dynamic_target_tokens(original_tokens: int) -> int:
    """
    根据原始tokens动态计算目标tokens
    
    采用基于压缩比例的动态策略：
    - 小材料（≤8000 tokens）：压缩到50%（压缩比2.0x）
    - 大材料（≥50000 tokens）：压缩到10%（压缩比10.0x）
    - 中等材料：线性插值（50% → 10%）
    
    Args:
        original_tokens: 原始文本的tokens数量
    
    Returns:
        动态计算的目标tokens数量
    """
    # 动态压缩策略参数
    MIN_COMPRESSION_RATIO = 2.0      # 最小压缩比（小材料）
    MAX_COMPRESSION_RATIO = 10.0     # 最大压缩比（大材料）
    MIN_TARGET_TOKENS = 1000         # 最小目标tokens（防止过度压缩）
    MAX_TARGET_TOKENS = 8000         # 最大目标tokens（防止压缩不足）
    SMALL_MATERIAL_THRESHOLD = 8000  # 小材料阈值
    LARGE_MATERIAL_THRESHOLD = 50000 # 大材料阈值
    
    if original_tokens <= SMALL_MATERIAL_THRESHOLD:
        # 小材料：使用最小压缩比，但不超过原始tokens
        target = max(MIN_TARGET_TOKENS, int(original_tokens / MIN_COMPRESSION_RATIO))
        # 确保至少压缩一些（至少减少100 tokens）
        return min(target, original_tokens - 100)
    
    elif original_tokens >= LARGE_MATERIAL_THRESHOLD:
        # 大材料：使用最大压缩比
        target = int(original_tokens / MAX_COMPRESSION_RATIO)
        return max(MIN_TARGET_TOKENS, min(MAX_TARGET_TOKENS, target))
    
    else:
        # 中等材料：线性插值压缩比
        # 8000 -> 2.0x, 50000 -> 10.0x
        ratio = MIN_COMPRESSION_RATIO + (MAX_COMPRESSION_RATIO - MIN_COMPRESSION_RATIO) * \
                (original_tokens - SMALL_MATERIAL_THRESHOLD) / (LARGE_MATERIAL_THRESHOLD - SMALL_MATERIAL_THRESHOLD)
        target = int(original_tokens / ratio)
        return max(MIN_TARGET_TOKENS, min(MAX_TARGET_TOKENS, target))


def _summarize_with_ai(
    text: str,
    section_key: str,
    target_tokens: int = SUMMARY_TARGET_TOKENS,
    model: Optional[Any] = None
) -> Tuple[str, bool, Dict[str, Any]]:
    """
    使用AI对文本进行智能摘要提取（带智能降级）
    
    Args:
        text: 原始文本
        section_key: 材料分区key (issue/account/communication/others)
        target_tokens: 目标token数量
        model: 可选的模型实例，如果为None则使用默认模型
    
    Returns:
        (摘要文本, 是否进行了摘要, 统计信息字典)
    """
    if not text or not text.strip():
        return text, False, {}
    
    
    # 先估算原始token数
    original_tokens = _estimate_tokens(text)
    
    # 智能阈值：只有超过100 tokens才进行摘要（避免对小材料不必要的处理）
    SUMMARY_THRESHOLD_TOKENS = 100
    
    # 如果原始token数较小，直接使用原文，不进行摘要
    if original_tokens <= SUMMARY_THRESHOLD_TOKENS:
        return text, False, {
            "original_tokens": original_tokens,
            "summary_tokens": original_tokens,
            "compression_ratio": 1.0,
            "method": "no_compression_small_file",
            "threshold": target_tokens
        }
    
    # 动态计算目标tokens（基于原始tokens和压缩比例策略）
    dynamic_target_tokens = _calculate_dynamic_target_tokens(original_tokens)
    # 如果调用方指定了目标值且更合理，则使用指定的值
    target_tokens = min(target_tokens, dynamic_target_tokens) if target_tokens > 0 else dynamic_target_tokens
    compression_percentage = round(100 / (original_tokens / target_tokens), 1)  # 压缩后占原始的百分比
    
    # 构建摘要提示词，根据不同的section_key使用不同的摘要策略
    section_titles = {
        "issue": "投诉举报内容材料",
        "account": "账户基本信息材料", 
        "communication": "客服沟通记录材料",
        "others": "其他相关材料"
    }
    
    section_title = section_titles.get(section_key, "相关材料")
    
    # 根据section_key定制摘要要求
    summary_requirements = {
        "issue": "重点提取：投诉时间、地点、涉及金额、核心争议点、当事人信息、处理进展等关键信息",
        "account": "重点提取：账户状态、交易记录、资金流水、风险信息、开户信息等关键数据",
        "communication": "重点提取：沟通时间、处理人员、处理结果、用户诉求、后续安排等关键对话",
        "others": "重点提取：材料的核心内容、关键数据、重要结论等有价值的信息"
    }
    
    requirement = summary_requirements.get(section_key, "重点提取材料的核心信息和关键数据")
    
    # 计算目标字数（假设1 token = 2.5字符）
    target_chars = int(target_tokens * 2.5)
    
    system_prompt = f"""你是一名专业的材料摘要助手。你的任务是对提供的材料进行智能摘要，提取关键信息。

## 材料类型
{section_title}

## 摘要要求
1. 保留原文的核心信息和关键数据
2. 保留所有重要的数字、日期、金额、账户等关键信息
3. {requirement}
4. 使用简洁清晰的语言表达
5. 摘要长度控制在{target_chars}字左右
6. 保持逻辑连贯性，确保可读性
7. 不要添加原文中没有的信息
8. 不要使用省略号或"..."等表示省略的符号

## 输出格式
直接输出摘要文本，不要添加任何前言、解释或说明。"""

    human_prompt = f"""请对以下材料进行摘要：

【原始材料】
{text}

【摘要要求】
长度：{target_chars}字左右
重点：{requirement}

请输出摘要："""
    
    try:
        # 如果没有提供模型，则创建一个
        if model is None:
            model = build_chat_model(
                active_model_id="glm-4.6v",
                streaming=False,
                temperature=0.0,
            )
        
        # 调用模型生成摘要
        messages = [
            SystemMessage(content=system_prompt),
            HumanMessage(content=human_prompt)
        ]
        
        response = model.invoke(messages)
        summary_text = str(getattr(response, "content", "")).strip()
        
        # 智能降级1：检查摘要质量
        if not summary_text or len(summary_text) < 50:
            # 如果原文在合理范围内，直接使用原文
            if original_tokens <= 10000:
                return text, False, {
                    "original_tokens": original_tokens,
                    "summary_tokens": original_tokens,
                    "compression_ratio": 1.0,
                    "method": "fallback_original_text",
                    "threshold": target_tokens
                }
            else:
                # 原文仍然很大，使用规则截取
                summary_text = text[:target_chars] + "\n...（由于AI摘要失败，采用规则截取）"
                summary_tokens = _estimate_tokens(summary_text)
                
                return summary_text, True, {
                    "original_tokens": original_tokens,
                    "summary_tokens": summary_tokens,
                    "compression_ratio": round(original_tokens / summary_tokens, 2) if summary_tokens > 0 else 0,
                    "method": "fallback_truncate",
                    "threshold": target_tokens,
                    "reason": "summary_too_short"
                }
        
        # 估算摘要token数
        summary_tokens = _estimate_tokens(summary_text)
        
        # 计算压缩比
        compression_ratio = original_tokens / summary_tokens if summary_tokens > 0 else original_tokens
        
        # 智能降级2：检查压缩效果
        # 如果压缩比小于1.5，说明摘要效果不好，不如用原文
        if compression_ratio < 1.5:
            # 如果原文在合理范围内，直接使用原文
            if original_tokens <= 10000:
                return text, False, {
                    "original_tokens": original_tokens,
                    "summary_tokens": original_tokens,
                    "compression_ratio": 1.0,
                    "method": "fallback_compression_poor",
                    "threshold": target_tokens
                }
            # 否则保留摘要，因为至少比原文小
            else:
                return summary_text, True, {
                    "original_tokens": original_tokens,
                    "summary_tokens": summary_tokens,
                    "compression_ratio": round(compression_ratio, 2),
                    "method": "ai_summary_poor_quality",
                    "note": "压缩比低于预期，但保留以节省tokens",
                    "threshold": target_tokens
                }
        
        # 摘要质量良好，正常返回
        return summary_text, True, {
            "original_tokens": original_tokens,
            "summary_tokens": summary_tokens,
            "compression_ratio": round(compression_ratio, 2),
            "method": "ai_summary",
            "threshold": target_tokens
        }
        
    except Exception as exc:
        # 智能降级3：异常时判断原文大小
        # 如果原文在合理范围内，直接使用原文
        if original_tokens <= 10000:
            return text, False, {
                "original_tokens": original_tokens,
                "summary_tokens": original_tokens,
                "compression_ratio": 1.0,
                "method": "fallback_original_text",
                "error": str(exc),
                "threshold": target_tokens
            }
        else:
            # 原文仍然很大，使用规则截取
            summary_text = text[:target_chars] + "\n...（由于AI摘要失败，采用规则截取）" if len(text) > target_chars else text
            summary_tokens = _estimate_tokens(summary_text)
            
            return summary_text, True, {
                "original_tokens": original_tokens,
                "summary_tokens": summary_tokens,
                "compression_ratio": round(original_tokens / summary_tokens, 2) if summary_tokens > 0 else 0,
                "method": "fallback_truncate",
                "error": str(exc),
                "threshold": target_tokens
            }


def _encode_image_as_data_asset(path: str) -> Optional[Dict[str, Any]]:
    """读取图片并返回包含 data URL 的资产描述。"""
    try:
        with open(path, "rb") as fp:
            payload = fp.read()
    except Exception as exc:
        print(f"读取图片文件失败: {path}，错误: {exc}")
        return None

    mime_type, _ = mimetypes.guess_type(path)
    mime_type = mime_type or "image/png"

    try:
        encoded = base64.b64encode(payload).decode("ascii")
    except Exception as exc:  # pragma: no cover - base64 seldom fails
        print(f"编码图片文件失败: {path}，错误: {exc}")
        return None

    return {
        "path": path,
        "filename": os.path.basename(path),
        "mime_type": mime_type,
        "data_url": f"data:{mime_type};base64,{encoded}",
    }


def _convert_pdf_to_image_assets(path: str) -> Tuple[List[Dict[str, Any]], List[str]]:
    """将扫描类 PDF 页面渲染为图片，返回资产列表及诊断信息。"""
    diagnostics: List[str] = []
    try:
        import fitz  # type: ignore
    except ImportError:
        diagnostics.append("未安装 PyMuPDF 库，无法将 PDF 转换为图片供模型识别。")
        return [], diagnostics

    try:
        document = fitz.open(path)
    except Exception as exc:  # pragma: no cover
        diagnostics.append(f"{path} 无法打开进行图像渲染：{exc}")
        return [], diagnostics

    assets: List[Dict[str, Any]] = []
    try:
        for page_index, page in enumerate(document):
            if page_index >= MAX_PDF_IMAGE_PAGES:
                diagnostics.append(
                    f"{path} 页数较多，仅附加前 {MAX_PDF_IMAGE_PAGES} 页供模型识别。"
                )
                break

            try:
                pixmap = page.get_pixmap(matrix=fitz.Matrix(2, 2))
                image_bytes = pixmap.tobytes("png")
            except Exception as exc:  # pragma: no cover
                diagnostics.append(f"{path} 第 {page_index + 1} 页渲染失败：{exc}")
                continue

            encoded = base64.b64encode(image_bytes).decode("ascii")
            assets.append(
                {
                    "path": path,
                    "filename": f"{os.path.basename(path)}_page{page_index + 1}.png",
                    "mime_type": "image/png",
                    "data_url": f"data:image/png;base64,{encoded}",
                    "page_index": page_index,
                }
            )
    finally:
        document.close()

    return assets, diagnostics


def _collect_section_context(section_key: str, file_paths: List[str]) -> Dict[str, Any]:
    """读取指定分区文件并返回文本摘要及来源。"""
    aggregated_chunks: List[str] = []
    collected_paths: List[str] = []
    diagnostics: List[str] = []
    multimodal_assets: List[Dict[str, Any]] = []

    vision_model_cache: Dict[str, Any] = {"model": None}

    def _ensure_vision_model() -> Optional[Any]:
        if vision_model_cache["model"] is not None:
            return vision_model_cache["model"]
        try:
            vision_model_cache["model"] = build_chat_model(
                active_model_id="glm-4.6v",
                streaming=False,
                temperature=0.0,
            )
        except Exception as exc:  # pragma: no cover
            diagnostics.append(f"初始化 glm-4.6v 进行图片转写失败：{exc}")
            vision_model_cache["model"] = None
        return vision_model_cache["model"]

    def _transcribe_asset(asset: Dict[str, Any]) -> Optional[str]:
        model = _ensure_vision_model()
        if model is None:
            return None
        system_prompt = (
            "你是一名严格的 OCR 抄录助手，请逐行抄写图片中的文字内容，保留原有的顺序、段落、编号，"
            "不要进行总结或概括，也不要补充图片中不存在的信息。若图片是表格，可以用简洁的文本行表示每行。"
        )
        human_content = [
            {"type": "text", "text": "请逐段抄写图片中的全部文字。"},
            {
                "type": "image_url",
                "image_url": {"url": asset["data_url"], "detail": "high"},
            },
        ]
        try:
            response = model.invoke(
                [
                    SystemMessage(content=system_prompt),
                    HumanMessage(content=human_content),
                ]
            )
        except Exception as exc:  # pragma: no cover
            diagnostics.append(f"图片 {asset.get('filename')} 转写失败：{exc}")
            return None
        raw_content = getattr(response, "content", "")
        if isinstance(raw_content, list):
            text = "".join(
                part.get("text", "")
                for part in raw_content
                if isinstance(part, dict) and part.get("type") == "text"
            ).strip()
            if not text:
                text = str(raw_content)
        else:
            text = str(raw_content).strip()
        if not text:
            diagnostics.append(f"图片 {asset.get('filename')} 转写结果为空。")
            return None
        return text

    def _compress_text_block(text: str, max_chars: int = MAX_SECTION_CHARS, use_ai_summary: bool = True) -> Tuple[str, bool, Optional[Dict[str, Any]]]:
        """
        对文本进行压缩处理
        
        Args:
            text: 原始文本
            max_chars: 最大字符数（保留参数用于向后兼容）
            use_ai_summary: 是否使用AI摘要（默认为True）
        
        Returns:
            (压缩后的文本, 是否进行了压缩, 统计信息字典)
        """
        normalized = text.strip()
        
        # 估算原始token数
        original_tokens = _estimate_tokens(normalized)
        
        # 如果文本很短，直接返回
        if original_tokens <= SUMMARY_TARGET_TOKENS:
            return normalized, False, {
                "original_tokens": original_tokens,
                "compressed_tokens": original_tokens,
                "compression_ratio": 1.0,
                "method": "no_compression",
                "threshold": SUMMARY_TARGET_TOKENS
            }
        
        # 使用AI摘要进行压缩
        if use_ai_summary:
            compressed_text, was_compressed, stats = _summarize_with_ai(
                normalized,
                section_key=section_key,  # 使用外部函数的section_key
                target_tokens=SUMMARY_TARGET_TOKENS
            )
            compressed_tokens = _estimate_tokens(compressed_text)
            stats["compressed_tokens"] = compressed_tokens
            stats["original_tokens"] = original_tokens
            
            return compressed_text, was_compressed, stats
        
        # 如果不使用AI摘要，保留原有的规则压缩逻辑（向后兼容）
        # 注意：这段代码在正常情况下不会执行，因为use_ai_summary默认为True
        if len(normalized) <= max_chars:
            return normalized, False, {
                "original_tokens": original_tokens,
                "compressed_tokens": original_tokens,
                "compression_ratio": 1.0,
                "method": "no_compression",
                "threshold": SUMMARY_TARGET_TOKENS
            }

        sentences = re.split(r"(?<=[。！？!?])\s+", normalized)
        keywords = ["交易", "金额", "账户", "时间", "日期", "风险", "商户", "举报", "处理", "核查", "附件"]
        selected: List[str] = []
        seen = set()

        def _try_add(sentence: str):
            sentence = sentence.strip()
            if not sentence or sentence in seen:
                return
            if len("".join(selected) + sentence) > max_chars * 0.9:
                return
            selected.append(sentence)
            seen.add(sentence)

        for sentence in sentences:
            if any(keyword in sentence for keyword in keywords) or re.search(r"\d", sentence):
                _try_add(sentence)
        if not selected:
            for sentence in sentences:
                _try_add(sentence)
                if len("".join(selected)) > max_chars * 0.8:
                    break

        compressed = "\n".join(selected[:50]).strip()
        if not compressed:
            compressed = normalized[: max_chars - 200]
        note = (
            f"\n……（原文长度 {len(normalized)} 字，已提炼关键信息，完整内容请查看附件）"
        )
        final_text = compressed + note
        compressed_tokens = _estimate_tokens(final_text)
        
        return final_text, True, {
            "original_tokens": original_tokens,
            "compressed_tokens": compressed_tokens,
            "compression_ratio": round(original_tokens / compressed_tokens, 2) if compressed_tokens > 0 else 0,
            "method": "rule_based_deprecated",
            "threshold": SUMMARY_TARGET_TOKENS
        }

    for path in file_paths:
        if not path:
            continue
        if not os.path.exists(path):
            print(f"[{os.path.basename(path)}] 原始材料：文件，备注：文件不存在或无法访问")
            diagnostics.append(f"{path} 不存在或无法访问。")
            continue

        file_extension = os.path.splitext(path)[1].lower()

        if file_extension in IMAGE_EXTENSIONS:
            asset = _encode_image_as_data_asset(path)
            if asset:
                transcript = _transcribe_asset(asset)
                if transcript:
                    # 图片转写成功
                    transcript_tokens = _estimate_tokens(transcript)
                    print(f"[{os.path.basename(path)}] 原始材料：图片，转写后：{transcript_tokens} tokens，方法：ocr_transcribe")
                    
                    aggregated_chunks.append(
                        f"[来源: {os.path.basename(path)}]\n{transcript}"
                    )
                    collected_paths.append(path)
                else:
                    # 图片转写失败，但已附加供模型识别
                    print(f"[{os.path.basename(path)}] 原始材料：图片，备注：OCR转写失败，已附加供模型直接识别")
                    
                    multimodal_assets.append(asset)
                    aggregated_chunks.append(
                        f"[来源: {os.path.basename(path)}]\n(图片材料，已附加供模型识别。)"
                    )
            else:
                # 图片读取失败
                print(f"[{os.path.basename(path)}] 原始材料：图片，备注：图片读取失败，无法提供给模型")
                
                diagnostics.append(f"{path} 图片读取失败，无法提供给模型识别。")
            continue

        try:
            documents = load_documents(path)
        except Exception as exc:  # pragma: no cover
            print(f"[{os.path.basename(path)}] 原始材料：文件，备注：解析失败 - {exc}")
            diagnostics.append(f"{path} 解析失败: {exc}")
            continue

        if not documents:
            if file_extension == ".pdf":
                assets, extra_diagnostics = _convert_pdf_to_image_assets(path)
                if assets:
                    texts: List[str] = []
                    for asset in assets:
                        transcript = _transcribe_asset(asset)
                        if transcript:
                            texts.append(transcript)
                    if texts:
                        # 扫描PDF转写成功
                        total_tokens = sum(_estimate_tokens(text) for text in texts)
                        print(f"[{os.path.basename(path)}] 原始材料：扫描PDF({len(assets)}页)，转写后：{total_tokens} tokens，方法：pdf_ocr_transcribe")
                        
                        aggregated_chunks.append(
                            f"[来源: {os.path.basename(path)}]\n" + "\n".join(texts)
                        )
                        collected_paths.append(path)
                    else:
                        # 扫描PDF转写失败，已转换为图片
                        print(f"[{os.path.basename(path)}] 原始材料：扫描PDF({len(assets)}页)，备注：OCR转写失败，已转换为图片供模型识别")
                        
                        multimodal_assets.extend(assets)
                        aggregated_chunks.append(
                            f"[来源: {os.path.basename(path)}]\n(PDF 为扫描件，已转换为图片供模型识别。)"
                        )
                    diagnostics.extend(extra_diagnostics)
                    continue
                diagnostics.append(f"{path} 未能提取有效文本。")
                diagnostics.extend(extra_diagnostics)
            else:
                diagnostics.append(f"{path} 未能提取有效文本。")
            continue

        merged_text = "\n\n".join(doc.page_content for doc in documents).strip()
        if not merged_text:
            if file_extension == ".pdf":
                assets, extra_diagnostics = _convert_pdf_to_image_assets(path)
                if assets:
                    texts: List[str] = []
                    for asset in assets:
                        transcript = _transcribe_asset(asset)
                        if transcript:
                            texts.append(transcript)
                    if texts:
                        # 扫描PDF转写成功
                        total_tokens = sum(_estimate_tokens(text) for text in texts)
                        print(f"[{os.path.basename(path)}] 原始材料：扫描PDF({len(assets)}页)，转写后：{total_tokens} tokens，方法：pdf_ocr_transcribe")
                        
                        aggregated_chunks.append(
                            f"[来源: {os.path.basename(path)}]\n" + "\n".join(texts)
                        )
                        collected_paths.append(path)
                    else:
                        # 扫描PDF转写失败，已转换为图片
                        print(f"[{os.path.basename(path)}] 原始材料：扫描PDF({len(assets)}页)，备注：OCR转写失败，已转换为图片供模型识别")
                        
                        multimodal_assets.extend(assets)
                        aggregated_chunks.append(
                            f"[来源: {os.path.basename(path)}]\n(PDF 为扫描件，已转换为图片供模型识别。)"
                        )
                    diagnostics.extend(extra_diagnostics)
                    continue
                diagnostics.append(f"{path} 提取结果为空。")
                diagnostics.extend(extra_diagnostics)
            else:
                diagnostics.append(f"{path} 提取结果为空。")
            continue

        # 使用AI摘要进行压缩（替代原有的规则压缩）
        merged_text, was_compressed, compression_stats = _compress_text_block(
            merged_text,
            max_chars=MAX_SECTION_CHARS,
            use_ai_summary=True  # 启用AI摘要
        )
        
        # 统一输出每个材料的处理情况
        filename = os.path.basename(path)
        if was_compressed:
            method = compression_stats.get("method", "unknown")
            original_tokens = compression_stats.get("original_tokens", 0)
            compressed_tokens = compression_stats.get("compressed_tokens", 0)
            ratio = compression_stats.get("compression_ratio", 0)
            compression_percentage = round(100 / ratio, 1)  # 压缩后占原始的百分比
            
            # 一行输出已压缩材料的完整信息
            print(f"[{filename}] 原始材料：{original_tokens} tokens，压缩后：{compressed_tokens} tokens，压缩后占原始：{compression_percentage}%，方法：{method}")
            
            diagnostics.append(
                f"{filename} 篇幅较长，已使用AI智能摘要压缩 "
                f"（原始{original_tokens}tokens → 压缩后{compressed_tokens}tokens，压缩后占原始{compression_percentage}%）。"
            )
        else:
            original_tokens = compression_stats.get("original_tokens", 0)
            threshold = compression_stats.get("threshold", SUMMARY_TARGET_TOKENS)
            
            # 一行输出未压缩材料的原因说明
            print(f"[{filename}] 原始材料：{original_tokens} tokens，备注：未超过设定的token阈值{threshold}，所以无需压缩")

        aggregated_chunks.append(f"[来源: {filename}]\n{merged_text}")
        collected_paths.append(path)

    friendly_title = SECTION_KEY_TO_TITLE.get(section_key, section_key)
    if not aggregated_chunks:
        if multimodal_assets:
            aggregated_chunks.append(
                f"已上传「{friendly_title}」相关图片材料，模型将直接识别图像内容。"
            )
        else:
            aggregated_chunks.append(f"未提供「{friendly_title}」相关材料。")

    return {
        "text": "\n\n".join(aggregated_chunks),
        "sources": collected_paths,
        "diagnostics": diagnostics,
        "multimodal_assets": multimodal_assets,
    }


def _material_dict_to_model(payload: Optional[Dict[str, Any]]) -> ComplaintMaterials:
    if not payload:
        return ComplaintMaterials()
    return ComplaintMaterials.model_validate(payload)


def _counts_dict_to_model(payload: Optional[Dict[str, Any]]) -> ComplaintMaterialCounts:
    if not payload:
        return ComplaintMaterialCounts()
    return ComplaintMaterialCounts.model_validate(payload)


def _classify_user_instruction(
        llm,
        user_query: str,
) -> PaymentDirectiveClassifierResult:
    if not user_query.strip():
        return PaymentDirectiveClassifierResult(False, None, "空输入")

    classifier_prompt = build_directive_classifier_prompt(user_query)
    messages = [
        SystemMessage(
            content="你是一名指令分类助手，只需返回JSON结果。"
        ),
        HumanMessage(content=classifier_prompt),
    ]

    try:
        response = llm.invoke(messages)
    except Exception as exc:  # pragma: no cover
        return PaymentDirectiveClassifierResult(False, None, f"指令分类失败: {exc}")

    content = getattr(response, "content", None)
    if not content:
        return PaymentDirectiveClassifierResult(False, None, "模型未返回内容")

    try:
        data = json.loads(content)
        is_instruction = bool(data.get("is_instruction"))
        normalized = data.get("normalized_instruction") or None
        reason = data.get("reason") or ""
        return PaymentDirectiveClassifierResult(is_instruction, normalized, reason)
    except json.JSONDecodeError:
        return PaymentDirectiveClassifierResult(False, None, "模型输出无法解析JSON")


def payment_process_complaint_report_request(
        *,
        user_query: str,
        chat_history_list_dict: List[Dict[str, str]],
        session_id: str,
        complaint_materials: Optional[Dict[str, Any]],
        complaint_material_counts: Optional[Dict[str, Any]],
        active_model_id: Optional[str] = None,
        complaint_category_key: Optional[str] = None,
) -> Generator[Dict[str, Any], None, None]:
    """
    支付处投诉的入口。产出SSE兼容的字典。
    """
    # 确保time模块可用
    import time

    # ========== 7 个步骤计时初始化 ==========
    workflow_started_at = time.perf_counter()
    step_timings = {}
    step_start_times = {}

    def start_step(step_name: str):
        step_start_times[step_name] = time.perf_counter()

    def end_step(step_name: str):
        if step_name in step_start_times:
            step_timings[step_name] = time.perf_counter() - step_start_times[step_name]

    def print_step_timings():
        print("")
        print("=" * 60)
        print("7 个步骤运行时间统计")
        print("=" * 60)
        for i, (step_name, duration) in enumerate(step_timings.items(), 1):
            print(f"  步骤{i} [{step_name}]: {duration:.2f}秒")
        total_duration = time.perf_counter() - workflow_started_at
        print("-" * 60)
        print(f"  总运行时间：{total_duration:.2f}秒")
        print("=" * 60)
        print("")
    # ========== 7 个步骤计时初始化结束 ==========

    started_at = time.perf_counter()
    requested_model = active_model_id or "qwen3.5-397b-a17b"
    resolved_model = requested_model

    # 调试日志：打印接收到的类别key
    print(f"[payment_process_complaint_report_request] 接收到的 complaint_category_key: '{complaint_category_key}'")
    print(f"[payment_process_complaint_report_request] 类型: {type(complaint_category_key)}")
    # ========== 步骤 1: 加载投诉材料 ==========
    start_step("加载投诉材料")
    yield {"event": "progress", "data": "1/7 正在加载投诉材料，请稍候..."}
    # 将前端传入的字典转为Pydantic模型
    materials_model = _material_dict_to_model(complaint_materials)
    counts_model = _counts_dict_to_model(complaint_material_counts)
    # 处理四类材料（投诉问题/账户信息/客服沟通/其他）
    section_payloads: Dict[str, Dict[str, Any]] = {}
    for key in ["issue", "account", "communication", "others"]:
        file_list = getattr(materials_model, f"{key}_files")
        section_payloads[key] = _collect_section_context(key, file_list)
    # 汇总处理日志和多媒体资产
    diagnostics: List[str] = []
    multimodal_assets: List[Dict[str, Any]] = []
    loaded_assets = 0
    for payload in section_payloads.values():
        diagnostics.extend(payload.get("diagnostics", []))
        assets = payload.get("multimodal_assets", [])
        multimodal_assets.extend(assets)
        loaded_assets += len(assets)

    end_step("加载投诉材料")
    start_step("材料解析与 Token 统计")
    yield {
        "event": "progress",
        "data": (
            "2/7 材料解析完成，"
            f"文本段落 {sum(len(v['text']) > 0 for v in section_payloads.values())} 个，"
            f"图片/扫描件 {loaded_assets} 份。"
        ),
    }

    # ========== Token统计日志 ==========
    print("\n" + "="*60)
    print("支付投诉报告材料处理Token统计")
    print("="*60)
    
    total_original_tokens = 0
    total_compressed_tokens = 0
    section_stats = {}
    
    for section_key, payload in section_payloads.items():
        section_text = payload.get("text", "")
        compressed_tokens = _estimate_tokens(section_text)
        
        # 估算原始token（通过分析压缩后的文本和诊断信息）
        diagnostics = payload.get("diagnostics", [])
        section_compression_ratio = 1.0
        for diag in diagnostics:
            # 诊断信息格式: "（原始2405tokens → 压缩后786tokens，压缩后占原始32.7%）。"
            if "压缩后占原始" in diag:
                try:
                    # 提取压缩后占原始的百分比
                    match = re.search(r'压缩后占原始(\d+\.?\d*)%', diag)
                    if match:
                        percentage = float(match.group(1))
                        # 将百分比转换为压缩比：压缩比 = 100 / 压缩后占原始百分比
                        section_compression_ratio = 100 / percentage if percentage > 0 else 1.0
                except:
                    pass
                break
        
        # 根据压缩比估算原始token
        section_original_tokens = int(compressed_tokens * section_compression_ratio)
        total_original_tokens += section_original_tokens
        total_compressed_tokens += compressed_tokens
        
        section_stats[section_key] = {
            "compressed_tokens": compressed_tokens,
            "sources_count": len(payload.get("sources", [])),
            "has_multimodal": len(payload.get("multimodal_assets", [])) > 0,
            "estimated_original_tokens": section_original_tokens,
            "compression_ratio": section_compression_ratio
        }
        
        # 输出单个分区的统计
        section_title = SECTION_KEY_TO_TITLE.get(section_key, section_key)
        print(f"\n[{section_title}]")
        print(f"  文件数量: {section_stats[section_key]['sources_count']}")
        print(f"  原始tokens(估算): {section_original_tokens:,}")
        print(f"  压缩后tokens: {compressed_tokens:,}")
        section_compression_percentage = round(100 / section_compression_ratio, 1) if section_compression_ratio > 0 else 0
        print(f"  压缩后占原始: {section_compression_percentage}%")
        if section_stats[section_key]['has_multimodal']:
            print(f"  包含图片/扫描件: 是")
    
    # 输出总体统计
    total_compression_ratio = total_original_tokens / total_compressed_tokens if total_compressed_tokens > 0 else 0
    total_compression_percentage = round(100 / total_compression_ratio, 1) if total_compression_ratio > 0 else 0
    
    print("\n" + "-"*60)
    print("总计:")
    print(f"  原始tokens(估算): {total_original_tokens:,}")
    print(f"  压缩后tokens: {total_compressed_tokens:,}")
    print(f"  总压缩后占原始: {total_compression_percentage}%")
    token_savings = total_original_tokens - total_compressed_tokens
    savings_percentage = round(token_savings / total_original_tokens * 100, 1) if total_original_tokens > 0 else 0
    print(f"  Token节省: {token_savings:,} ({savings_percentage}%)" if token_savings > 0 else "  Token节省: 0 (0%)")
    print("="*60 + "\n")
    
    # 保存统计信息
    material_token_stats = {
        "total_original_tokens": total_original_tokens,
        "total_compressed_tokens": total_compressed_tokens,
        "total_compression_ratio": round(total_compression_ratio, 2),
        "token_savings": total_original_tokens - total_compressed_tokens,
        "savings_percentage": round((1 - 1/total_compression_ratio)*100, 1) if total_compression_ratio > 0 else 0,
        "section_details": section_stats
    }
    # ========== Token统计日志结束 ==========

    try:
        profile = payment_get_complaint_prompt_profile(complaint_category_key)
    except Exception as exc:  # pragma: no cover - 异常仅记录
        diagnostics.append(f"加载投诉类别模板失败，已回退默认模板：{exc}")
        profile = payment_get_complaint_prompt_profile(DEFAULT_COMPLAINT_CATEGORY_KEY)

    fallback_model = "glm-4.6v"

    def _build_model(model_id: str, *, streaming: bool, temperature: float):
        try:
            return build_chat_model(
                active_model_id=model_id,
                streaming=streaming,
                temperature=temperature,
            )
        except Exception as primary_exc:
            if model_id == fallback_model:
                raise
            print(
                f"支付处投诉报告生成：模型 {model_id} 初始化失败，回退至 {fallback_model}。错误: {primary_exc}"
            )
            return build_chat_model(
                active_model_id=fallback_model,
                streaming=streaming,
                temperature=temperature,
            )

    try:
        classifier_llm = _build_model(resolved_model, streaming=False, temperature=0.0)
    except Exception as exc:
        yield {
            "event": "assistant",
            "data": f"抱歉，初始化模型失败，无法生成报告：{exc}",
        }
        return

    end_step("材料解析与 Token 统计")
    start_step("识别用户指令")
    yield {"event": "progress", "data": "3/7 正在识别用户指令..."}
    directive_result = _classify_user_instruction(classifier_llm, user_query or "")

    directive_notes: List[str] = []
    if directive_result.is_instruction and directive_result.normalized_instruction:
        directive_notes.append(directive_result.normalized_instruction.strip())

    report_model_id = resolved_model
    if multimodal_assets and report_model_id != fallback_model:
        diagnostics.append(
            "检测到图片/扫描件材料，为确保识别准确自动切换至 glm-others.6v 生成报告。"
        )
        report_model_id = fallback_model

    try:
        report_llm = _build_model(report_model_id, streaming=True, temperature=0.0)
    except Exception as exc:
        yield {
            "event": "assistant",
            "data": f"抱歉，初始化报告生成模型失败：{exc}",
        }
        return

    prompt_context = PayComplaintReportPromptContext(
        complaint_summary=section_payloads["issue"]["text"],
        investigation_details=section_payloads["account"]["text"],
        communication_summary=section_payloads["communication"]["text"],
        other_material_insights=section_payloads["others"]["text"],
        user_directives=directive_notes,
        legal_reference_notes=profile.legal_reference_notes or DEFAULT_LEGAL_REFERENCES,
        metadata=dict(profile.metadata_overrides or {}),
        reference_examples=[example.as_reference_block() for example in profile.examples],
        system_suffix=profile.system_suffix,
        user_prompt_suffix=profile.user_prompt_suffix,
        category_key=profile.key,
        profile_label=profile.label,
        profile_version=profile.version,
        format_instructions=profile.format_instructions,
        category_prompt_instructions=profile.prompt_instructions,
        knowledge_context="",  # 第一阶段：空知识库上下文，生成草稿
    )

    prompt = build_complaint_report_prompt(prompt_context)
    prompt_value = prompt.invoke({})
    prompt_messages = prompt_value.to_messages()
    if not prompt_messages:
        yield {
            "event": "assistant",
            "data": "抱歉，构建报告提示词失败，未生成有效消息。",
        }
        return

    system_message = prompt_messages[0]
    if len(prompt_messages) > 1:
        base_human_message = prompt_messages[1]
    else:
        base_human_message = HumanMessage(
            content="请基于已提供的材料生成支付处投诉报告生成报告。"
        )

    base_content = base_human_message.content
    if isinstance(base_content, list):
        multimodal_content: List[Any] = list(base_content)
    else:
        multimodal_content = [{"type": "text", "text": str(base_content)}]

    for asset in multimodal_assets:
        multimodal_content.append(
            {
                "type": "image_url",
                "image_url": {
                    "url": asset["data_url"],
                    "detail": "auto",
                },
            }
        )

    human_message_with_media = HumanMessage(content=multimodal_content)

    end_step("识别用户指令")
    start_step("撰写投诉处理报告")
    yield {"event": "progress", "data": "4/7 正在撰写投诉处理报告..."}

    # 初始化变量
    import time
    response = None
    response_content = ""

    try:
        # 记录开始时间
        start_time = time.time()
        last_heartbeat_time = start_time
        heartbeat_interval = 30  # 30秒发送一次心跳

        # 使用流式调用模型生成报告
        for chunk in report_llm.stream([system_message, human_message_with_media]):
            # 收集内容
            chunk_content = getattr(chunk, "content", "")
            if chunk_content:
                response_content += str(chunk_content)

            # 检查是否需要发送心跳
            current_time = time.time()
            if current_time - last_heartbeat_time >= heartbeat_interval:
                elapsed = int(current_time - start_time)
                yield {"event": "heartbeat", "data": f"报告生成中...已运行{elapsed}秒"}
                last_heartbeat_time = current_time

        # 如果整个生成过程超过30秒，发送最终心跳
        total_elapsed = time.time() - start_time
        if total_elapsed >= 30:
            yield {"event": "heartbeat", "data": f"报告生成完成，耗时{int(total_elapsed)}秒"}

        # 创建response对象用于后续处理
        response = type('Response', (), {"content": response_content})()

    except Exception as exc:
        yield {
            "event": "assistant",
            "data": f"抱歉，生成报告时发生错误：{exc}",
        }
        return

    # 检查response是否成功创建
    if response is None:
        yield {
            "event": "assistant",
            "data": "抱歉，报告生成失败，未能创建响应对象",
        }
        return

    response_content = getattr(response, "content", "")
    if isinstance(response_content, list):
        raw_text = "".join(
            part.get("text", "")
            for part in response_content
            if isinstance(part, dict) and part.get("type") == "text"
        ).strip()
        if not raw_text:
            raw_text = str(response_content)
    else:
        raw_text = str(response_content)

    try:
        structured_payload = json.loads(raw_text)
    except json.JSONDecodeError as exc:
        fallback_section = ReportSection(
            title="自动生成的报告内容",
            paragraphs=[raw_text or "模型未返回可用内容。"],
        )
        structured_report = StructuredComplaintReport(
            title=ReportTitleBlock(),
            sections=[fallback_section],
            attachments=[],
            signature=ReportSignature(),
            authenticity=ReportAuthenticity(title="真实性承诺", paragraphs=[]),
        )
        diagnostics.append(f"模型输出非JSON，已采用兜底格式。原错误: {exc}")
    else:
        try:
            structured_report = StructuredComplaintReport.model_validate(structured_payload)
        except ValidationError as exc:
            fallback_section = ReportSection(
                title="自动生成的报告内容",
                paragraphs=[raw_text or "模型未返回可用内容。"],
            )
            structured_report = StructuredComplaintReport(
                title=ReportTitleBlock(),
                sections=[fallback_section],
                attachments=[],
                signature=ReportSignature(),
                authenticity=ReportAuthenticity(title="真实性承诺", paragraphs=[]),
            )
            diagnostics.append(f"结构化报告校验失败，已采用兜底格式。原错误: {exc}")

    # ========== 知识库检索步骤（在报告生成之后） ==========
    end_step("撰写投诉处理报告")
    start_step("检索内部知识库")
    yield {"event": "progress", "data": "5/7 正在检索内部知识库..."}

    knowledge_context = ""
    retrieval_stats = {
        "retrieval_success": False,
        "retrieval_docs_count": 0,
        "retrieval_sources": [],
        "retrieval_error": None,
        "relevance_filtered_count": 0,
        "confidence_threshold": 0.8,
    }

    try:
        # 基于已生成的报告草稿构建精确的检索查询
        query_parts = []
        exact_entities = []

        # 提取报告中的具体实体信息（人名、公司名、金额等）
        if hasattr(structured_report, 'title'):
            title_str = str(structured_report.title)
            if title_str and title_str != "ReportTitleBlock()":
                # 提取具体实体（精确匹配）
                entity_patterns = [
                    r'关于(.{2,8})的',  # 投诉人姓名或公司名（2-8字）
                    r'被举报人[:：]([^\s，。]{2,10})',  # 被举报人（2-10字）
                    r'投诉人[:：]([^\s，。]{2,10})',  # 投诉人（2-10字）
                    r'(公司|商户|银行|机构)([^\s，。]{2,15})',  # 机构名称
                ]
                for pattern in entity_patterns:
                    matches = re.findall(pattern, title_str)
                    for match in matches:
                        entity = match if isinstance(match, str) else match[1] if len(match) > 1 else match[0]
                        if entity and len(entity.strip()) > 0:
                            exact_entities.append(entity.strip())

        # 提取报告正文中的具体问题类型和处理结果
        if hasattr(structured_report, 'sections') and structured_report.sections:
            for section in structured_report.sections:
                section_text = str(section)

                # 提取具体的业务类型（避免泛化词）
                business_types = [
                    (r'(账户|银行卡|信用卡|储蓄卡|借记卡)', '账户相关'),
                    (r'(转账|汇款|取款|消费|支付|收款)', '交易类型'),
                    (r'(投诉|举报|申诉|咨询|建议)', '事项类型'),
                    (r'(盗刷|冒用|伪造|诈骗|套现)', '风险类型'),
                    (r'(拒付|退单|争议|纠纷)', '争议类型'),
                ]

                for pattern, category in business_types:
                    if re.search(pattern, section_text):
                        matched = re.search(pattern, section_text)
                        if matched:
                            query_parts.append(matched.group(1))  # 提取具体的匹配词，而非泛化词

                # 提取处理结果相关关键词
                if re.search(r'(已处理|处理完毕|已解决|未解决|待处理)', section_text):
                    query_parts.append("处理结果标准")

        # 构建精确查询（优先使用实体和具体词汇）
        precise_query = ""
        if exact_entities:
            # 优先使用实体作为查询
            precise_query = " ".join(exact_entities[:3])  # 使用前3个实体
        if query_parts:
            precise_query += " " + " ".join(query_parts[:5])  # 添加前5个具体词汇

        # 如果仍然没有构建到查询，使用投诉类别（避免默认泛化词）
        if not precise_query.strip() and complaint_category_key:
            precise_query = complaint_category_key

        # 最后的兜底查询（更精确）
        if not precise_query.strip():
            issue_summary = section_payloads.get("issue", {}).get("text", "")
            if issue_summary:
                # 从材料摘要中提取关键词，而不是直接使用全文
                keywords = re.findall(r'[\u4e00-\u9fa5]{2,4}', issue_summary[:200])  # 提取2-4字的关键词
                precise_query = " ".join(list(set(keywords))[:8])

        # 最终查询（绝对避免使用"法律法规"、"处理流程"等泛化词）
        retrieval_query = precise_query.strip() if precise_query.strip() else "投诉处理具体案例"

        print(f"基于报告草稿的精确知识库检索查询: {retrieval_query}")
        print(f"提取的实体信息: {exact_entities}")
        print(f"提取的具体词汇: {query_parts}")

        # 获取检索器
        core_components = get_core_components(active_model_id or "qwen3.5-397b-a17b")
        if core_components is None:
            raise Exception("知识库组件初始化失败")

        retriever = core_components.get("retriever")
        if not retriever:
            raise Exception("知识库检索器未找到")

        # 执行检索（获取更多文档以便筛选）
        print("正在执行知识库检索...")
        retrieved_docs = retriever.invoke(retrieval_query)
        print(f"知识库检索到 {len(retrieved_docs)} 篇相关文档（原始检索结果）。")

        # 后处理：标注来源
        for doc in retrieved_docs:
            tag_source(doc, "local")

        # 后处理：计算文档相关性分数并设置置信度阈值
        confidence_threshold = 0.8  # 置信度阈值

        def calculate_relevance_score(doc: Document, query: str) -> float:
            """计算文档与查询的相关性分数"""
            doc_text = doc.page_content.lower()
            query_lower = query.lower()

            # 1. 精确匹配加分
            exact_match_score = 0.0
            query_terms = query_lower.split()
            for term in query_terms:
                if term in doc_text:
                    exact_match_score += 0.2

            # 2. 实体匹配加分（更高权重）
            entity_score = 0.0
            for entity in exact_entities:
                if entity.lower() in doc_text:
                    entity_score += 0.25

            # 3. 主题相关性（避免泛化匹配）
            topic_keywords = ['投诉', '举报', '处理', '调查', '账户', '交易', '风险', '商户']
            topic_score = sum(0.1 for keyword in topic_keywords if keyword in doc_text)

            # 4. 文档长度适中性（过短可能信息不足）
            length_score = 0.1 if 100 <= len(doc_text) <= 5000 else 0.05

            # 综合分数（归一化到0-1）
            total_score = min(1.0, exact_match_score + entity_score + topic_score + length_score)
            return total_score

        # 计算所有文档的相关性分数
        docs_with_scores = []
        for doc in retrieved_docs:
            score = calculate_relevance_score(doc, retrieval_query)
            doc.metadata["relevance_score"] = score
            docs_with_scores.append((doc, score))

        # 按相关性分数排序
        docs_with_scores.sort(key=lambda x: x[1], reverse=True)

        # 应用置信度阈值过滤
        high_confidence_docs = [doc for doc, score in docs_with_scores if score >= confidence_threshold]
        low_confidence_count = len(retrieved_docs) - len(high_confidence_docs)
        print(f"应用置信度阈值 {confidence_threshold} 后，保留 {len(high_confidence_docs)} 篇高相关性文档，过滤掉 {low_confidence_count} 篇低相关性文档。")
        retrieval_stats["relevance_filtered_count"] = low_confidence_count

        # 去重（在高相关性文档中）
        unique_docs = deduplicate_documents(high_confidence_docs)
        print(f"去重后剩余 {len(unique_docs)} 篇高相关性文档。")

        # 智能截断策略（扩大字符限制，采用更智能的截断方式）
        max_chars = 15000  # 从8000增加到15000
        max_docs = 10  # 从15减少到10，确保质量优于数量

        # 按相关性排序后的智能截断
        final_docs = []
        total_chars = 0
        for doc in unique_docs[:max_docs]:
            doc_chars = len(doc.page_content)
            if total_chars + doc_chars <= max_chars:
                final_docs.append(doc)
                total_chars += doc_chars
            else:
                # 即使超长，也尝试添加截断后的内容
                remaining_chars = max_chars - total_chars
                if remaining_chars > 500:  # 至少保留500字符
                    from langchain_core.documents import Document as LangDocument
                    truncated_doc = LangDocument(
                        page_content=doc.page_content[:remaining_chars] + "\n[...文档内容已截断...]",
                        metadata=doc.metadata
                    )
                    final_docs.append(truncated_doc)
                    total_chars += remaining_chars
                break  # 超出限制后停止添加

        print(f"最终选定 {len(final_docs)} 篇高相关性文档作为知识库上下文，总字符数: {total_chars}。")

        # 格式化为报告可用的上下文
        if final_docs:
            knowledge_context = format_docs_with_metadata_for_context(final_docs)

            # 收集来源信息
            sources = []
            for doc in final_docs:
                metadata = doc.metadata
                source_display = metadata.get("source_display", "未知来源")
                relevance = metadata.get("relevance_score", 0.0)
                sources.append(f"{source_display} (相关性: {relevance:.2f})")

            retrieval_stats["retrieval_success"] = True
            retrieval_stats["retrieval_docs_count"] = len(final_docs)
            retrieval_stats["retrieval_sources"] = sources
        else:
            print("未检索到高相关性知识库文档（低于置信度阈值）。")
            retrieval_stats["retrieval_success"] = True
            retrieval_stats["retrieval_docs_count"] = 0

    except Exception as exc:
        print(f"知识库检索失败: {exc}")
        retrieval_stats["retrieval_success"] = False
        retrieval_stats["retrieval_error"] = str(exc)
        # 检索失败不影响报告生成，继续流程
        diagnostics.append(f"知识库检索失败，使用草稿报告：{exc}")

    print(f"知识库检索完成。检索结果: {retrieval_stats}")

    end_step("检索内部知识库")
    start_step("完善报告内容")
    # 如果检索成功且获取到知识库内容，则完善报告
    if retrieval_stats["retrieval_success"] and knowledge_context:
        yield {"event": "progress", "data": "6/7 正在完善报告内容..."}
        print("正在使用知识库内容完善报告...")

        try:
            # 获取原有报告的JSON表示，用于提供结构示例
            original_report_json = structured_report.model_dump()
            
            # 构建完善报告的提示词，明确要求JSON格式
            refine_prompt = f"""你是一名专业的举报报告生成报告编辑助手。请基于以下知识库内容，对原有的举报报告生成报告进行完善和补充。

## 知识库内容（已通过相关性评分筛选）：
{knowledge_context}

## 原有报告结构：
以下是原有报告的JSON结构，请保持相同结构：
{json.dumps(original_report_json, ensure_ascii=False, indent=2)}

## 【严格禁止幻觉 - 核心原则】
1. 【禁止编造事实】绝对禁止编造任何知识库中没有的事实、数据、姓名、金额、日期等信息
2. 【仅引用已提供内容】只能引用上述知识库内容中明确提到的信息，不得补充知识库之外的内容
3. 【保持原有核心事实】原有报告中的核心事实、调查结论、处理结果必须完整保留，不得更改
4. 【谨慎引用】引用知识库内容时，确保其与投诉事项直接相关且准确无误
5. 【宁可缺失不添】如果知识库内容与投诉事项不相关或不准确，请不要引用，保持原报告不变

## 完善要求：
1. 保留原有报告的核心结构和主要观点
2. 仅在知识库有明确支持的情况下，补充法律依据、处理流程等内容
3. 在报告的相应位置（如法律依据部分、处理建议部分）融入知识库内容
4. 确保完善后的报告逻辑清晰、内容准确
5. 保持与原有报告风格一致
6. 可以修改、补充或调整报告内容，但必须保持上述JSON结构
7. 【重要】如果知识库内容不足或不相关，优先保持原报告准确性，不得进行引用其他报告中的人名和数据进行攥写

## 返回格式：
请返回一个完整的JSON对象，其结构与上述原有报告结构完全相同，包含以下字段：
- title: 报告标题（包含company、subject、addressee等）
- sections: 报告章节列表，每个章节包含title、paragraphs、subsections、tables等
- attachments: 附件列表
- signature: 签名信息
- authenticity: 真实性承诺

【关键警告】请只返回纯净的JSON对象，不要包含任何其他文本、解释、注释或Markdown代码块标记（如```json或```）。"""

            # 使用模型完善报告
            refine_messages = [
                SystemMessage(content="""你是一名专业的投诉举报处理报告编辑助手。请严格遵循以下指令：

【绝对禁止 - 违规即失败】
1. 【禁止幻觉】严格禁止编造任何不存在的事实、数据、姓名、金额、日期等信息
2. 【事实优先】必须基于提供的投诉材料、调查结果和知识库内容，不得随意补充
3. 【谨慎引用】引用法律依据时，必须确保其与投诉事项相关且准确
4. 【保持一致】保持原有报告的核心事实和结论，不得改变调查结果
5. 【结构固定】严格按照提供的JSON结构输出，不得新增或删除字段

【输出要求】
1. 只返回JSON格式的完整报告
2. 不要添加任何额外的文本或解释
3. 确保JSON格式正确，可以直接被json.loads()解析
4. 不要使用Markdown代码块标记（```json或```）"""),
                HumanMessage(content=refine_prompt)
            ]

            try:
                refine_response = report_llm.invoke(refine_messages)
                refine_content = getattr(refine_response, "content", "")
                
                # 调试：打印接收到的内容前200字符
                content_preview = refine_content[:200] if refine_content else "空内容"
                print(f"完善报告接收到的内容预览: {content_preview}")
                
                # 清理可能的Markdown代码块标记
                cleaned_content = refine_content.strip()
                # 移除可能的```json```标记
                if cleaned_content.startswith("```json"):
                    cleaned_content = cleaned_content[7:]  # 移除```json
                if cleaned_content.startswith("```"):
                    cleaned_content = cleaned_content[3:]  # 移除```
                if cleaned_content.endswith("```"):
                    cleaned_content = cleaned_content[:-3]  # 移除```
                cleaned_content = cleaned_content.strip()
                
                # 检查内容是否为空
                if not cleaned_content:
                    print("完善报告返回内容为空，使用原报告")
                    diagnostics.append("知识库融合失败：模型返回空内容")
                    # 不直接返回，继续使用原报告生成Word文档
                
                try:
                    refined_payload = json.loads(cleaned_content)
                    refined_report = StructuredComplaintReport.model_validate(refined_payload)
                    # 替换原有的报告
                    structured_report = refined_report
                    print("报告完善成功，已应用知识库内容。")
                    diagnostics.append("已基于知识库内容完善报告。")
                except json.JSONDecodeError as json_exc:
                    # 如果是JSON解析错误，尝试查找可能的JSON部分
                    print(f"JSON解析失败: {json_exc}")
                    print(f"尝试解析的内容: {cleaned_content[:500] if cleaned_content else '空内容'}")
                    
                    # 尝试在内容中查找JSON对象
                    json_pattern = r'\{.*\}'  # 简单的JSON对象匹配
                    json_matches = re.findall(json_pattern, cleaned_content, re.DOTALL)
                    
                    if json_matches:
                        print(f"找到可能的JSON片段，尝试解析第一个")
                        try:
                            refined_payload = json.loads(json_matches[0])
                            refined_report = StructuredComplaintReport.model_validate(refined_payload)
                            structured_report = refined_report
                            print("从内容中提取JSON成功，已应用知识库内容。")
                            diagnostics.append("已基于知识库内容完善报告（从响应中提取JSON）。")
                        except Exception as extract_exc:
                            print(f"提取JSON解析失败: {extract_exc}")
                            diagnostics.append(f"知识库内容融合失败，保留原报告: JSON解析失败")
                    else:
                        diagnostics.append(f"知识库内容融合失败，保留原报告: JSON解析失败")
                except ValidationError as validation_exc:
                    print(f"完善报告结构验证失败: {validation_exc}")
                    diagnostics.append(f"知识库内容融合失败，保留原报告: 结构验证失败")
            except Exception as invoke_exc:
                print(f"完善报告调用失败，使用原报告: {invoke_exc}")
                diagnostics.append(f"知识库内容融合失败，保留原报告: 调用失败")

        except Exception as exc:
            print(f"完善报告时发生错误: {exc}")
            diagnostics.append(f"完善报告时发生错误，使用原报告: {exc}")
    else:
        print("未获取到有效的知识库内容，使用草稿报告。")
        if not retrieval_stats["retrieval_success"]:
            diagnostics.append("知识库检索失败，使用草稿报告。")
    # ========== 知识库检索步骤结束 ==========

    # 生成Word文档（使用符合公文格式的生成器）
    end_step("完善报告内容")
    start_step("生成 Word 文档")
    yield {"event": "progress", "data": "7/7 正在生成 Word 文档..."}
    word_path = None
    word_download_url = None
    try:
        word_path = generate_complaint_report_word(
            report_data=structured_report,
            session_id=session_id,
        )
        # 在 payment_complain_report_workflow.py 中修正如下逻辑（替换原片段4）
        if word_path and os.path.exists(word_path):
            if "temp_pay_complaint_reports" in word_path:

                word_download_url = f"/api/downloads-pay-complaints/{os.path.basename(word_path)}"
            print(f"支付处投诉报告 Word 已生成: {word_path}")
            end_step("生成 Word 文档")
            print_step_timings()
    except Exception as exc:
        print(f"生成投诉举报报告 Word 失败: {exc}")
        # Word生成失败不影响主流程，继续返回结果

    if word_download_url:
        assistant_message = (
            f"报告已生成，请下载 Word 文档查看完整内容：{word_download_url}"
        )
    else:
        assistant_message = "报告已生成，但暂未成功导出 Word 文档，请稍后重试或联系支持。"

    if diagnostics:
        diag_lines = "\n".join(
            f"{idx + 1}. {item}" for idx, item in enumerate(diagnostics)
        )
        assistant_message = (
            f"{assistant_message}\n\n材料处理提示：\n{diag_lines}"
        )

    yield {"event": "assistant", "data": assistant_message}

    meta = ComplaintReportMeta(
        session_id=session_id,
        directives_applied=directive_notes,
        materials=materials_model,
        material_counts=counts_model,
    ).model_dump()

    meta["structured_report"] = structured_report.model_dump()

    meta["directive_analysis"] = {
        "is_instruction": directive_result.is_instruction,
        "normalized_instruction": directive_result.normalized_instruction,
        "reason": directive_result.reason,
    }
    meta["section_inputs"] = {
        key: {
            "sources": payload["sources"],
            "diagnostics": payload.get("diagnostics", []),
        }
        for key, payload in section_payloads.items()
    }
    meta["elapsed_seconds"] = round(time.perf_counter() - started_at, 2)
    meta["chat_history_length"] = len(chat_history_list_dict or [])
    meta["requested_model"] = requested_model
    meta["classification_model"] = resolved_model
    meta["resolved_model"] = report_model_id
    meta["materials_processing_notes"] = diagnostics
    meta["complaint_category_key"] = profile.key
    meta["prompt_profile_label"] = profile.label
    meta["prompt_profile_version"] = profile.version
    meta["prompt_example_sources"] = profile.example_sources
    if word_path:
        meta["word_download_url"] = word_download_url
        meta["word_report_path"] = word_path

    # 新增：知识库检索统计信息
    meta["knowledge_retrieval_stats"] = retrieval_stats
    
    # 新增：材料Token统计信息
    meta["material_token_stats"] = material_token_stats

    # 清理meta数据中的无效Unicode字符
    def _clean_unicode_chars(obj):
        """递归清理对象中的无效Unicode字符"""
        if isinstance(obj, dict):
            return {k: _clean_unicode_chars(v) for k, v in obj.items()}
        elif isinstance(obj, list):
            return [_clean_unicode_chars(item) for item in obj]
        elif isinstance(obj, str):
            # 清理代理对字符和其他无效Unicode字符
            try:
                # 尝试正常编码，如果失败则清理
                obj.encode('utf-8')
                return obj
            except UnicodeEncodeError:
                # 清理无效字符
                cleaned = ''.join(
                    char for char in obj
                    if not (0xD800 <= ord(char) <= 0xDFFF)  # 代理对字符
                )
                # 清理其他可能导致问题的字符
                cleaned = cleaned.replace('\x00', '')  # 空字符
                cleaned = cleaned.replace('\u2028', '\\n')  # 行分隔符
                cleaned = cleaned.replace('\u2029', '\\n\\n')  # 段落分隔符
                return cleaned
        else:
            return obj

    # 清理meta数据
    cleaned_meta = _clean_unicode_chars(meta)

    yield {"event": "done", "data": json.dumps(cleaned_meta, ensure_ascii=False)}
