"""Exercise real routes and FFmpeg with a fake writer and a tone, without keys."""
import os
import subprocess
import tempfile
import time
from pathlib import Path
from unittest.mock import patch

# Disable dotenv before importing services. This test needs no user credentials.
import dotenv
dotenv.load_dotenv = lambda: False
import config
import main
from fastapi.testclient import TestClient
from services import script_service as writer


def run():
    with tempfile.TemporaryDirectory() as root, TestClient(main.app) as client:
        # Point all outputs at a throwaway directory, away from real projects.
        config.PROJECTS_FILE = Path(root) / "projects.json"
        config.VIDEOS_DIR = config.UPLOADS_DIR = config.AUDIO_DIR = Path(root)
        config.save_projects({})
        assert client.get("/health").json()["status"] == "ok"
        assert client.get("/storage/projects.json").status_code != 200
        if main.dist.exists():
            assert "id=\"root\"" in client.get("/").text
        assert all(len(group)==4 for group in client.get("/voice/options").json().values())
        image = Path(root) / "test.png"
        subprocess.run(["ffmpeg","-loglevel","error","-f","lavfi","-i",
                        "color=c=blue:s=480x800","-frames:v","1",str(image)],check=True)
        pid = client.post("/upload", files={"photo":("test.png",image.read_bytes(),"image/png")},
                          data={"description":"Blue notebook"}).json()["project_id"]
        assert client.post("/video/generate/"+pid).status_code == 400
        draft = {"script":"Blue notebook", "overlay_lines":["Blue","Save 20%","Buy today"]}
        with patch.dict(os.environ, {"GEMINI_API_KEY":"test","GROQ_API_KEY":"test"}), \
             patch.object(writer,"_call_gemini",side_effect=ValueError), \
             patch.object(writer,"_call_groq",return_value=draft) as groq:
            for seconds in [10,15,30,45,60]:
                reply = client.post(f"/script/generate/{pid}?seconds={seconds}").json()
                assert reply["provider"] == "groq"
                assert str(seconds)+"-second" in groq.call_args.args[0]
            assert client.post("/script/generate/"+pid+"?provider=gemini").status_code == 500
            assert groq.call_count == 5
        for invalid in ["", "{}", '{"script":" ","overlay_lines":["a"]}']:
            try:
                writer._parse_ai_json(invalid)
            except (ValueError,KeyError):
                continue
            raise AssertionError("Broken draft accepted")
        draft.update(project_id=pid,script="My edit")
        assert client.post("/script/approve",json=draft).is_success

        async def tone(project_id,text,provider,voice_id):
            assert text == "My edit" and provider == "edge"
            subprocess.run(["ffmpeg","-loglevel","error","-f","lavfi","-i",
                            "sine=duration=3",str(Path(root)/"voice.wav")],check=True)
            return "voice.wav"

        with patch.object(main,"generate_voice",tone):
            result = client.post("/voice/generate",json={"project_id":pid}).json()
            assert result["duration"] == 3
        approval = {"project_id":pid,"audio_filename":"voice.wav"}
        assert client.post("/voice/approve",json=approval).is_success
        job = client.post("/video/generate/"+pid).json()["jobId"]
        for _ in range(300):
            status = client.get("/video/jobs/"+job).json()
            if status["status"] in ("failed","done"):
                break
            time.sleep(.2)
        assert status["status"]=="done", status
        name = status["video_filename"]
        assert client.post("/video/approve/"+pid,params={"filename":name}).is_success
        assert config.load_projects()[pid]["final_video"] == name
        subprocess.run(["ffprobe","-v","error","-show_entries","stream=codec_name,width,height,duration",
                        str(Path(root)/name)],check=True)
        client.post("/script/approve",json=draft)
        assert client.post("/voice/approve",json=approval).status_code == 409
        print("Approval and rendering checks passed")


if __name__ == "__main__":
    run()
