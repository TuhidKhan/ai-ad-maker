# Path grabs file extensions (like ".jpg"); uuid makes unique IDs for each ad project.
from pathlib import Path
import uuid
from concurrent.futures import ThreadPoolExecutor
from typing import Literal

# FastAPI builds the server; File, Form, and UploadFile accept photo + text uploads;
# HTTPException sends clean error messages when bad input is sent.
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
# CORSMiddleware tells browsers that our React website (port 5173) is allowed to call this backend (port 8000).
from fastapi.middleware.cors import CORSMiddleware
# StaticFiles lets browsers play saved audio/video files directly via a /storage/... URL.
from fastapi.staticfiles import StaticFiles
# BaseModel checks the shape of JSON data sent when the shop owner clicks "Approve".
from pydantic import BaseModel

import config
from services.script_service import generate_ad_script
from services.video_service import build_ad_video, audio_seconds
from services.voice_service import VOICE_CATALOG, generate_voice

app = FastAPI(title="AI Ad Maker Backend")

# Allow requests from our local Vite React dev server so the browser does not block API calls.
# Why: Browsers block cross-port calls by default for security unless the backend says it is okay.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    # Vite normally proxies these. Allow direct local testing too.
    allow_origin_regex=r"http://(localhost|127\.0\.0\.1):51[0-9]{2}",
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

# Expose backend/storage at /storage so the browser audio & video players can stream saved files.
# Why: Without mounting this folder, the website cannot play the generated MP3 or MP4 files.
# Only exported recordings and videos should be public, never projects.json.
for folder in ("audio", "videos"):
    app.mount("/storage/" + folder, StaticFiles(directory=config.STORAGE_DIR / folder), name=folder)


@app.get("/health")
def health_check():
    return {
        "status": "ok",
        "message": "AI Ad Maker backend is running!",

    }


# "@app.post('/upload')" listens for new data being sent TO the server at /upload.
# Why POST instead of GET: GET only reads data; POST sends new files and text to save.
@app.post("/upload")
async def upload_product(
    photo: UploadFile = File(...),
    description: str = Form(...),
    target_seconds: Literal["10", "15", "30", "45", "60"] = Form("15"),
    brand_name: str = Form(""),
    whatsapp: str = Form(""),
    email: str = Form(""),
    cta: str = Form("Shop Now"),
    tone: str = Form("Friendly"),
):
    # Remove extra spaces at the start/end and check that the shop owner typed something.
    # Why: The AI cannot write a good script if the product description is blank.
    clean_description = description.strip()
    if len(clean_description) > 500:
        raise HTTPException(400, "Keep the description under 500 characters.")
    if not clean_description:
        raise HTTPException(status_code=400, detail="Product description cannot be empty.")

    # Check that the browser reports an image (like image/jpeg or image/png).
    # Why: FFmpeg later expects a picture, so uploading a PDF or text file would break video making.
    if not photo.content_type or not photo.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="Uploaded file must be an image.")

    # Create a random project ID so separate ads have separate files.
    # Why: If two people upload "shoe.jpg", unique IDs stop the second photo from overwriting the first.
    project_id = uuid.uuid4().hex
    extension = Path(photo.filename or "photo.jpg").suffix.lower() or ".jpg"
    if extension not in (".png", ".jpg", ".jpeg", ".webp"):
        raise HTTPException(400, "Choose a JPG, PNG or WebP photo.")
    saved_filename = f"{project_id}{extension}"

    # Read the uploaded image bytes and save them inside backend/storage/uploads/.
    # Why: Uploaded files live in temporary memory first; we must write them to disk to keep them.
    photo_bytes = await photo.read(10_000_001)
    if not 0 < len(photo_bytes) <= 10_000_000:
        raise HTTPException(400, "Choose a photo under 10 MB.")
    (config.UPLOADS_DIR / saved_filename).write_bytes(photo_bytes)

    # Save this new project's details into projects.json, leaving later steps as None for now.
    # Why: Later endpoints (script, voice, video) will look up this project_id to know which photo and text to use.
    with config.lock:
        projects = config.load_projects()
        projects[project_id] = {
            "project_id": project_id,
            "description": clean_description,
            "target_seconds": int(target_seconds),
            "brand_name": brand_name.strip()[:80],
            "whatsapp": whatsapp.strip()[:40],
            "email": email.strip()[:120],
            "cta": cta.strip()[:40],
            "tone": tone.strip()[:40] or "Friendly",
            "photo_filename": saved_filename,
            "approved_script": None,
            "overlay_lines": [],
            "approved_audio": None,
            "final_video": None,
        }
        config.save_projects(projects)

    return projects[project_id]


