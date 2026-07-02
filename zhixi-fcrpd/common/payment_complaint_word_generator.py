# common/payment_complaint_word_generator.py

"""Structured Word generator for payment complaint reports."""

import os
import re
from datetime import datetime
from typing import List, Optional

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING
from docx.oxml.ns import qn
from docx.shared import Cm, Pt

from common.types import (
    StructuredComplaintReport,
    ReportSection,
    ReportSubSection,
    ReportTable,
)

TITLE_FONT = "黑体"
TITLE_FALLBACK_FONT = "黑体"
ADDITIONAL_TITLE_FONT = "仿宋"
LEVEL1_FONT = "黑体"
LEVEL2_FONT = "仿宋"
BODY_FONT = "仿宋"
QUOTE_FONT = "仿宋"
LINE_SPACING_PT = Pt(28)
FIRST_LINE_CHARS = 2  # 2字符首行缩进
CHAR_WIDTH_CM = 0.74  # 约等于一个中文字符宽度


def _set_chinese_font(run, font_name: str = "宋体", font_size: Optional[Pt] = None):
    """设置中文字体（同时设置东亚字体和西文字体）"""
    run.font.name = font_name
    run._element.rPr.rFonts.set(qn("w:eastAsia"), font_name)
    if font_size:
        run.font.size = font_size


def _clean_text_for_docx(text: str) -> str:
    """清理文本中的无效字符，防止Word文档生成失败"""
    if not text:
        return text

    # 清理代理对字符和其他无效Unicode字符
    cleaned = ''.join(
        char for char in text
        if not (0xD800 <= ord(char) <= 0xDFFF)  # 代理对字符
    )

    # 清理其他可能导致问题的字符
    cleaned = cleaned.replace('\x00', '')  # 空字符
    cleaned = cleaned.replace('\u2028', '\\n')  # 行分隔符
    cleaned = cleaned.replace('\u2029', '\\n\\n')  # 段落分隔符

    return cleaned


def _add_styled_paragraph(doc, text: str, style_config: dict):
    """添加带样式的段落"""
    para = doc.add_paragraph()

    # 清理文本中的无效字符
    cleaned_text = _clean_text_for_docx(text)
    run = para.add_run(cleaned_text)

    # 字体设置
    _set_chinese_font(
        run,
        font_name=style_config.get("font_name", "宋体"),
        font_size=style_config.get("font_size"),
    )

    # 加粗
    if style_config.get("bold"):
        run.bold = True

    # 段落对齐
    alignment = style_config.get("alignment")
    if alignment == "center":
        para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    elif alignment == "right":
        para.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    elif alignment == "left":
        para.alignment = WD_ALIGN_PARAGRAPH.LEFT
    else:
        para.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY  # 两端对齐

    spacing = style_config.get("line_spacing", LINE_SPACING_PT)
    para.paragraph_format.line_spacing_rule = WD_LINE_SPACING.EXACTLY
    para.paragraph_format.line_spacing = spacing

    if style_config.get("first_line_chars") is not None:
        para.paragraph_format.first_line_indent = Cm(
            CHAR_WIDTH_CM * style_config["first_line_chars"]
        )
    elif style_config.get("first_line_indent") is not None:
        para.paragraph_format.first_line_indent = Cm(style_config["first_line_indent"])
    else:
        para.paragraph_format.first_line_indent = Cm(0)

    para.paragraph_format.space_before = style_config.get("space_before", Pt(0))
    para.paragraph_format.space_after = style_config.get("space_after", Pt(0))

    if style_config.get("right_indent") is not None:
        para.paragraph_format.right_indent = Cm(style_config["right_indent"])

    if style_config.get("left_indent") is not None:
        para.paragraph_format.left_indent = Cm(style_config["left_indent"])

    return para


def _add_section_title(doc: Document, title: str, level: int = 1):
    if level == 1:
        style = {
            "font_name": LEVEL1_FONT,
            "font_size": Pt(16),
            "bold": True,
            "alignment": "left",
            "space_before": Pt(8),
        }
    else:
        style = {
            "font_name": LEVEL2_FONT,
            "font_size": Pt(16),
            "bold": True,
            "alignment": "left",
        }
    _add_styled_paragraph(doc, title, style)


