import json
import os
import urllib.request
from dotenv import load_dotenv
from google import genai

# Load secret keys from backend/.env into memory when the server starts.
# Why: Keeps GEMINI_API_KEY and GROQ_API_KEY private and out of code.
load_dotenv()

# Our instruction (prompt) telling the AI to act like an ad writer and reply in JSON.
# Why JSON: We need BOTH a spoken script (for voice) AND 3 short text lines (for the video screen).
PROMPT_TEMPLATE = """You are a friendly marketing writer for small shops.
Product description: "{description}"
Write a catchy {seconds}-second voiceover script (aim for {words} words) and 3 short on-screen captions (max 5 words each).
Reply ONLY with valid JSON in this exact shape:
{{"script": "spoken script here", "overlay_lines": ["caption 1", "caption 2", "caption 3"]}}"""


def _parse_ai_json(raw_text: str) -> dict:
    # Remove markdown backticks (like ```json) in case the AI wraps its JSON reply.
    # Why: Python's json.loads() crashes if extra backticks sit around the JSON braces.
    cleaned = raw_text.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
    data = json.loads(cleaned)
    # Invalid replies should trigger Auto fallback, never become speech.
    script, lines = data["script"], data["overlay_lines"]
    if not isinstance(script, str) or not script.strip() or len(script)>2000:
        raise ValueError("Invalid script")
    if not isinstance(lines, list) or not 1 <= len(lines) <= 6 or any(
        not isinstance(line, str) or not line.strip() or len(line)>50 for line in lines
    ):
        raise ValueError("Invalid captions")
    return {"script": script.strip(), "overlay_lines": [line.strip() for line in lines]}


def _call_gemini(prompt: str, api_key: str) -> dict:
    # Send our prompt to Google's free gemini-2.5-flash model and ask for JSON back.
    # Why: Gemini is fast, free, and great at natural marketing scripts.
    client = genai.Client(api_key=api_key)
    response = client.models.generate_content(
        model="gemini-2.5-flash",
        contents=prompt,
        config={"response_mime_type": "application/json"},
    )
    return _parse_ai_json(response.text)


def _call_groq(prompt: str, api_key: str) -> dict:
    # Send the same prompt to Groq's free Llama 3.3 model using built-in Python networking.
    # Why: Acts as an automatic backup if Gemini is unavailable or hits a rate limit.
    body = json.dumps({
        "model": "llama-3.3-70b-versatile",
        "messages": [{"role": "user", "content": prompt}],
        "response_format": {"type": "json_object"},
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
    with urllib.request.urlopen(req, timeout=20) as resp:
        result = json.loads(resp.read().decode("utf-8"))
    return _parse_ai_json(result["choices"][0]["message"]["content"])


def generate_ad_script(description, provider="auto", seconds=15):
    prompt = PROMPT_TEMPLATE.format(description=description, seconds=seconds, words=round(seconds*2.4))
    for name, writer in [("gemini", _call_gemini), ("groq", _call_groq)]:
        key = os.getenv(name.upper() + "_API_KEY", "").strip()
        if key and provider in ("auto", name):
            try:
                return {**writer(prompt, key), "provider": name}
            except Exception:
                # Keep raw provider errors private.
                continue
    raise RuntimeError("No valid draft. Check the selected provider key or quota and try again.")