# Defines the exact JSON fields required when a shop owner approves a script.
# Why: Prevents saving broken or missing data into projects.json.
class ApproveScriptRequest(BaseModel):
    project_id: str
    script: str
    overlay_lines: list[str]
    target_seconds: Literal[10, 15, 30, 45, 60] = 15


# Generates (or re-generates on "Try Again") a script for a saved project_id.
# Why: Does NOT overwrite approved_script yet, so the shop owner can preview first.
@app.post("/script/generate/{project_id}")
def create_script(
    project_id: str,
    provider: Literal["auto", "gemini", "groq"] = "auto",
    seconds: Literal["10", "15", "30", "45", "60"] = "15",
):
    projects = config.load_projects()
    if project_id not in projects:
        raise HTTPException(status_code=404, detail="Project ID not found.")
    try:
        # Remember the chosen target duration on the project before generating.
        sec = int(seconds)
        with config.lock:
            current = config.load_projects()
            current[project_id]["target_seconds"] = sec
            config.save_projects(current)
        photo_path = config.UPLOADS_DIR / projects[project_id]["photo_filename"]
        result = generate_ad_script(
            projects[project_id]["description"],
            provider,
            sec,
            brand_name=projects[project_id].get("brand_name", ""),
            cta=projects[project_id].get("cta", ""),
            tone=projects[project_id].get("tone", "Friendly"),
            photo_path=photo_path,
        )
        return {"project_id": project_id, **result}
    except Exception as err:
        raise HTTPException(status_code=500, detail=f"Script generation failed: {err}")


# Saves the script ONLY after the shop owner clicks "Approve".
# Why: Guarantees the voice and video steps use the exact words the shop owner agreed to.
@app.post("/script/approve")
def approve_script(payload: ApproveScriptRequest):
    with config.lock:
        projects = config.load_projects()
        if payload.project_id not in projects:
            raise HTTPException(status_code=404, detail="Project ID not found.")
        if not payload.script.strip():
            raise HTTPException(status_code=400, detail="Approved script cannot be empty.")

        if len(payload.script)>2000 or not 1 <= len(payload.overlay_lines) <= 6 or any(
            not line.strip() or len(line)>50 or len(line.splitlines())>1 for line in payload.overlay_lines
        ):
            raise HTTPException(400, "Use 1-6 short captions of up to 50 characters each.")
        # A new script invalidates older recordings.
        projects[payload.project_id].update(approved_audio=None, draft_audio=None, draft_video=None, final_video=None)
        projects[payload.project_id]["approved_script"] = payload.script.strip()
        projects[payload.project_id]["overlay_lines"] = payload.overlay_lines
        projects[payload.project_id]["target_seconds"] = payload.target_seconds
        config.save_projects(projects)
    return projects[payload.project_id]


class GenerateVoiceRequest(BaseModel):
    project_id: str
    provider: str = "edge"
    voice_id: str = ""


class ApproveVoiceRequest(BaseModel):
    project_id: str
    audio_filename: str


# Returns all 3 providers (edge, gemini, elevenlabs) and their 2 female + 2 male voices.
# Why: Lets the frontend populate provider and voice settings automatically.
@app.get("/voice/options")
def get_voice_options():
    return VOICE_CATALOG