def _add_body_paragraph(doc: Document, text: str):
    _add_styled_paragraph(
        doc,
        text,
        {
            "font_name": BODY_FONT,
            "font_size": Pt(16),
            "alignment": "justify",
            "first_line_chars": FIRST_LINE_CHARS,
        },
    )


def _add_quote_paragraph(doc: Document, text: str):
    _add_styled_paragraph(
        doc,
        text,
        {
            "font_name": QUOTE_FONT,
            "font_size": Pt(16),
            "alignment": "justify",
            "first_line_chars": 0,
            "left_indent": CHAR_WIDTH_CM * 2,
        },
    )


def _add_table(doc: Document, table: ReportTable):
    # 将表格转为文字描述
    text_lines = []
    
    # 添加表格标题（如果有）
    if table.title:
        text_lines.append(f"{table.title}：")
    
    # 处理表头和数据行
    headers = table.headers or []
    rows = table.rows or []
    
    if headers:
        # 有表头的情况：将每行数据与表头对应
        for row_idx, row in enumerate(rows, start=1):
            row_text_parts = []
            for col_idx in range(len(headers)):
                if col_idx < len(row):
                    value = row[col_idx]
                    if value:  # 只输出非空值
                        header = headers[col_idx]
                        row_text_parts.append(f"{header}：{value}")
            
            if row_text_parts:
                if len(rows) > 1:
                    text_lines.append(f"第{row_idx}条记录：{'; '.join(row_text_parts)}")
                else:
                    text_lines.append(f"记录内容：{'; '.join(row_text_parts)}")
    else:
        # 没有表头的情况：直接输出行数据
        for row_idx, row in enumerate(rows, start=1):
            row_values = [str(cell) for cell in row if str(cell).strip()]
            if row_values:
                if len(rows) > 1:
                    text_lines.append(f"第{row_idx}条：{', '.join(row_values)}")
                else:
                    text_lines.append(f"内容：{', '.join(row_values)}")
    
    # 如果没有数据，添加提示
    if not text_lines:
        text_lines.append("（无表格数据）")
    
    # 将文字描述添加到文档中
    for line in text_lines:
        _add_body_paragraph(doc, line)


def _render_subsection(doc: Document, subsection: ReportSubSection):
    if subsection.title:
        _add_section_title(doc, subsection.title, level=2)
    for para in subsection.paragraphs:
        _add_body_paragraph(doc, para)
    for table in subsection.tables:
        _add_table(doc, table)


def _render_section(doc: Document, section: ReportSection):
    _add_section_title(doc, section.title, level=1)
    for para in section.paragraphs:
        _add_body_paragraph(doc, para)
    for table in section.tables:
        _add_table(doc, table)
    for subsection in section.subsections:
        _render_subsection(doc, subsection)


