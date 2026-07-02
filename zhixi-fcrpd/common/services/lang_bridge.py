"""Utilities for preparing cross-language Wikidata queries.

This module keeps the detection and translation logic in one place so the
workflows can stay slim.  The translation bridge is intentionally light-weight:
we only detect obvious Chinese input and optionally translate it to English
using the configured LLM.  The translation step is guarded by environment
switches and short timeouts so retrieval latency stays predictable.
"""

from __future__ import annotations

import asyncio
import os
import re
from dataclasses import dataclass
from typing import Optional, Sequence

from common.langchain_compat import ChatPromptTemplate, StrOutputParser
from langchain_core.language_models.base import BaseLanguageModel

_CJK_PATTERN = re.compile(r"[\u4e00-\u9fff]")


def detect_query_language(query: str) -> str:
    """Naive language detector focused on distinguishing Chinese input."""
    if _CJK_PATTERN.search(query):
        return "zh"
    return "en"


@dataclass(frozen=True)
class TranslationPlan:
    """Result returned by :func:`prepare_translation_bridge`."""

    detected_language: str
    translated_text: Optional[str]
    effective_langs: Sequence[str]
    use_all_bucket: bool


async def _translate_to_english(
    query: str,
    llm: BaseLanguageModel,
    timeout: float,
) -> Optional[str]:
    """Translate the query into concise English using the configured LLM."""
    prompt = ChatPromptTemplate.from_messages(
        [
            (
                "system",
                "You are a terse translation engine. "
                "Translate the user's query into concise English suitable for search. "
                "Return only the translated text without explanations.",
            ),
            ("user", "{text}"),
        ]
    )
    chain = prompt | llm | StrOutputParser()

    try:
        return await asyncio.wait_for(chain.ainvoke({"text": query}), timeout=timeout)
    except asyncio.TimeoutError:
        print(f"[lang_bridge] Translation timeout after {timeout}s, using original query")
        return None
    except Exception as exc:  # pragma: no cover - defensive logging
        print(f"[lang_bridge] Translation failed ({type(exc).__name__}): {exc}")
        return None


async def prepare_translation_bridge(
    query: str,
    llm: Optional[BaseLanguageModel],
    langs_default: Sequence[str],
    use_all_bucket: bool,
) -> TranslationPlan:
    """Decide how Wikidata should be queried for the user input."""

    detected_language = detect_query_language(query)

    enable_bridge = os.getenv("WIKIDATA_ENABLE_TRANSLATION_BRIDGE", "true").lower() == "true"
    translation_timeout = float(os.getenv("WIKIDATA_TRANSLATION_TIMEOUT_SEC", "others.0"))

    translated_text: Optional[str] = None
    if (
        enable_bridge
        and detected_language == "zh"
        and llm is not None
    ):
        candidate = await _translate_to_english(query, llm, translation_timeout)
        if candidate:
            cleaned = candidate.strip()
            cleaned = cleaned.replace("\n", " ")
            cleaned = re.sub(r"\s+", " ", cleaned)
            if cleaned.endswith((".", "?", "!")):
                cleaned = cleaned[:-1].strip()
            if len(cleaned) <= 120 and not re.search(r"[•\-\*]|(\d+\.)|[（）()]", cleaned):
                translated_text = cleaned

    lang_candidates: List[str] = []
    for lang in langs_default:
        if lang and lang.lower() != "all" and lang not in lang_candidates:
            lang_candidates.append(lang)
    if detected_language and detected_language not in ("en", "all"):
        if detected_language not in lang_candidates:
            lang_candidates.append(detected_language)

    effective_langs = tuple(lang_candidates)

    return TranslationPlan(
        detected_language=detected_language,
        translated_text=translated_text,
        effective_langs=effective_langs,
        use_all_bucket=use_all_bucket,
    )


def pick_text_for_lang(
    lang_code: str,
    original_query: str,
    translation_plan: TranslationPlan,
) -> str:
    """Choose the best query string for a given language bucket."""
    if translation_plan.translated_text and lang_code.lower().startswith("en"):
        return translation_plan.translated_text
    return original_query