# Turns the project's APPROVED script into a voice file (used for first run & "Try Again").
# Why: Reads approved_script from projects.json so voice always matches what the user approved.
@app.post("/voice/generate")
async def create_voice(payload: GenerateVoiceRequest):
    projects = config.load_projects()
    project = projects.get(payload.project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project ID not found.")
    if not project.get("approved_script"):
        raise HTTPException(status_code=400, detail="Approve a script first before generating voice.")
    try:
        filename = await generate_voice(
            payload.project_id, project["approved_script"], payload.provider, payload.voice_id
        )
        duration = round(audio_seconds(config.AUDIO_DIR / filename), 2)
        with config.lock:
            current = config.load_projects()
            if current[payload.project_id]["approved_script"] != project["approved_script"]:
                raise ValueError("Script changed")
            current[payload.project_id]["draft_audio"] = filename
            config.save_projects(current)
        return {
            "project_id": payload.project_id,
            "duration": duration,
            "audio_filename": filename,
            "audio_url": f"/storage/audio/{filename}",
        }
    except Exception as err:
        raise HTTPException(status_code=500, detail=str(err) or "Voice generation failed.")


# Locks in the chosen voice file ONLY after the shop owner listens and clicks "Approve".
# Why: Ensures Step 4 (FFmpeg video) uses the exact voice recording the shop owner liked.
@app.post("/voice/approve")
def approve_voice(payload: ApproveVoiceRequest):
    with config.lock:
        projects = config.load_projects()
        if payload.project_id not in projects:
            raise HTTPException(status_code=404, detail="Project ID not found.")
        if projects[payload.project_id].get("draft_audio") != payload.audio_filename:
            raise HTTPException(409, "Generate a fresh recording for this script.")
        projects[payload.project_id].update(final_video=None, draft_video=None)
        if not (config.AUDIO_DIR / payload.audio_filename).exists():
            raise HTTPException(status_code=404, detail="Audio file not found on server.")

        projects[payload.project_id]["approved_audio"] = payload.audio_filename
        config.save_projects(projects)
    return projects[payload.project_id]


# Combines the uploaded photo, approved captions, and approved voice into the final MP4 video.
# Why: Completes our backend pipeline using only the exact items the shop owner approved.
# A single encoder avoids competing for memory on small servers.
pool = ThreadPoolExecutor(max_workers=1)
jobs = {}


def render(job_id, project, music_enabled: bool = True):
    jobs[job_id] = {"status": "running", "progress": 5, "message": "Preparing smooth zoom and captions..."}
    try:
        pid = project["project_id"]

        def update_progress(pct: int):
            jobs[job_id] = {
                "status": "running",
                "progress": pct,
                "message": f"Rendering HD video... {pct}%",
            }

        filename = build_ad_video(
            pid,
            project["photo_filename"],
            project["approved_audio"],
            project["overlay_lines"],
            project.get("target_seconds", 15),
            on_progress=update_progress,
            brand_name=project.get("brand_name", ""),
            whatsapp=project.get("whatsapp", ""),
            email=project.get("email", ""),
            cta=project.get("cta", ""),
            approved_script=project.get("approved_script", ""),
            music_enabled=music_enabled,
        )
        with config.lock:
            projects = config.load_projects()
            if projects[pid]["approved_audio"] != project["approved_audio"]:
                raise ValueError("Approval changed")
            projects[pid]["draft_video"] = filename
            config.save_projects(projects)
        jobs[job_id] = {"status": "done", "progress": 100, "video_filename": filename,
                        "video_url": "/storage/videos/" + filename}
    except Exception as err:
        print(f"[render error] project={project.get('project_id')}: {err}")
        jobs[job_id] = {"status": "failed", "progress": 0, "message": "Render failed. Check the photo, approvals, FFmpeg and fonts."}


@app.post("/video/generate/{project_id}", status_code=202)
def create_video(project_id: str, music: bool = True):
    project = config.load_projects().get(project_id)
    if not project or not project.get("approved_audio"):
        raise HTTPException(400, "Approve your voice first.")
    with config.lock:
        # Bound history and queue size on this single-process demo.
        for key in list(jobs):
            if len(jobs) < 100:
                break
            if jobs[key]["status"] in ("done", "failed"):
                jobs.pop(key)
        if len(jobs) >= 100:
            raise HTTPException(429, "Render queue full. Try later.")
        job_id = uuid.uuid4().hex
        jobs[job_id] = {"status": "queued", "message": "Waiting for the encoder..."}
        pool.submit(render, job_id, project, music)
    return {"jobId": job_id}


@app.get("/video/jobs/{job_id}")
def job_status(job_id: str):
    if job_id not in jobs:
        raise HTTPException(404, "Job expired. Try again.")
    return jobs[job_id]


@app.post("/video/approve/{project_id}")
def approve_video(project_id: str, filename: str):
    with config.lock:
        projects = config.load_projects()
        project = projects.get(project_id)
        if not project or project.get("draft_video") != filename:
            raise HTTPException(409, "Preview changed. Render again.")
        project["final_video"] = filename
        config.save_projects(projects)
    return {"approved": True}


# Mount last so the frontend never intercepts a real API or media route.
dist = config.BASE_DIR.parent / "frontend" / "dist"
if (dist / "index.html").is_file():
    app.mount("/", StaticFiles(directory=dist, html=True), name="frontend")
