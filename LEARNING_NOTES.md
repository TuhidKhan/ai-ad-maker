# AI Ad Maker — Learning Notes

## Step 1: Backend Skeleton
- **What we built:** Created `backend/requirements.txt`, `backend/config.py`, and `backend/main.py` with a `/health` check URL and automatic `storage/` folder setup.
- **Why:** To make sure Python and FastAPI run cleanly on our computer and our storage folders (`uploads`, `audio`, `videos`, and `projects.json`) exist before we save any files.
- **How to test it:**
  1. Activate `venv` inside `backend/` and run `uvicorn main:app --reload`.
  2. Visit `http://127.0.0.1:8000/health` in the browser and look for `"status": "ok"`.
  3. Check that `backend/storage/` and `projects.json` were created automatically.

## Step 2: Photo Upload & Saving Project Data
- **What we built:** Added `python-multipart` to `requirements.txt`, added `load_projects()` / `save_projects()` helpers in `config.py`, and created the `POST /upload` endpoint in `main.py`.
- **Why:** Every later step (script, voice, video) needs a saved product photo on disk, the one-line product description, and a unique `project_id` recorded in `projects.json`.
- **How to test it:**
  1. Run `pip install -r requirements.txt` and start `uvicorn main:app --reload`.
  2. Open `http://127.0.0.1:8000/docs`, click `POST /upload` -> **Try it out**, pick any product image, type a one-line description, and click **Execute**.
  3. Verify a `200` response with a `project_id`, check `backend/storage/uploads/` for the saved image, and check `backend/storage/projects.json` for the saved record.

## Step 3: AI Script Writing + Approve / Try Again
- **What we built:** Added `google-genai` and `python-dotenv` to `requirements.txt`, created `backend/services/script_service.py` (uses Gemini first and automatically falls back to Groq), and added `POST /script/generate/{project_id}` and `POST /script/approve` to `main.py`.
- **Why:** The shop owner needs to preview an AI-written script (and short video captions), click "Try Again" as many times as they want without overwriting saved data, and lock in their chosen script with "Approve" before generating voice.
- **How to test it:**
  1. Put `GEMINI_API_KEY=...` and `GROQ_API_KEY=...` inside `backend/.env`, run `pip install -r requirements.txt`, and restart `uvicorn main:app --reload`.
  2. In `http://127.0.0.1:8000/docs`, run `POST /script/generate/{project_id}` using a `project_id` from Step 2 and see the returned `script`, `overlay_lines`, and `provider`.
  3. Run `POST /script/approve` with that `project_id`, `script`, and `overlay_lines`, then check `backend/storage/projects.json` to confirm `approved_script` is saved.

## Step 4 (Part 1 of 2): Multi-Provider Voice Engine (`voice_service.py`)
- **What we built:** Added `edge-tts` to `requirements.txt` and created `backend/services/voice_service.py` supporting 3 voice providers (`edge`, `gemini`, `elevenlabs`) with 2 female and 2 male voices in each.
- **Why:** Splitting the voice worker into its own service file keeps our code modular and lets us test audio file creation on its own before connecting it to FastAPI endpoints in Step 4 (Part 2).
- **How to test it:**
  1. Add `ELEVENLABS_API_KEY=...` to `backend/.env` (alongside `GEMINI_API_KEY` and `GROQ_API_KEY`), then run `pip install -r requirements.txt`.
  2. Run `python -c "import asyncio; from services.voice_service import generate_voice; print(asyncio.run(generate_voice('demo', 'Welcome to our small shop!', 'edge', 'en-US-GuyNeural')))"` inside `backend/`.
  3. Open `backend/storage/audio/` and click the newly created `.mp3` file in VS Code to hear it play!

## Step 4 (Part 2 of 2): Voice Endpoints & Static Audio Serving (`main.py`)
- **What we built:** Mounted `/storage` via FastAPI `StaticFiles` and added `GET /voice/options`, `POST /voice/generate`, and `POST /voice/approve` to `backend/main.py`.
- **Why:** The website needs a list of available providers/voices, a URL to generate/retry voiceovers from the approved script, a `/storage/audio/...` URL so the browser `<audio>` player can play the sound, and an approve URL to save `approved_audio` into `projects.json`.
- **How to test it:**
  1. Start `uvicorn main:app --reload` and open `http://127.0.0.1:8000/docs`.
  2. Call `GET /voice/options` to see all 3 providers and 12 voices.
  3. Call `POST /voice/generate` with a `project_id` (that already has an `approved_script`), open `http://127.0.0.1:8000` + the returned `audio_url` in your browser to hear it play, then call `POST /voice/approve` to lock it into `projects.json`.

## Step 5: Video Creation with FFmpeg (`video_service.py` + `/video/generate/{project_id}`)
- **What we built:** Created `backend/services/video_service.py` (measures exact audio length, adds smooth slow zoom to the product photo, renders timed bottom text captions without covering the product, and mixes in the approved voice) and added `POST /video/generate/{project_id}` to `backend/main.py`.
- **Why:** This finishes the entire backend pipeline! All 4 backend stages (upload -> script -> voice -> video) now work end-to-end before we touch React.
- **How to test it:**
  1. Make sure FFmpeg is installed (`ffmpeg -version`, or install once via `winget install Gyan.FFmpeg` and restart VS Code).
  2. In `http://127.0.0.1:8000/docs`, call `POST /video/generate/{project_id}` for a project that has both `approved_script` and `approved_audio`.
  3. Open `http://127.0.0.1:8000` + the returned `video_url` in your browser to watch and hear your finished advertisement MP4!

