import os
from typing import Iterable, List, Optional

import httpx


class EmbeddingServiceError(Exception):
    """Raised when the internal embedding service cannot fulfil a request."""


class InternalEmbeddingClient:
    """Thin wrapper around the company's OpenAI-compatible embedding endpoint."""

    def __init__(self) -> None:
        base_url = os.getenv("INTERNAL_API_BASE_URL")
        api_key = os.getenv("INTERNAL_API_KEY")
        if not base_url or not api_key:
            raise EmbeddingServiceError(
                "缺少 INTERNAL_API_BASE_URL 或 INTERNAL_API_KEY 环境变量，无法调用内部 embedding 服务。"
            )

        self._endpoint = base_url.rstrip("/") + "/embeddings"
        self._headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        }
        self._model = os.getenv("INTERNAL_EMBEDDING_MODEL", "qwen3-embedding-8b")
        self._client = httpx.Client(timeout=httpx.Timeout(60.0, connect=10.0))

    def embed(self, texts: Iterable[str], batch_size: int = 16) -> List[List[float]]:
        """Embed a collection of texts. Returns one embedding per input string."""

        items = list(texts)
        if not items:
            return []

        embeddings: List[List[float]] = []
        for start in range(0, len(items), batch_size):
            chunk = items[start : start + batch_size]
            payload = {
                "model": self._model,
                "input": chunk,
                "encoding_format": "float",
            }
            response = self._client.post(self._endpoint, json=payload, headers=self._headers)
            if response.status_code != 200:
                raise EmbeddingServiceError(
                    f"Embedding API 调用失败 (HTTP {response.status_code}): {response.text}"
                )

            data = response.json().get("data")
            if not isinstance(data, list):
                raise EmbeddingServiceError("Embedding API 返回数据格式不正确。")

            for item in data:
                vector = item.get("embedding")
                if not isinstance(vector, list):
                    raise EmbeddingServiceError("Embedding API 返回的向量缺失或格式错误。")
                embeddings.append([float(v) for v in vector])

        return embeddings

    def embed_single(self, text: str) -> Optional[List[float]]:
        result = self.embed([text])
        return result[0] if result else None


_client_instance: Optional[InternalEmbeddingClient] = None


def get_internal_embedding_client() -> InternalEmbeddingClient:
    global _client_instance
    if _client_instance is None:
        _client_instance = InternalEmbeddingClient()
    return _client_instance

