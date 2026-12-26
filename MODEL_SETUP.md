# VisionMate Groq model setup

The project defaults have been updated to use current Groq model IDs:

- Text: `openai/gpt-oss-120b`
- Vision: `qwen/qwen3.8-27b`
- Speech-to-text: `whisper-large-v3-turbo`

## Update your local backend environment

1. Open `backend/.env` in your project.
2. Keep your own `GROQ_API_KEY` value private. If it was shared in a ZIP, screenshot, chat, or public repository, revoke it and create a new key in the Groq console.
3. Replace the model settings with:

```env
GROQ_TEXT_MODEL=openai/gpt-oss-120b
GROQ_VISION_MODEL=qwen/qwen3.8-27b
GROQ_WHISPER_MODEL=whisper-large-v3-turbo
```

4. Save the file and restart FastAPI.
5. Open `http://127.0.0.1:8000/health` and confirm the model names shown there.

Model availability can depend on the Groq account, organization/project permissions, and current service availability. If a model still returns `model_not_found` or a permissions error, list the models accessible to your API key using the Groq Models API or Groq SDK `client.models.list()` and choose an accessible replacement.

## Start the backend (Windows PowerShell)

```powershell
cd backend
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

## Start the frontend (a second terminal)

```powershell
cd frontend
npm install
npm run dev
```

Do not put the Groq API key in any `VITE_` frontend environment variable. All Groq requests must go through FastAPI.
