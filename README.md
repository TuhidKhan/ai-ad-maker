# AI Ad Maker for Small Shops

A web app that turns **one product photo** and **one short line of text** into a finished advertisement video with a marketing script, natural voiceover, smooth zoom motion, and timed on-screen captions.

The shop owner stays in control at every step with **Approve** and **Try Again** buttons.

## Features
1. **Upload Step:** Upload a product photo (with instant preview) and type a one-line product description.
2. **Script Step:** Generates a catchy marketing script and 3 short on-screen captions using **Google Gemini** (`gemini-2.5-flash`), with automatic fallback to **Groq** (`llama-3.3-70b-versatile`). Approve or regenerate until happy.
3. **Voice Step:** Switch between **3 voice providers** (`edge`, `gemini`, `elevenlabs`), each with **2 female and 2 male voices** (12 voices total). Listen in the browser, regenerate freely, and approve.
4. **Video Step:** Uses **FFmpeg** to create a 1280x720 MP4 with smooth slow zoom, timed bottom captions (without covering the product), and the approved voiceover. Watch and download as `.mp4`.

## Tools & Models Chosen
| Job | Main Tool | Backup / Alternative | Why |
| --- | --- | --- | --- |
| Frontend | React + Vite | Plain HTML/CSS/JS | Fast, clean 4-screen interactive UI |
| Backend | Python + FastAPI | Python + Flask | Simple API structure with built-in `/docs` tester |
| Script AI | Google Gemini (`gemini-2.5-flash`) | Groq (`llama-3.3-70b-versatile`) | Free tiers, fast, natural marketing text |
| Voice AI (TTS) | Microsoft Edge TTS (`edge-tts`) | Gemini TTS & ElevenLabs | Switchable in app; Edge needs no API key or quota |
| Video Maker | FFmpeg (`zoompan` + `drawtext`) | MoviePy | Free, local, no watermark, full timing control |
| Storage | Local folders + `projects.json` | SQLite | Zero setup; keeps exact approved assets |

## Project Structure
```text
ai-ad-maker/
├── backend/
│   ├── main.py              # FastAPI endpoints, CORS, static /storage mount
│   ├── config.py            # Folder paths and projects.json helpers
│   ├── requirements.txt     # Python dependencies
│   └── services/
│       ├── script_service.py # Gemini + Groq fallback script generation
│       ├── voice_service.py  # Edge, Gemini, ElevenLabs TTS (12 voices)
│       └── video_service.py  # FFmpeg zoom, captions, and MP4 rendering
├── frontend/
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js
│   └── src/
│       ├── main.jsx
│       ├── App.jsx          # 4-step workflow controller
│       ├── api.js           # Backend fetch helpers
│       ├── index.css        # Clean responsive styles
│       └── components/
│           ├── UploadStep.jsx
│           ├── ScriptStep.jsx
│           ├── VoiceStep.jsx
│           └── VideoStep.jsx
├── LEARNING_NOTES.md
├── .gitignore
└── README.md
```

## How to Run Locally

### Prerequisites
- **Python 3.10+**
- **Node.js 18+**
- **FFmpeg** (`winget install Gyan.FFmpeg` on Windows, then restart terminal)

### 1. Configure Environment Variables
Create `backend/.env` and add your API keys:
```env
GEMINI_API_KEY=your_gemini_key
GROQ_API_KEY=your_groq_key
ELEVENLABS_API_KEY=your_elevenlabs_key
```

### 2. Start Backend (Terminal 1)
```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn main:app --reload
```
Backend runs at `http://127.0.0.1:8000` (API docs at `http://127.0.0.1:8000/docs`).

### 3. Start Frontend (Terminal 2)
```powershell
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173` in your browser.

## Future Improvements (Out of Scope)
- Auto-posting finished ads to Instagram/Facebook
- Batch ads for multiple products at once
- Auto-resizing for square (1:1) and story (9:16) formats
