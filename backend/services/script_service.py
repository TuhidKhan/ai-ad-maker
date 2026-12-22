import json
import mimetypes
import os
from pathlib import Path
import time
import urllib.request
from dotenv import load_dotenv
from google import genai
from google.genai import types

# Load secret keys from backend/.env into memory when the server starts.
# Why: Keeps GEMINI_API_KEY and GROQ_API_KEY private and out of code.
load_dotenv()

# Reuse Gemini clients per API key instead of rebuilding HTTP pools on every request.
_GEMINI_CLIENTS: dict[str, genai.Client] = {}

# Exact word-count targets for each supported ad duration so scripts fit naturally.
WORD_TARGETS = {
    10: "20-25",
    15: "30-38",
    30: "65-75",
    45: "100-110",
    60: "135-150",
}

# Short, focused prompt keeps token processing fast and aligns captions with script order.
PROMPT_TEMPLATE = """Write a natural, {tone}-tone {seconds}-second product ad voiceover ({word_range} words) and 3 short on-screen captions (max 4 words each, matching start, middle, and end) for: "{description}"{brand_part}{cta_part}.
Reply ONLY with valid JSON:
{{"script": "spoken script here", "overlay_lines": ["caption 1", "caption 2", "caption 3"]}}"""


def _get_gemini_client(api_key: str) -> genai.Client:
    if api_key not in _GEMINI_CLIENTS:
        # 12-second HTTP timeout prevents hanging on stalled connections.
        _GEMINI_CLIENTS[api_key] = genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(timeout=12_000),
        )
    return _GEMINI_CLIENTS[api_key]


def _parse_ai_json(raw_text: str) -> dict:
    # Remove markdown backticks (like ```json) in case the AI wraps its JSON reply.
    cleaned = raw_text.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
    data = json.loads(cleaned)
    script, lines = data["script"], data["overlay_lines"]
    if not isinstance(script, str) or not script.strip() or len(script) > 2500:
        raise ValueError("Invalid script")
    if not isinstance(lines, list) or not 1 <= len(lines) <= 6 or any(
        not isinstance(line, str) or not line.strip() or len(line) > 50 for line in lines
    ):
        raise ValueError("Invalid captions")
    return {"script": script.strip(), "overlay_lines": [line.strip() for line in lines]}


def _call_gemini(prompt: str, api_key: str, photo_path: Path | None = None) -> dict:
    # Use the fast Flash-Lite model with minimal thinking and the uploaded photo so the script matches the real product.
    client = _get_gemini_client(api_key)
    cfg = types.GenerateContentConfig(
        response_mime_type="application/json",
        max_output_tokens=500,
        thinking_config=types.ThinkingConfig(thinking_level="minimal"),
    )
    contents: list | str = prompt
    if photo_path and photo_path.is_file():
        mime = mimetypes.guess_type(str(photo_path))[0] or "image/jpeg"
        contents = [
            types.Part.from_bytes(data=photo_path.read_bytes(), mime_type=mime),
            prompt + " Always match the actual product shown in the image.",
        ]
    last_err = None
    for model_name in ("gemini-3.5-flash-lite", "gemini-3.8-flash"):
        try:
            response = client.models.generate_content(
                model=model_name,
                contents=contents,
                config=cfg,
            )
            return _parse_ai_json(response.text)
        except Exception as err:
            last_err = err
    raise last_err


def _call_groq(prompt: str, api_key: str, photo_path: Path | None = None) -> dict:
    # Try the fast 20B model first with a 12s timeout, falling back to 120B if needed.
    last_err = None
    for model_name in ("openai/gpt-oss-20b", "openai/gpt-oss-120b"):
        try:
            body = json.dumps({
                "model": model_name,
                "messages": [{"role": "user", "content": prompt}],
                "response_format": {"type": "json_object"},
                "max_tokens": 500,
            }).encode("utf-8")
            req = urllib.request.Request(
                "https://api.groq.com/openai/v1/chat/completions",
                data=body,
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                    "User-Agent": "Mozilla/5.0",
                },
            )
            with urllib.request.urlopen(req, timeout=12) as resp:
                result = json.loads(resp.read().decode("utf-8"))
            return _parse_ai_json(result["choices"][0]["message"]["content"])
        except Exception as err:
            last_err = err
    raise last_err


def generate_ad_script(
    description: str,
    provider: str = "auto",
    seconds: int = 15,
    brand_name: str = "",
    cta: str = "",
    tone: str = "Friendly",
    photo_path: Path | None = None,
) -> dict:
    word_range = WORD_TARGETS.get(seconds, "30-38")
    brand_part = f' by "{brand_name.strip()}"' if brand_name.strip() else ""
    cta_part = f', ending with CTA "{cta.strip()}"' if cta.strip() else ""
    prompt = PROMPT_TEMPLATE.format(
        description=description,
        seconds=seconds,
        word_range=word_range,
        tone=(tone or "Friendly").strip().lower(),
        brand_part=brand_part,
        cta_part=cta_part,
    )
    t0 = time.perf_counter()
    for name, writer in (("gemini", _call_gemini), ("groq", _call_groq)):
        key = os.getenv(name.upper() + "_API_KEY", "").strip()
        if key and provider in ("auto", name):
            try:
                out = writer(prompt, key, photo_path)
                return {**out, "provider": name, "elapsed_sec": round(time.perf_counter() - t0, 2)}
            except Exception:
                # Keep raw provider errors private.
                continue
    raise RuntimeError("No valid draft. Check the selected provider key or quota and try again.")