## Step 6: React Frontend Setup & Backend Connection (CORS)
- **What we built:** Enabled `CORSMiddleware` in `backend/main.py` and created the Vite + React starter shell (`package.json`, `vite.config.js`, `index.html`, `src/main.jsx`, `src/api.js`, `src/App.jsx`, `src/index.css`) with a 4-step progress bar and live `/health` connection badge.
- **Why:** Before building the 4 screens, we make sure the React website runs on port `5173` and is permitted by the browser (CORS) to talk to our FastAPI server on port `8000`.
- **How to test it:**
  1. Keep `uvicorn main:app --reload` running in terminal 1 (`backend/`).
  2. Open a second terminal, run `cd frontend`, `npm install`, and `npm run dev`.
  3. Open `http://localhost:5173` in your browser and verify the green **"Backend Connected"** badge appears.

## Step 7: Build Screen 1 — Upload Photo & Product Line (`UploadStep.jsx`)
- **What we built:** Added `uploadProduct()` to `frontend/src/api.js` using `FormData`, created `frontend/src/components/UploadStep.jsx` with a live image preview and one-line text box, and connected it inside `frontend/src/App.jsx`.
- **Why:** This is the entry screen where the shop owner uploads their product photo and types one short line to create a `project_id` on the backend and move to Step 2 (Script).
- **How to test it:**
  1. Keep `uvicorn main:app --reload` running inside `backend/` (with `venv` active) and `npm run dev` running inside `frontend/`.
  2. Open `http://localhost:5173`, pick any product photo, see the instant preview, type a 1-line description, and click **Save & Continue to Script →**.
  3. Verify the progress bar highlights `2. Script` and shows your newly created `Project ID`!

## Step 8: Build Screen 2 — Review Script (`ScriptStep.jsx`)
- **What we built:** Added `generateScript()` and `approveScript()` to `frontend/src/api.js`, created `frontend/src/components/ScriptStep.jsx` with automatic first script generation, **Try Again**, and **Approve Script →**, and wired it into `frontend/src/App.jsx`.
- **Why:** Matches the PDF's human-in-the-loop requirement: the shop owner sees the AI script (and which provider wrote it), can retry as many times as needed, and locks it in before moving to Voice.
- **How to test it:**
  1. Upload a photo + 1-line description on `http://localhost:5173`.
  2. Watch Screen 2 automatically display the AI script and 3 on-screen captions.
  3. Click **Try Again** to watch a fresh script replace it, then click **Approve Script →** to move to Step 3!

## Step 9: Build Screen 3 — Voice Settings & Audio Player (`VoiceStep.jsx`)
- **What we built:** Added `fetchVoiceOptions()`, `generateVoice()`, and `approveVoice()` to `frontend/src/api.js`, created `frontend/src/components/VoiceStep.jsx` with provider dropdown (`edge`, `gemini`, `elevenlabs`), voice character dropdown (2 female + 2 male per provider), HTML5 `<audio>` player, **Try Again**, and **Approve Voice & Make Video →**, and connected it inside `frontend/src/App.jsx`.
- **Why:** Lets the shop owner choose any voice provider and character, listen right in the browser before committing, retry different voices freely, and save their exact favorite voice before building the video.
- **How to test it:**
  1. Complete Steps 1 & 2 on `http://localhost:5173` to reach Screen 3.
  2. Pick a provider (e.g., Edge, Gemini, or ElevenLabs) and one of the 4 voices (2 female, 2 male), then click **Generate Voice**.
  3. Listen to the audio player, try switching voices and clicking **Try Again**, then click **Approve Voice & Make Video →**!

## Step 10: Build Screen 4 — Final Video Player & Download (`VideoStep.jsx`)
- **What we built:** Added `generateVideo()` to `frontend/src/api.js`, created `frontend/src/components/VideoStep.jsx` with a clear loading banner, `<video>` player, one-click `.mp4` `Blob` download button, and **Make Another Ad** button, and connected it inside `frontend/src/App.jsx`.
- **Why:** Completes the 4-screen website! Shows the shop owner a clear "working..." state while FFmpeg builds the video, plays the finished MP4, and saves it straight to their `Downloads` folder.
- **How to test it:**
  1. Walk through Steps 1 -> 2 -> 3 on `http://localhost:5173`.
  2. Watch the blue "Building your video..." message while FFmpeg runs, then watch and hear your finished MP4 play automatically!
  3. Click **Download Video (.mp4)** to verify the file downloads to your computer, and click **+ Make Another Ad** to start a fresh product.

## Step 11: Polish, Security (`.gitignore`), Documentation & GitHub Push
- **What we built:** Added `.gitignore` (blocks `.env`, `venv/`, `node_modules/`, and generated local media from being uploaded to GitHub), `backend/.env.example` (safe template with placeholder text only), and `README.md` (full guide + tools table for submission).
- **Why:** Keeps secret API keys private, keeps the GitHub repo clean and lightweight, and gives anyone (or your mentor) clear steps to run the project.
- **How to test it:**
  1. Run `git status` and confirm `backend/.env`, `venv/`, and `node_modules/` do NOT appear in the list of files to commit.
  2. Test the full flow end-to-end with 3 different product photos and descriptions, and save the 3 sample MP4 videos for submission.
