import uuid
from fastapi import APIRouter, File, Form, Query, UploadFile
from app.database.mongodb import db_manager
from app.models.schemas import (
    HandwritingResponse,
    ImportantInfo,
    OCRResponse,
    SummarizeRequest,
    SummarizeResponse,
    utc_now_iso,
)
from app.services.image_service import image_service
from app.services.ocr_service import ocr_service
from app.services.summarization_service import summarization_service
from app.services.vector_service import vector_service
from app.utils.validators import ALLOWED_DOCUMENT_TYPES, ALLOWED_IMAGE_TYPES, validate_upload

router = APIRouter(tags=["OCR & Documents"])


@router.post("/ocr", response_model=OCRResponse)
async def extract_ocr(
    file: UploadFile = File(...),
    language: str = Form(default="en"),
    explain: bool = Form(default=True),
    user_id: str = Form(default="default-user"),
):
    raw_bytes = await validate_upload(file, ALLOWED_DOCUMENT_TYPES, kind_label="document")
    filename = file.filename or "document"
    content_type = (file.content_type or "").lower()
    is_pdf = content_type == "application/pdf" or filename.lower().endswith(".pdf")

    if is_pdf:
        extracted_text = ocr_service.extract_text_from_pdf(raw_bytes)
        engine = "pypdf"
    else:
        processed_bytes, data_url, _ = image_service.process_image(raw_bytes)
        ocr_res = await ocr_service.extract_text_from_image(
            image_bytes=processed_bytes,
            image_data_url=data_url,
            handwriting=False,
        )
        extracted_text = ocr_res["text"]
        engine = ocr_res["engine"]

    analysis = (
        await ocr_service.analyze_extracted_text(extracted_text, language=language)
        if explain
        else {"simple_explanation": None, "important_information": {}}
    )

    document_id = str(uuid.uuid4())
    now = utc_now_iso()
    important_info = ImportantInfo(**(analysis.get("important_information") or {}))

    doc_record = {
        "document_id": document_id,
        "user_id": user_id,
        "filename": filename,
        "extracted_text": extracted_text,
        "summary": analysis.get("simple_explanation") or "",
        "important_information": important_info.model_dump(),
        "formatted_document": analysis.get("formatted_document"),
        "timestamp": now,
    }
    await db_manager.upsert("documents", "document_id", doc_record)
    vector_service.index_document(document_id, filename, extracted_text)

    return OCRResponse(
        document_id=document_id,
        filename=filename,
        extracted_text=extracted_text,
        simple_explanation=analysis.get("simple_explanation"),
        important_information=important_info,
        formatted_document=analysis.get("formatted_document"),
        engine=engine,
        timestamp=now,
    )


@router.post("/summarize", response_model=SummarizeResponse)
async def summarize_document(payload: SummarizeRequest):
    result = await summarization_service.summarize(
        text=payload.text,
        language=payload.language,
        simple_mode=payload.simple_mode,
    )
    return SummarizeResponse(**result)


@router.post("/handwriting-reader", response_model=HandwritingResponse)
async def read_handwriting(
    file: UploadFile = File(...),
    language: str = Form(default="en"),
    user_id: str = Form(default="default-user"),
):
    raw_bytes = await validate_upload(file, ALLOWED_IMAGE_TYPES, kind_label="image")
    filename = file.filename or "handwriting.jpg"
    processed_bytes, data_url, _ = image_service.process_image(raw_bytes)

    ocr_res = await ocr_service.extract_text_from_image(
        image_bytes=processed_bytes,
        image_data_url=data_url,
        handwriting=True,
    )
    extracted_text = ocr_res["text"]
    analysis = await ocr_service.analyze_extracted_text(extracted_text, language=language)

    document_id = str(uuid.uuid4())
    await db_manager.upsert(
        "documents",
        "document_id",
        {
            "document_id": document_id,
            "user_id": user_id,
            "filename": f"Handwriting: {filename}",
            "extracted_text": extracted_text,
            "summary": analysis.get("simple_explanation") or "",
            "important_information": analysis.get("important_information") or {},
            "timestamp": utc_now_iso(),
        },
    )

    return HandwritingResponse(
        document_id=document_id,
        filename=filename,
        extracted_text=extracted_text,
        explanation=analysis.get("simple_explanation") or "",
        engine=ocr_res["engine"],
    )


@router.get("/documents/search")
async def search_documents(q: str = Query(..., min_length=1), top_k: int = Query(default=3, le=10)):
    hits = vector_service.search(q, top_k=top_k)
    return {"query": q, "results": [{"document": d, "score": s} for d, s in hits]}