def generate_complaint_report_word(
        report_data: StructuredComplaintReport,
        session_id: str,
        output_dir: str = "temp_pay_complaint_reports",
) -> str:
    """Render the structured complaint report into a Word document."""
    # 确保输出目录存在
    os.makedirs(output_dir, exist_ok=True)

    # 生成文件名
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    # 清理 session_id 中的特殊字符，确保文件名合法
    safe_session_id = re.sub(r'[\/\\:*?"<>|]', '_', session_id)
    filename = f"pay_complaint_report_{safe_session_id}_{timestamp}.docx"
    output_path = os.path.join(output_dir, filename)

    doc = Document()

    section = doc.sections[0]
    section.page_height = Cm(29.7)
    section.page_width = Cm(21.0)
    section.top_margin = Cm(3.7)
    section.bottom_margin = Cm(3.5)
    section.left_margin = Cm(2.8)
    section.right_margin = Cm(2.6)

    title_block = report_data.title
    _add_styled_paragraph(
        doc,
        title_block.company,
        {
            "font_name": TITLE_FONT,
            "font_size": Pt(22),
            "bold": True,
            "alignment": "center",
        },
    )
    _add_styled_paragraph(
        doc,
        title_block.subject,
        {
            "font_name": TITLE_FONT,
            "font_size": Pt(22),
            "bold": True,
            "alignment": "center",
            "space_after": Pt(12),
        },
    )

    _add_styled_paragraph(
        doc,
        title_block.addressee,
        {
            "font_name": ADDITIONAL_TITLE_FONT,
            "font_size": Pt(16),
            "alignment": "left",
            "space_after": Pt(12),
        },
    )

    if title_block.preface:
        _add_body_paragraph(doc, title_block.preface)

    for section in report_data.sections:
        _render_section(doc, section)

    if report_data.attachments:
        doc.add_paragraph()
        first_item = report_data.attachments[0]
        if first_item.startswith("附件"):
            _add_body_paragraph(doc, first_item)
            for line in report_data.attachments[1:]:
                _add_body_paragraph(doc, line)
        else:
            _add_body_paragraph(doc, "附件：")
            for line in report_data.attachments:
                _add_body_paragraph(doc, line)

    doc.add_paragraph()

    _add_styled_paragraph(
        doc,
        report_data.signature.company,
        {
            "font_name": BODY_FONT,
            "font_size": Pt(16),
            "alignment": "right",
            "right_indent": 0.8,
        },
    )

    date_text = report_data.signature.date or datetime.now().strftime("%Y年%m月%d日")
    _add_styled_paragraph(
        doc,
        date_text,
        {
            "font_name": BODY_FONT,
            "font_size": Pt(16),
            "alignment": "right",
            "right_indent": 0.8,
        },
    )

    if report_data.authenticity:
        doc.add_page_break()

        _add_styled_paragraph(
            doc,
            "附件：",
            {
                "font_name": BODY_FONT,
                "font_size": Pt(16),
                "alignment": "left",
                "first_line_chars": 0,
                "space_after": Pt(20),
            },
        )

        _add_styled_paragraph(
            doc,
            report_data.authenticity.title or "真实性承诺",
            {
                "font_name": TITLE_FONT,
                "font_size": Pt(22),
                "bold": True,
                "alignment": "center",
                "space_before": Pt(20),
                "space_after": Pt(30),
            },
        )

        commitment_paragraphs = [
            "我公司郑重承诺：",
            "上述报告内容及附件信息均真实、有效、完整，能够如实反映所调查业务的实际情况，不存在漏报、虚报、瞒报或捏造有关事实的行为。",
            "如违反上述承诺，我公司愿意承担相关法律责任。",
        ]

        for para_text in commitment_paragraphs:
            _add_styled_paragraph(
                doc,
                para_text,
                {
                    "font_name": BODY_FONT,
                    "font_size": Pt(16),
                    "alignment": "justify",
                    "first_line_chars": 2,
                    "line_spacing": Pt(28),
                },
            )

        doc.add_paragraph()
        doc.add_paragraph()
        doc.add_paragraph()

        _add_styled_paragraph(
            doc,
            report_data.signature.company,
            {
                "font_name": BODY_FONT,
                "font_size": Pt(16),
                "alignment": "right",
                "right_indent": 2,
            },
        )

        date_text = report_data.signature.date or datetime.now().strftime("%Y年%m月%d日")
        _add_styled_paragraph(
            doc,
            date_text,
            {
                "font_name": BODY_FONT,
                "font_size": Pt(16),
                "alignment": "right",
                "right_indent": 2,
            },
        )

    # 保存文档
    doc.save(output_path)

    return output_path


if __name__ == "__main__":
    # 测试代码
    test_report = """
一、投诉内容及争议焦点

用户反映在使用支付服务过程中遇到问题...

二、调查结果

经调查核实，该投诉事项涉及...

三、处理依据

根据《支付服务管理办法》第XX条...

四、客服沟通处理情况

客服团队已于XX日与用户沟通...
    """

    output = generate_complaint_report_word(
        test_report, "test_session_123"
    )
    print(f"生成的Word文档: {output}")
