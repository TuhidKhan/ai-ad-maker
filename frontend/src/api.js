// Keep our backend server address in one place so every screen uses it cleanly.
// Why: If the server port ever changes, we only update this single line.
export const BACKEND_URL = "";

// Ask the backend /health endpoint if the server is awake.
// Why: Gives instant visual proof that React and FastAPI can talk to each other.
export async function checkBackendHealth() {
  const res = await fetch(`${BACKEND_URL}/health`, {signal: AbortSignal.timeout(8000)});
  if (!res.ok) throw new Error("Backend did not reply with 200 OK");
  return res.json();
}

// Send the product photo and one-line text together to POST /upload.
// Why FormData: JSON can only carry text; FormData packs real image files + text together.
export async function uploadProduct(photoFile, description) {
  const formData = new FormData();
  formData.append("photo", photoFile);
  formData.append("description", description);

  const res = await fetch(`${BACKEND_URL}/upload`, { method: "POST", body: formData });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || "Upload failed");
  return data;
}

// Ask the backend AI (Gemini first, Groq backup) to write a fresh script + 3 video captions.
export async function generateScript(projectId, provider, seconds) {
  const res = await fetch(`${BACKEND_URL}/script/generate/${projectId}?provider=${provider}&seconds=${seconds}`, { method: "POST" });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || "Script generation failed");
  return data;
}

// Save the chosen script into projects.json ONLY after the shop owner clicks "Approve".
export async function approveScript(projectId, script, overlayLines) {
  const res = await fetch(`${BACKEND_URL}/script/approve`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ project_id: projectId, script, overlay_lines: overlayLines }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || "Approving script failed");
  return data;
}

// Fetch our 3 voice providers (edge, gemini, elevenlabs) and their 2 female + 2 male voices.
export async function fetchVoiceOptions() {
  const res = await fetch(`${BACKEND_URL}/voice/options`);
  if (!res.ok) throw new Error("Could not load voice options");
  return res.json();
}

// Generate an audio recording of the project's approved script with the chosen provider & voice.
export async function generateVoice(projectId, provider, voiceId) {
  const res = await fetch(`${BACKEND_URL}/voice/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ project_id: projectId, provider, voice_id: voiceId }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || "Voice generation failed");
  return data;
}

// Save the chosen voice recording into projects.json ONLY after the shop owner approves it.
export async function approveVoice(projectId, audioFilename) {
  const res = await fetch(`${BACKEND_URL}/voice/approve`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ project_id: projectId, audio_filename: audioFilename }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || "Approving voice failed");
  return data;
}

// Ask FFmpeg on the backend to combine photo zoom + timed captions + approved voice into an MP4.
export async function generateVideo(projectId) {
  const res = await fetch(`${BACKEND_URL}/video/generate/${projectId}`, { method: "POST" });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || "Video creation failed");
  return data;
}





// The first response only gives us a ticket. Poll until the file exists.
export async function pollVideo(id, show) {
  for (let i=0; i<420; i++) {
    await new Promise(resolve => setTimeout(resolve, 1000));
    const response = await fetch("/video/jobs/" + id);
    const data = await response.json();
    if (!response.ok || data.status === "failed") throw Error(data.detail || data.message);
    if (data.status === "done") return data;
    show(data.message);
  }
  throw Error("The render took too long. Please retry.");
}

export async function approveVideo(id, filename) {
  const response = await fetch("/video/approve/" + id + "?filename=" + encodeURIComponent(filename), {method:"POST"});
  if (!response.ok) throw Error("Could not save approval. Please render again.");
}
