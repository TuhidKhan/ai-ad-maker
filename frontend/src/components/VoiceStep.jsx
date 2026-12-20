import { useEffect, useState } from "react";
import { BACKEND_URL, approveVoice, fetchVoiceOptions, generateVoice } from "../api.js";

const PROVIDER_NAMES = {
  edge: "Microsoft Edge TTS (Free)",
  gemini: "Google Gemini TTS",
  elevenlabs: "ElevenLabs TTS",
};

export default function VoiceStep({ project, onComplete }) {
  const [catalog, setCatalog] = useState({});
  const [provider, setProvider] = useState("edge");
  const [voiceId, setVoiceId] = useState("");
  const [audioFilename, setAudioFilename] = useState("");
  // 144 words per minute is a guide. The recording gives the real time.
  const estimate = Math.ceil(project.approved_script.trim().split(/\s+/).length / 2.4);
  const [duration, setDuration] = useState(null);
  const [audioUrl, setAudioUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Load the 3 providers and 12 voices from the backend as soon as Screen 3 opens.
  function loadCatalog() {
    fetchVoiceOptions()
      .then((data) => {
        setCatalog(data);
        setVoiceId(data.edge?.[0]?.id || "");
      })
      .catch((err) => setError(err.message));
  }
  useEffect(loadCatalog, []);

  // Switch provider setting and automatically pick that provider's first voice.
  // Never approve a recording from a different card.
  function choose(id) {
    setVoiceId(id);
    setAudioFilename("");
    setAudioUrl("");
    setError("");
  }

  function handleProviderChange(newProvider) {
    setProvider(newProvider);
    choose(catalog[newProvider]?.[0]?.id || "");
  }

  // Generate (or "Try Again") the voiceover audio file for the approved script.
  async function handleGenerateVoice() {
    setLoading(true);
    setError("");
    try {
      const data = await generateVoice(project.project_id, provider, voiceId);
      setDuration(data.duration);
      setAudioFilename(data.audio_filename);
      setAudioUrl(data.audio_url);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  // Lock in the approved voice file and move to Step 4 (Final Video).
  async function handleApprove() {
    setLoading(true);
    setError("");
    try {
      const updated = await approveVoice(project.project_id, audioFilename);
      onComplete(updated);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const voices = catalog[provider] || [];

  return (
    <div>
      <h2>Find the right voice</h2>
      {loading && <div role="status" aria-label="Working" className="skeleton" />}
      <p><strong>Approved Script:</strong> "{project.approved_script}"</p>

      <p>Estimated length {estimate}s {audioUrl && <strong> / Recorded {duration}s</strong>}</p>
      {!voices.length && !error && <div className="skeleton" role="status" aria-label="Loading voices" />}
      <label htmlFor="provider-select">Voice Provider Setting</label>
      <select id="provider-select" disabled={loading} value={provider} onChange={(e) => handleProviderChange(e.target.value)}>
        {Object.keys(catalog).map((key) => (
          <option key={key} value={key}>{PROVIDER_NAMES[key] || key}</option>
        ))}
      </select>

      <div className="grid sm:grid-cols-2 gap-3 mt-5">
        {voices.map(voice => <div key={voice.id}
          className={"rounded-xl border p-3 min-w-0 " + (voice.id===voiceId ? "border-indigo-600 bg-indigo-50" : "border-gray-200")}>
          <button className="w-full text-left capitalize" disabled={loading}
            aria-pressed={voice.id===voiceId} onClick={()=>choose(voice.id)}>
            {voice.name} / {voice.gender} {voice.id===voiceId && "(selected)"}
          </button>
          <audio className="w-full" controls preload="none" aria-label={"Preview "+voice.name}
            src={voice.sample} onError={()=>setError("Sample unavailable. You can still generate a recording.")} />
        </div>)}
      </div>
      <p>Previews play existing clips. Only Generate Voice sends your script.</p>
      {/* key={audioUrl} forces the browser audio player to reload immediately on "Try Again" */}
      {audioUrl && (
        <div style={{ marginTop: "16px" }}>
          <audio key={audioUrl} controls autoPlay src={`${BACKEND_URL}${audioUrl}`} style={{ width: "100%" }} />
        </div>
      )}

      {error && <p role="alert" className="error">{error}</p>}

      {!voices.length && error && <button onClick={loadCatalog} className="btn-secondary">Retry voices</button>}
      <div className="btn-row">
        <button type="button" className="btn-secondary" onClick={handleGenerateVoice} disabled={loading || !voiceId}>
          {loading ? "Generating Voice..." : audioUrl ? "Try Again (Regenerate Voice)" : "Generate Voice"}
        </button>
        {audioFilename && (
          <button type="button" className="btn-primary" onClick={handleApprove} disabled={loading}>
            Approve Voice & Make Video →
          </button>
        )}
      </div>
    </div>
  );
}
