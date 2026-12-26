import asyncio
import base64
import json
import logging
import re
from typing import Any, Dict, List, Optional, Union
from fastapi import HTTPException
from google import genai
from google.genai import errors, types
from app.config.settings import get_settings

logger = logging.getLogger("visionmate.gemini")
FALLBACK_GEMINI_MODEL = "gemini-3.5-flash-lite"


def get_gemini_client() -> genai.Client:
    """Create a centralized Google Gen AI client using backend environment configuration."""
    settings = get_settings()
    if not settings.gemini_configured:
        raise HTTPException(
            status_code=503,
            detail=(
                "Gemini API key is not configured. Please set GEMINI_API_KEY in "
                "backend/.env to enable AI vision, chat, and document features."
            ),
        )
    return genai.Client(api_key=settings.gemini_api_key)


def extract_json_block(text: str) -> Optional[Dict[str, Any]]:
    """Extract JSON object from LLM output, handling markdown code fences."""
    cleaned = text.strip()
    fence_match = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", cleaned, re.DOTALL)
    if fence_match:
        cleaned = fence_match.group(1)
    else:
        brace_match = re.search(r"\{.*\}", cleaned, re.DOTALL)
        if brace_match:
            cleaned = brace_match.group(0)
    try:
        return json.loads(cleaned)
    except Exception:
        return None


def image_data_url_to_part(image_data_url: str) -> types.Part:
    """Convert a base64 data URL (e.g. data:image/jpeg;base64,...) into a Gemini Part."""
    match = re.match(r"^data:([^;]+);base64,(.+)$", (image_data_url or "").strip(), re.DOTALL)
    if not match:
        raise HTTPException(status_code=400, detail="Invalid image data format.")
    mime_type = match.group(1).strip() or "image/jpeg"
    try:
        raw_bytes = base64.b64decode(match.group(2))
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Could not decode image data.") from exc
    return types.Part.from_bytes(data=raw_bytes, mime_type=mime_type)


def build_chat_contents(
    question: str,
    history: List[Dict[str, str]],
    image_data_url: Optional[str] = None,
) -> List[types.Content]:
    """Convert VisionMate conversation history and current turn into Gemini Content objects."""
    contents: List[types.Content] = []
    for msg in history[-12:]:
        role = msg.get("role", "user")
        text = (msg.get("content") or "").strip()
        if not text:
            continue
        gemini_role = "model" if role == "assistant" else "user"
        contents.append(
            types.Content(
                role=gemini_role,
                parts=[types.Part.from_text(text=text)],
            )
        )

    user_parts: List[types.Part] = [types.Part.from_text(text=question)]
    if image_data_url:
        user_parts.append(image_data_url_to_part(image_data_url))

    contents.append(types.Content(role="user", parts=user_parts))
    return contents


def _map_gemini_error(exc: Exception, service_label: str) -> HTTPException:
    """Map Gemini SDK/network errors to safe HTTPExceptions without exposing sensitive details."""
    if isinstance(exc, HTTPException):
        return exc
    if isinstance(exc, errors.APIError):
        code = getattr(exc, "code", None)
        msg = (getattr(exc, "message", "") or "").lower()
        if code in (401, 403) or "api key not valid" in msg or "api_key_invalid" in msg:
            return HTTPException(
                status_code=503,
                detail="Invalid Gemini API credentials. Please verify GEMINI_API_KEY in backend/.env.",
            )
        if code == 404 or "not found" in msg or "not supported" in msg:
            return HTTPException(
                status_code=502,
                detail="The configured Gemini model is unavailable. Please check GEMINI_MODEL in backend/.env.",
            )
        if code == 429 or "quota" in msg or "resource_exhausted" in msg:
            return HTTPException(
                status_code=429,
                detail="Gemini API quota or rate limit exceeded. Please try again shortly.",
            )
        if code == 400:
            return HTTPException(
                status_code=400,
                detail=f"{service_label} request could not be processed by Gemini.",
            )
        return HTTPException(
            status_code=502,
            detail=f"{service_label} service is temporarily unavailable. Please try again.",
        )
    return HTTPException(
        status_code=502,
        detail=f"{service_label} failed due to a network or AI service error. Please try again.",
    )


async def generate_gemini_text(
    *,
    contents: Union[str, List[Any]],
    system_instruction: str,
    temperature: float = 0.3,
    max_output_tokens: int = 1200,
    service_label: str = "AI service",
    model: Optional[str] = None,
    timeout_seconds: float = 45.0,
) -> str:
    """Execute an async Gemini generate_content request with timeout and model fallback."""
    settings = get_settings()
    client = get_gemini_client()
    target_model = model or settings.gemini_model

    config = types.GenerateContentConfig(
        system_instruction=system_instruction,
        temperature=temperature,
        max_output_tokens=max_output_tokens,
    )

    try:
        response = await asyncio.wait_for(
            client.aio.models.generate_content(
                model=target_model,
                contents=contents,
                config=config,
            ),
            timeout=timeout_seconds,
        )
        return (response.text or "").strip()
    except asyncio.TimeoutError as exc:
        logger.warning("%s timed out on model %s after %.0fs", service_label, target_model, timeout_seconds)
        raise HTTPException(
            status_code=504,
            detail=f"{service_label} timed out. Please try again.",
        ) from exc
    except errors.APIError as exc:
        code = getattr(exc, "code", None)
        logger.warning("%s Gemini APIError (code=%s, model=%s)", service_label, code, target_model)
        if code == 404 and target_model != FALLBACK_GEMINI_MODEL:
            try:
                response = await asyncio.wait_for(
                    client.aio.models.generate_content(
                        model=FALLBACK_GEMINI_MODEL,
                        contents=contents,
                        config=config,
                    ),
                    timeout=timeout_seconds,
                )
                return (response.text or "").strip()
            except Exception as fallback_exc:
                raise _map_gemini_error(fallback_exc, service_label) from fallback_exc
        raise _map_gemini_error(exc, service_label) from exc
    except Exception as exc:
        logger.warning("%s unexpected error (%s)", service_label, type(exc).__name__)
        raise _map_gemini_error(exc, service_label) from exc
