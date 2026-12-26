from fastapi import APIRouter, File, Form, HTTPException, Query, Response, UploadFile
from app.database.mongodb import db_manager
from app.models.schemas import (
    ChatRequest,
    ChatResponse,
    HistoryResponse,
    TTSRequest,
    TranslateRequest,
    TranslateResponse,
)
from app.services.conversation_service import conversation_service
from app.services.speech_service import speech_service
from app.services.translation_service import translation_service
from app.utils.validators import ALLOWED_AUDIO_TYPES, validate_upload

router = APIRouter(tags=["Chat, Speech & History"])


@router.post("/chat", response_model=ChatResponse)
async def chat(payload: ChatRequest):
    result = await conversation_service.handle_chat(
        user_id=payload.user_id,
        message=payload.message,
        conversation_id=payload.conversation_id,
        image_id=payload.image_id,
        document_id=payload.document_id,
        language=payload.language,
        simple_mode=payload.simple_mode,
    )
    return ChatResponse(**result)


@router.post("/translate", response_model=TranslateResponse)
async def translate_text(payload: TranslateRequest):
    result = await translation_service.translate(
        text=payload.text,
        target_language=payload.target_language,
        source_language=payload.source_language,
        simplify=payload.simplify,
    )
    return TranslateResponse(**result)


@router.post("/speech-to-text")
async def speech_to_text(
    file: UploadFile = File(...),
    language: str = Form(default=""),
):
    audio_bytes = await validate_upload(file, ALLOWED_AUDIO_TYPES, kind_label="audio")
    return await speech_service.speech_to_text(
        audio_bytes=audio_bytes,
        filename=file.filename or "recording.webm",
        language=language,
    )


@router.post("/text-to-speech")
async def text_to_speech(payload: TTSRequest):
    audio_bytes = speech_service.text_to_speech(
        text=payload.text,
        language=payload.language,
        slow=payload.slow,
    )
    return Response(
        content=audio_bytes,
        media_type="audio/mpeg",
        headers={"Content-Disposition": 'inline; filename="speech.mp3"'},
    )


@router.get("/history", response_model=HistoryResponse)
async def get_history(user_id: str = Query(default="default-user")):
    conversations = await db_manager.list_by_user("conversations", user_id)
    analyzed_images = await db_manager.list_by_user("analyzed_images", user_id)
    documents = await db_manager.list_by_user("documents", user_id)

    # Strip full base64 image_data_url from list payload (keep lightweight thumbnail image_reference)
    clean_images = []
    for img in analyzed_images:
        item = dict(img)
        item.pop("image_data_url", None)
        clean_images.append(item)

    return HistoryResponse(
        conversations=conversations,
        analyzed_images=clean_images,
        documents=documents,
    )


@router.delete("/history/{item_id}")
async def delete_history_item(item_id: str):
    deleted_conv = await db_manager.delete_one("conversations", "conversation_id", item_id)
    deleted_img = await db_manager.delete_one("analyzed_images", "image_id", item_id)
    deleted_doc = await db_manager.delete_one("documents", "document_id", item_id)
    if not (deleted_conv or deleted_img or deleted_doc):
        raise HTTPException(status_code=404, detail="History item not found.")
    return {"deleted": True, "id": item_id}
