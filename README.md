# VisionMate – Multimodal AI-Powered Accessibility Assistant

VisionMate is a full-stack multimodal AI accessibility assistant built for visually impaired users, people with reading difficulties, and anyone needing assistance understanding their surroundings.

## Tech Stack

- **Frontend:** React 18, Vite, Tailwind CSS v4, Lucide React, React Router, Vitest + React Testing Library
- **Backend:** Python, FastAPI, Pydantic Settings, Pytest
- **AI & Speech:** Groq Cloud API (`meta-llama/llama-4-scout-17b-16e-instruct` for Vision & OCR, `llama-3.3-70b-versatile` for Reasoning/Translation/Summarization, `whisper-large-v3-turbo` for Speech-to-Text), `gTTS` + Browser `speechSynthesis` fallback
- **Database:** MongoDB (via `motor` async driver, with automatic in-memory fallback for local dev without MongoDB)
- **Monitoring:** Prometheus `/metrics`, optional Langfuse LLM tracing

## Running Locally

### 1. Backend (FastAPI)

```powershell
cd e:\visionmate\backend
copy .env.example .env
# Edit .env and add your GROQ_API_KEY from https://console.groq.com/keys
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

### 2. Frontend (React + Vite)

```powershell
cd e:\visionmate\frontend
copy .env.example .env
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

## Running Tests

### Backend Tests
```powershell
cd e:\visionmate\backend
.\.venv\Scripts\python.exe -m pytest tests/test_api.py -v
```

### Frontend Tests & Build
```powershell
cd e:\visionmate\frontend
npm test
npm run build
```

## Deployment

- **Frontend (Vercel):** Connect `frontend/` with `frontend/vercel.json` and set `VITE_API_BASE_URL` to your Render backend URL.
- **Backend (Render):** Use `render.yaml` at the repo root and configure `GROQ_API_KEY`, `MONGODB_URI`, and `CORS_ORIGINS`.


## Groq model configuration

See [MODEL_SETUP.md](MODEL_SETUP.md) for the updated Groq model IDs, secure environment setup, and Windows run commands.
