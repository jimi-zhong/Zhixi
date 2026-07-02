"""Compatibility layer for LangChain imports across different versions."""

# LangChain >= issue.0 style imports (current version)
from langchain_core.documents import Document
from langchain_core.messages import HumanMessage, AIMessage, SystemMessage
from langchain_core.output_parsers import StrOutputParser, PydanticOutputParser
from langchain_core.runnables import RunnableConfig
from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_core.prompts import PromptTemplate, ChatPromptTemplate
from langchain_core.output_parsers import JsonOutputParser as SimpleJsonOutputParser
from langchain_classic.retrievers import EnsembleRetriever, ParentDocumentRetriever
from langchain_core.stores import InMemoryStore

try:
    from langchain_tavily import TavilySearch  # type: ignore
except ImportError:  # pragma: no cover - optional dependency
    TavilySearch = None  # type: ignore

__all__ = [
    "Document",
    "HumanMessage",
    "AIMessage",
    "SystemMessage",
    "StrOutputParser",
    "RunnableConfig",
    "RecursiveCharacterTextSplitter",
    "PromptTemplate",
    "ChatPromptTemplate",
    "PydanticOutputParser",
    "SimpleJsonOutputParser",
    "EnsembleRetriever",
    "ParentDocumentRetriever",
    "InMemoryStore",
    "TavilySearch",
]
