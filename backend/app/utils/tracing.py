from contextlib import contextmanager
from typing import Any, Dict, Optional
from app.config.settings import get_settings

try:
    from langfuse import Langfuse  # type: ignore
except ImportError:
    Langfuse = None


class TracingService:
    """Optional Langfuse LLM tracing wrapper that degrades gracefully when unconfigured."""

    def __init__(self) -> None:
        settings = get_settings()
        self._client = None
        if (
            Langfuse is not None
            and settings.langfuse_public_key
            and settings.langfuse_secret_key
        ):
            try:
                self._client = Langfuse(
                    public_key=settings.langfuse_public_key,
                    secret_key=settings.langfuse_secret_key,
                    host=settings.langfuse_host,
                )
            except Exception:
                self._client = None

    @property
    def enabled(self) -> bool:
        return self._client is not None

    @contextmanager
    def trace_llm(self, name: str, metadata: Optional[Dict[str, Any]] = None):
        trace = None
        if self._client is not None:
            try:
                trace = self._client.trace(name=name, metadata=metadata or {})
            except Exception:
                trace = None
        try:
            yield trace
        finally:
            if self._client is not None:
                try:
                    self._client.flush()
                except Exception:
                    pass


tracing = TracingService()
