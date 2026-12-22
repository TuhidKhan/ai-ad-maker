import asyncio
import json
import os
import urllib.error
import urllib.request
import uuid
import wave
from dotenv import load_dotenv
import edge_tts
from google import genai
from google.genai import types
import config

load_dotenv()

# Voice catalog: 3 providers, each with 2 female and 2 male voices.
VOICE_CATALOG = {
    "edge": [
        {"id": "en-US-AriaNeural", "name": "Aria", "gender": "female"},
        {"id": "en-US-JennyNeural", "name": "Jenny", "gender": "female"},
        {"id": "en-US-GuyNeural", "name": "Guy", "gender": "male"},
        {"id": "en-US-ChristopherNeural", "name": "Christopher", "gender": "male"},
    ],
    "gemini": [
        {"id": "Kore", "name": "Kore", "gender": "female"},
        {"id": "Aoede", "name": "Aoede", "gender": "female"},
        {"id": "Puck", "name": "Puck", "gender": "male"},
        {"id": "Charon", "name": "Charon", "gender": "male"},
    ],
    "elevenlabs": [
        {"id": "21m00Tcm4TlvDq8ikWAM", "name": "Rachel", "gender": "female"},
        {"id": "EXAVITQu4vr4xnSDxMaL", "name": "Sarah", "gender": "female"},
        {"id": "pNInz6obpgDQGcFmaJgB", "name": "Adam", "gender": "male"},
        {"id": "nPczCjzI2devNBz1zQrb", "name": "Brian", "gender": "male"},
    ],
}

# Static preview recordings only (no synthesis or API requests on preview).
for voice in VOICE_CATALOG["edge"]:
    voice["sample"] = "https://mail.seslimetin.com/ornek-sesler-data/" + voice["id"] + ".mp3"
for voice in VOICE_CATALOG["gemini"]:
    name = voice["name"].lower().replace("aoede", "aoeda")
    voice["sample"] = f"https://docs.cloud.google.com/static/text-to-speech/docs/audio/chirp3-hd-{name}.wav"
clips = {
    "Rachel": "df6788f9-5c96-470d-8312-aab3b3d8f50a",
    "Sarah": "941b779e-c2ad-48d4-bddb-28d1a68fa27e",
    "Adam": "38a69695-2ca9-4b9e-b9ec-f07ced494a58",
    "Brian": "2dd3e72c-4fd3-42f1-93ea-abc5d4e5aa1d",
}
for voice in VOICE_CATALOG["elevenlabs"]:
    voice["sample"] = (
        "https://storage.googleapis.com/eleven-public-prod/premade/voices/"
        + voice["id"] + "/" + clips[voice["name"]] + ".mp3"
    )


async def _tts_edge(text: str, voice_id: str, filename: str) -> str:
    try:
        out_path = config.AUDIO_DIR / filename
        words = []
        # Stream audio + WordBoundary timestamps in one pass (zero extra API calls).
        comm = edge_tts.Communicate(text, voice_id, boundary="WordBoundary")
        with out_path.open("wb") as f:
            async for chunk in comm.stream():
                if chunk["type"] == "audio":
                    f.write(chunk["data"])
                elif chunk["type"] == "WordBoundary":
                    start_s = chunk["offset"] / 10_000_000
                    dur_s = chunk["duration"] / 10_000_000
                    words.append({"text": chunk["text"], "start": round(start_s, 3), "end": round(start_s + dur_s, 3)})
        if words:
            out_path.with_suffix(".words.json").write_text(json.dumps(words), encoding="utf-8")
        return filename
    except Exception as err:
        raise RuntimeError(f"Edge TTS failed ({type(err).__name__}). Check your internet connection and retry.")


def _tts_gemini(text: str, voice_id: str, filename: str) -> str:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("Gemini TTS is missing GEMINI_API_KEY in backend/.env.")

    # SpeechConfig requires v1beta; google-genai 3.x defaults to v1 where speechConfig is rejected.
    client = genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(api_version="v1beta", timeout=30_000),
    )
    tts_cfg = types.GenerateContentConfig(
        response_modalities=["AUDIO"],
        speech_config=types.SpeechConfig(
            voice_config=types.VoiceConfig(
                prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name=voice_id)
            )
        ),
    )
    try:
        res = client.models.generate_content(
            model="gemini-2.5-flash-preview-tts",
            contents=f"Read the following script aloud exactly as written:\n\n{text}",
            config=tts_cfg,
        )
        audio_bytes = res.candidates[0].content.parts[0].inline_data.data
        out_path = config.AUDIO_DIR / filename
        if audio_bytes[:4] == b"RIFF":
            out_path.write_bytes(audio_bytes)
        else:
            with wave.open(str(out_path), "wb") as wf:
                wf.setnchannels(1)
                wf.setsampwidth(2)
                wf.setframerate(24000)
                wf.writeframes(audio_bytes)
        return filename
    except Exception as err:
        msg = str(err)
        if "429" in msg or "RESOURCE_EXHAUSTED" in msg:
            raise RuntimeError("Gemini TTS rate/quota limit reached. Wait a moment or switch to Edge TTS.")
        if "401" in msg or "403" in msg or "API_KEY_INVALID" in msg:
            raise RuntimeError("Gemini API key was rejected. Check GEMINI_API_KEY in backend/.env.")
        raise RuntimeError(f"Gemini TTS error: {msg[:180]}")


def _tts_elevenlabs(text: str, voice_id: str, filename: str) -> str:
    api_key = os.getenv("ELEVENLABS_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("ElevenLabs is missing ELEVENLABS_API_KEY in backend/.env.")
    body = json.dumps({"text": text, "model_id": "eleven_multilingual_v2"}).encode("utf-8")
    req = urllib.request.Request(
        f"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}",
        data=body,
        headers={
            "xi-api-key": api_key,
            "Content-Type": "application/json",
            "Accept": "audio/mpeg",
            "User-Agent": "Mozilla/5.0",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            (config.AUDIO_DIR / filename).write_bytes(resp.read())
        return filename
    except urllib.error.HTTPError as err:
        if err.code == 401:
            raise RuntimeError("ElevenLabs API key rejected (401 Unauthorized). Check ELEVENLABS_API_KEY in backend/.env.")
        if err.code in (402, 429):
            raise RuntimeError(f"ElevenLabs quota or rate limit reached (HTTP {err.code}). Try Edge TTS or Gemini TTS.")
        detail = err.read().decode("utf-8", "ignore")[:160]
        raise RuntimeError(f"ElevenLabs HTTP {err.code}: {detail}")
    except Exception as err:
        raise RuntimeError(f"ElevenLabs connection failed ({type(err).__name__}).")


async def generate_voice(project_id: str, text: str, provider: str = "edge", voice_id: str = "") -> str:
    provider = provider.lower().strip()
    if provider not in VOICE_CATALOG:
        raise ValueError("Provider must be 'edge', 'gemini', or 'elevenlabs'.")
    valid_ids = [v["id"] for v in VOICE_CATALOG[provider]]
    if voice_id and voice_id not in valid_ids:
        raise ValueError("Unknown voice")
    chosen_voice = voice_id if voice_id in valid_ids else valid_ids[0]
    ext = ".wav" if provider == "gemini" else ".mp3"
    filename = f"{project_id}_{uuid.uuid4().hex[:6]}{ext}"

    if provider == "edge":
        return await _tts_edge(text, chosen_voice, filename)
    if provider == "gemini":
        return await asyncio.to_thread(_tts_gemini, text, chosen_voice, filename)
    return await asyncio.to_thread(_tts_elevenlabs, text, chosen_voice, filename)
