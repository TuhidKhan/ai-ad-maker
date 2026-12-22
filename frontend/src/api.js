// Relative URLs work both behind Vite and in the single Render service.
// Translate connection failures and non-JSON proxy errors into useful next steps.
async function request(url, options) {
  let response;
  try {
    response = await fetch(url, options);
  } catch (err) {
    if (err?.name === "TimeoutError" || err?.name === "AbortError") {
      throw Error("The request timed out. Please try again or switch providers.");
    }
    throw Error("Cannot reach the server. Check your connection and retry.");
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw Error(typeof body.detail === "string" ? body.detail :
      "The server could not complete this step. Check your input and try again.");
  }
  return response;
}

export const BACKEND_URL = "";

// Ask the backend /health endpoint if the server is awake.
export async function checkBackendHealth() {
  const res = await request(`${BACKEND_URL}/health`, { signal: AbortSignal.timeout(8000) });
  return res.json();
}

// Send the product photo, description, duration, and brand/contact details to POST /upload.
export async function uploadProduct(photoFile, description, targetSeconds = 15, details = {}) {
  const formData = new FormData();
  formData.append("photo", photoFile);
  formData.append("description", description);
  formData.append("target_seconds", String(targetSeconds));
  formData.append("brand_name", details.brandName || "");
  formData.append("whatsapp", details.whatsapp || "");
  formData.append("email", details.email || "");
  formData.append("cta", details.cta ?? "Shop Now");
  formData.append("tone", details.tone || "Friendly");

  const res = await request(`${BACKEND_URL}/upload`, { method: "POST", body: formData });
  return res.json();
}

// Ask the backend AI (Auto, Gemini, or Groq) to write a fresh script + 3 video captions.
export async function generateScript(projectId, provider, seconds) {
  const res = await request(
    `${BACKEND_URL}/script/generate/${projectId}?provider=${provider}&seconds=${seconds}`,
    { method: "POST", signal: AbortSignal.timeout(25000) }
  );
  return res.json();
}

// Save the chosen script and target duration into projects.json ONLY after the shop owner approves.
export async function approveScript(projectId, script, overlayLines, targetSeconds = 15) {
  const res = await request(`${BACKEND_URL}/script/approve`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      project_id: projectId,
      script,
      overlay_lines: overlayLines,
      target_seconds: Number(targetSeconds),
    }),
  });
  return res.json();
}

// Fetch our 3 voice providers (edge, gemini, elevenlabs) and their 2 female + 2 male voices.
export async function fetchVoiceOptions() {
  const res = await request(`${BACKEND_URL}/voice/options`);
  return res.json();
}

// Generate an audio recording of the project's approved script with the chosen provider & voice.
export async function generateVoice(projectId, provider, voiceId) {
  const res = await request(`${BACKEND_URL}/voice/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ project_id: projectId, provider, voice_id: voiceId }),
  });
  return res.json();
}

// Save the chosen voice recording into projects.json ONLY after the shop owner approves it.
export async function approveVoice(projectId, audioFilename) {
  const res = await request(`${BACKEND_URL}/voice/approve`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ project_id: projectId, audio_filename: audioFilename }),
  });
  return res.json();
}

// Start background FFmpeg job on the backend.
export async function generateVideo(projectId, music = true) {
  const res = await request(`${BACKEND_URL}/video/generate/${projectId}?music=${music}`, { method: "POST" });
  return res.json();
}

// Poll until the background FFmpeg render job completes or fails.
export async function pollVideo(id, show) {
  for (let i = 0; i < 600; i++) {
    await new Promise((resolve) => setTimeout(resolve, 600));
    const response = await request(`/video/jobs/${id}`);
    const data = await response.json();
    if (!response.ok || data.status === "failed") throw Error(data.detail || data.message);
    if (data.status === "done") return data;
    show(data.message, data.progress ?? 5);
  }
  throw Error("The render took too long. Please retry.");
}

export async function approveVideo(id, filename) {
  await request("/video/approve/" + id + "?filename=" + encodeURIComponent(filename), { method: "POST" });
}
