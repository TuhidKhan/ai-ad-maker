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
  useEffect(() => {
    fetchVoiceOptions()
      .then((data) => {
        setCatalog(data);
        setVoiceId(data.edge?.[0]?.id || "");
      })
      .catch((err) => setError(err.message));
  }, []);

  // Switch provider setting and automatically pick that provider's first voice.
  function handleProviderChange(newProvider) {
    setProvider(newProvider);
    setVoiceId(catalog[newProvider]?.[0]?.id || "");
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
      <label htmlFor="provider-select">Voice Provider Setting</label>
      <select id="provider-select" value={provider} onChange={(e) => handleProviderChange(e.target.value)}>
        {Object.keys(catalog).map((key) => (
          <option key={key} value={key}>{PROVIDER_NAMES[key] || key}</option>
        ))}
      </select>

      <label htmlFor="voice-select">Voice Character (2 Female, 2 Male)</label>
      <select id="voice-select" value={voiceId} onChange={(e) => setVoiceId(e.target.value)}>
        {voices.map((v) => (
          <option key={v.id} value={v.id}>{v.name} ({v.gender})</option>
        ))}
      </select>

      {/* key={audioUrl} forces the browser audio player to reload immediately on "Try Again" */}
      {audioUrl && (
        <div style={{ marginTop: "16px" }}>
          <audio key={audioUrl} controls autoPlay src={`${BACKEND_URL}${audioUrl}`} style={{ width: "100%" }} />
        </div>
      )}

      {error && <p className="error">{error}</p>}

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
