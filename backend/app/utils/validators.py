from typing import Set
from fastapi import HTTPException, UploadFile
from app.config.settings import get_settings

ALLOWED_IMAGE_TYPES: Set[str] = {
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
    "image/gif",
    "image/bmp",
}

ALLOWED_DOCUMENT_TYPES: Set[str] = ALLOWED_IMAGE_TYPES | {
    "application/pdf",
}

ALLOWED_AUDIO_TYPES: Set[str] = {
    "audio/webm",
    "audio/wav",
    "audio/wave",
    "audio/x-wav",
    "audio/mpeg",
    "audio/mp3",
    "audio/mp4",
    "audio/m4a",
    "audio/ogg",
    "audio/flac",
}


async def validate_upload(
    file: UploadFile,
    allowed_types: Set[str],
    kind_label: str = "file",
) -> bytes:
    """Validate uploaded file MIME type and size, returning raw bytes."""
    settings = get_settings()
    content_type = (file.content_type or "").lower().split(";")[0].strip()

    # Fallback check by extension when browsers omit/generalize content_type
    filename = (file.filename or "").lower()
    if content_type in ("", "application/octet-stream"):
        if filename.endswith((".jpg", ".jpeg")):
            content_type = "image/jpeg"
        elif filename.endswith(".png"):
            content_type = "image/png"
        elif filename.endswith(".webp"):
            content_type = "image/webp"
        elif filename.endswith(".pdf"):
            content_type = "application/pdf"
        elif filename.endswith(".wav"):
            content_type = "audio/wav"
        elif filename.endswith(".mp3"):
            content_type = "audio/mpeg"
        elif filename.endswith(".webm"):
            content_type = "audio/webm"
        elif filename.endswith(".m4a"):
            content_type = "audio/m4a"
        elif filename.endswith(".ogg"):
            content_type = "audio/ogg"

    if content_type not in allowed_types:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Unsupported {kind_label} type '{content_type or 'unknown'}'. "
                f"Allowed types: {', '.join(sorted(allowed_types))}"
            ),
        )

    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail=f"Uploaded {kind_label} is empty.")

    if len(data) > settings.max_upload_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"Uploaded {kind_label} exceeds the {settings.max_upload_size_mb} MB limit.",
        )

    return data
