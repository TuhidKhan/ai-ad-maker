# Path helps us build folder paths safely on Windows, Mac, or Linux.
# Why: Writing paths by hand with slashes can break across different computers.
from pathlib import Path
import json
from threading import RLock

# One worker shares this lock across requests and rendering threads.
lock = RLock()

# Find the exact folder where this config.py file lives (the "backend" folder).
# Why: All our storage folders live inside "backend", so we use this as our base point.
BASE_DIR = Path(__file__).resolve().parent

# Define the paths for our main storage folder and its three sub-folders.
# Why: Keeping all folder paths in one file stops typos when other files save photos, audio, or videos.
STORAGE_DIR = BASE_DIR / "storage"
UPLOADS_DIR = STORAGE_DIR / "uploads"
AUDIO_DIR = STORAGE_DIR / "audio"
VIDEOS_DIR = STORAGE_DIR / "videos"

# Define the JSON file that will remember each project's photo, approved script, and approved voice.
# Why: The PDF warns that we must save approved data so the final video matches what the shop owner picked.
PROJECTS_FILE = STORAGE_DIR / "projects.json"


def setup_storage():
    """Create storage folders and projects.json if they do not exist yet."""
    # Loop through our folders and create them if missing.
    # parents=True creates parent folders too; exist_ok=True avoids errors if the folder is already there.
    # Why: If we try to save an uploaded photo into a missing folder, Python will crash.
    for folder in [STORAGE_DIR, UPLOADS_DIR, AUDIO_DIR, VIDEOS_DIR]:
        folder.mkdir(parents=True, exist_ok=True)

    # Create an empty JSON dictionary {} if projects.json is not there yet.
    # Why: Later steps will read this file first, so it must exist and hold valid JSON.
    if not PROJECTS_FILE.exists():
        PROJECTS_FILE.write_text(json.dumps({}, indent=2), encoding="utf-8")


# Run setup right when the server starts so storage is always ready.
setup_storage()


def load_projects():
    # Read projects.json and turn JSON text into a Python dictionary.
    # Why: Every step needs to check a project's saved photo, script, or voice.
    return json.loads(PROJECTS_FILE.read_text(encoding="utf-8"))


def save_projects(projects):
    # Write the updated dictionary back to projects.json on the hard drive.
    # Why: Saving to disk ensures approved data stays safe across steps.
    # Replace in one operation so readers never see half a document.
    temp = PROJECTS_FILE.with_suffix(".tmp")
    temp.write_text(json.dumps(projects, indent=2), encoding="utf-8")
    temp.replace(PROJECTS_FILE)

