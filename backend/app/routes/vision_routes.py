import uuid
from typing import Optional
from fastapi import APIRouter, File, Form, UploadFile
from app.database.mongodb import db_manager
from app.models.schemas import CurrencyResponse, ImageAnalysisResponse, UploadResponse, utc_now_iso
from app.services.conversation_service import conversation_service
from app.services.currency_service import currency_service
from app.services.image_service import image_service
from app.services.ocr_service import ocr_service
from app.services.vision_service import vision_service
from app.utils.validators import ALLOWED_DOCUMENT_TYPES, ALLOWED_IMAGE_TYPES, validate_upload

router = APIRouter(tags=["Vision & Upload"])


@router.post("/upload", response_model=UploadResponse)
async def upload_file(
    file: UploadFile = File(...),
    user_id: str = Form(default="default-user"),
):
    raw_bytes = await validate_upload(file, ALLOWED_DOCUMENT_TYPES, kind_label="file")
    filename = file.filename or "uploaded_file"
    content_type = (file.content_type or "application/octet-stream").lower()
    file_id = str(uuid.uuid4())

    is_pdf = content_type == "application/pdf" or filename.lower().endswith(".pdf")
    preview_data_url: Optional[str] = None
    extracted_text: Optional[str] = None

    if is_pdf:
        kind = "pdf"
        extracted_text = ocr_service.extract_text_from_pdf(raw_bytes)
    else:
        kind = "image"
        _, preview_data_url, _ = image_service.process_image(raw_bytes)

    record = {
        "file_id": file_id,
        "user_id": user_id,
        "filename": filename,
        "content_type": content_type,
        "size_bytes": len(raw_bytes),
        "kind": kind,
        "timestamp": utc_now_iso(),
    }
    await db_manager.upsert("uploads", "file_id", record)

    return UploadResponse(
        file_id=file_id,
        filename=filename,
        content_type=content_type,
        size_bytes=len(raw_bytes),
        kind=kind,
        preview_data_url=preview_data_url,
        extracted_text=extracted_text,
    )


@router.post("/analyze-image", response_model=ImageAnalysisResponse)
async def analyze_image(
    file: UploadFile = File(...),
    language: str = Form(default="en"),
    prompt_hint: str = Form(default=""),
    user_id: str = Form(default="default-user"),
):
    raw_bytes = await validate_upload(file, ALLOWED_IMAGE_TYPES, kind_label="image")
    filename = file.filename or "camera_capture.jpg"
    _, data_url, thumb_url = image_service.process_image(raw_bytes)

    analysis = await vision_service.analyze_image(
        image_data_url=data_url,
        language=language,
        prompt_hint=prompt_hint,
    )

    image_id = str(uuid.uuid4())
    now = utc_now_iso()

    conversation_id = await conversation_service.start_image_conversation(
        user_id=user_id,
        image_id=image_id,
        filename=filename,
        description=analysis["description"],
    )

    image_doc = {
        "image_id": image_id,
        "user_id": user_id,
        "filename": filename,
        "image_reference": thumb_url,
        "image_data_url": data_url,
        "ai_description": analysis["description"],
        "detected_objects": analysis["detected_objects"],
        "conversation_id": conversation_id,
        "timestamp": now,
    }
    await db_manager.upsert("analyzed_images", "image_id", image_doc)

    return ImageAnalysisResponse(
        image_id=image_id,
        conversation_id=conversation_id,
        filename=filename,
        description=analysis["description"],
        detected_objects=analysis["detected_objects"],
        model=analysis["model"],
        timestamp=now,
    )


@router.post("/currency-reader", response_model=CurrencyResponse)
async def read_currency(
    file: UploadFile = File(...),
    language: str = Form(default="en"),
):
    raw_bytes = await validate_upload(file, ALLOWED_IMAGE_TYPES, kind_label="image")
    _, data_url, _ = image_service.process_image(raw_bytes)
    result = await currency_service.identify_currency(image_data_url=data_url, language=language)
    return CurrencyResponse(**result)
