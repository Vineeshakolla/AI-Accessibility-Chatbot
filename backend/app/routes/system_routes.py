from fastapi import APIRouter, Query, Response
from app.config.settings import get_settings
from app.database.mongodb import db_manager
from app.models.schemas import UserPreferencesUpdate
from app.utils.metrics import metrics_response

router = APIRouter(tags=["System"])


@router.get("/health")
async def health_check():
    settings = get_settings()
    return {
        "status": "ok",
        "app": settings.app_name,
        "environment": settings.app_env,
        "gemini_configured": settings.gemini_configured,
        "gemini_model": settings.gemini_model,
        "whisper_configured": settings.groq_configured,
        "speech_to_text_available": settings.groq_configured,
        "whisper_model": settings.groq_whisper_model,
        "database_mode": db_manager.mode,
        "database_connected": db_manager.mode == "mongodb",
        "vision_model": settings.gemini_model,
        "text_model": settings.gemini_model,
    }


@router.get("/metrics")
async def get_metrics():
    data, content_type = metrics_response()
    return Response(content=data, media_type=content_type)


@router.get("/preferences")
async def get_preferences(user_id: str = Query(default="default-user")):
    return await db_manager.get_user_preferences(user_id)


@router.put("/preferences")
async def update_preferences(payload: UserPreferencesUpdate):
    return await db_manager.save_user_preferences(
        user_id=payload.user_id,
        preferences=payload.preferences,
        name=payload.name,
        email=payload.email,
    )
