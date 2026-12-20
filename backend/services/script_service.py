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
Write a catchy 15-second voiceover script (2 to 3 short sentences, max 40 words) and 3 short on-screen captions (max 5 words each).
Reply ONLY with valid JSON in this exact shape:
{{"script": "spoken script here", "overlay_lines": ["caption 1", "caption 2", "caption 3"]}}"""


def _parse_ai_json(raw_text: str) -> dict:
    # Remove markdown backticks (like ```json) in case the AI wraps its JSON reply.
    # Why: Python's json.loads() crashes if extra backticks sit around the JSON braces.
    cleaned = raw_text.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
    data = json.loads(cleaned)
    return {
        "script": str(data["script"]).strip(),
        "overlay_lines": [str(line).strip() for line in data.get("overlay_lines", [])[:3]],
    }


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


def generate_ad_script(description: str) -> dict:
    # Try Gemini first; if Gemini fails or has no key, fall back to Groq automatically.
    # Why: Using two keys gives us high reliability so one busy service never stops us.
    prompt = PROMPT_TEMPLATE.format(description=description)
    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    groq_key = os.getenv("GROQ_API_KEY", "").strip()

    if gemini_key:
        try:
            return {**_call_gemini(prompt, gemini_key), "provider": "gemini"}
        except Exception:
            if not groq_key:
                raise
    if groq_key:
        return {**_call_groq(prompt, groq_key), "provider": "groq"}

    raise RuntimeError("No API key found. Add GEMINI_API_KEY or GROQ_API_KEY in backend/.env")
