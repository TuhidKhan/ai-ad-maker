import json
import asyncio
import os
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
# Why: Lets the user switch provider + voice like a setting in the app.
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


# Static recordings only. No synthesis or API requests on preview.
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
    voice["sample"] = ("https://storage.googleapis.com/eleven-public-prod/premade/voices/"
                       + voice["id"] + "/" + clips[voice["name"]] + ".mp3")


async def _tts_edge(text: str, voice_id: str, filename: str) -> str:
    # Generate MP3 speech with Microsoft Edge TTS (no API key required).
    # Why: Gives unlimited free voice generation for fast testing.
    await edge_tts.Communicate(text, voice_id).save(str(config.AUDIO_DIR / filename))
    return filename


def _tts_gemini(text: str, voice_id: str, filename: str) -> str:
    # Generate WAV speech using Google Gemini TTS and GEMINI_API_KEY.
    # Why: Reuses your Gemini key to produce expressive AI voices.
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("Missing GEMINI_API_KEY in backend/.env")
    client = genai.Client(api_key=api_key)
    tts_cfg = types.GenerateContentConfig(
        response_modalities=["AUDIO"],
        speech_config=types.SpeechConfig(
            voice_config=types.VoiceConfig(
                prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name=voice_id)
            )
        ),
    )
    last_err = None
    for model_name in ["gemini-3.8-flash-tts", "gemini-2.5-flash-preview-tts"]:
        try:
            res = client.models.generate_content(model=model_name, contents=text, config=tts_cfg)
            audio_bytes = res.candidates[0].content.parts[0].inline_data.data
            out_path = config.AUDIO_DIR / filename
            # Write directly if already a WAV header ("RIFF"), otherwise wrap raw 24kHz PCM in WAV.
            # Why: Newer Gemini TTS returns full WAV; older preview returns raw PCM audio bytes.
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
            last_err = err
    raise RuntimeError(f"Gemini TTS failed: {last_err}")


def _tts_elevenlabs(text: str, voice_id: str, filename: str) -> str:
    # Call ElevenLabs API using ELEVENLABS_API_KEY and save the MP3 audio.
    # Why: Provides realistic ElevenLabs voices using standard Python networking (no extra packages).
    api_key = os.getenv("ELEVENLABS_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("Missing ELEVENLABS_API_KEY in backend/.env")
    body = json.dumps({"text": text, "model_id": "eleven_multilingual_v2"}).encode("utf-8")
    req = urllib.request.Request(
        f"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}",
        data=body,
        headers={"xi-api-key": api_key, "Content-Type": "application/json", "User-Agent": "Mozilla/5.0"},
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        (config.AUDIO_DIR / filename).write_bytes(resp.read())
    return filename


async def generate_voice(project_id: str, text: str, provider: str = "edge", voice_id: str = "") -> str:
    # Check provider + voice setting, pick a unique filename, and call the matching voice engine.
    # Why: Unique filenames stop browsers from replaying old cached audio when clicking "Try Again".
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
