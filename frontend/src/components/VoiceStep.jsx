import { useEffect, useRef, useState } from "react";
import { BACKEND_URL, approveVoice, fetchVoiceOptions, generateVoice } from "../api.js";
import { countWords, estimateSeconds } from "../durations.js";

const PROVIDER_NAMES = {
  edge: "Edge TTS (Free)",
  gemini: "Gemini TTS",
  elevenlabs: "ElevenLabs",
};

export default function VoiceStep({ project, draft, onDraftChange, onComplete }) {
  const [catalog, setCatalog] = useState({});
  const [provider, setProvider] = useState("edge");
  const [voiceId, setVoiceId] = useState("");
  const [audioFilename, setAudioFilename] = useState("");
  const [duration, setDuration] = useState(null);
  const [audioUrl, setAudioUrl] = useState("");
  const [playingSampleId, setPlayingSampleId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const sampleAudioRef = useRef(null);

  const targetSeconds = draft.targetSeconds || project.target_seconds || 15;
  const estSeconds = estimateSeconds(countWords(project.approved_script));

  function loadCatalog() {
    fetchVoiceOptions()
      .then((data) => {
        setCatalog(data);
        setVoiceId(data.edge?.[0]?.id || "");
      })
      .catch((err) => setError(err.message));
  }

  useEffect(() => {
    loadCatalog();
    return () => sampleAudioRef.current?.pause();
  }, []);

  function choose(id) {
    setVoiceId(id);
    setAudioFilename("");
    setAudioUrl("");
    setDuration(null);
    setError("");
    onDraftChange({ recordedSeconds: null });
  }

  function handleProviderChange(newProvider) {
    setProvider(newProvider);
    choose(catalog[newProvider]?.[0]?.id || "");
  }

  // Play prerecorded sample clips without calling any synthesis API.
  function toggleSample(voice) {
    if (!sampleAudioRef.current) return;
    if (playingSampleId === voice.id) {
      sampleAudioRef.current.pause();
      setPlayingSampleId("");
      return;
    }
    sampleAudioRef.current.src = voice.sample;
    sampleAudioRef.current.play().catch(() => {
      setPlayingSampleId("");
      setError("Sample preview unavailable. You can still generate your voiceover.");
    });
    setPlayingSampleId(voice.id);
  }

  async function handleGenerateVoice() {
    if (loading) return;
    sampleAudioRef.current?.pause();
    setPlayingSampleId("");
    setLoading(true);
    setError("");
    try {
      const data = await generateVoice(project.project_id, provider, voiceId);
      setDuration(data.duration);
      setAudioFilename(data.audio_filename);
      setAudioUrl(data.audio_url);
      onDraftChange({ recordedSeconds: data.duration });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleApprove() {
    if (loading) return;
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
  const diff = duration !== null ? Math.abs(duration - targetSeconds) : 0;
  const durationWarning =
    duration !== null && diff > Math.max(3, targetSeconds * 0.25)
      ? `Recorded voice is ${duration}s vs your ${targetSeconds}s target. You can Try Again with another voice or keep it—spoken words will never be cut off.`
      : "";

  return (
    <div className="space-y-6">
      <audio ref={sampleAudioRef} onEnded={() => setPlayingSampleId("")} className="hidden" />

      <div>
        <h2 className="text-xl font-semibold tracking-tight text-slate-900">Select a voice</h2>
        <p className="mt-1 text-sm text-slate-500">
          Preview voices below, then generate and listen to your script before approving.
        </p>
      </div>

      {/* Approved script summary + timing */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
        <p className="leading-relaxed">"{project.approved_script}"</p>
        <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-500">
          <span>Target: <strong className="text-slate-700">{targetSeconds}s</strong></span>
          <span>Estimated: <strong className="text-slate-700">{estSeconds}s</strong></span>
          {duration !== null && (
            <span>Actual recorded: <strong className="text-indigo-700">{duration}s</strong></span>
          )}
        </div>
      </div>

      {/* Engine tabs */}
      <div>
        <span className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500">
          Voice engine
        </span>
        <div className="inline-flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1">
          {Object.keys(catalog).map((key) => (
            <button
              key={key}
              type="button"
              disabled={loading}
              aria-pressed={provider === key}
              onClick={() => handleProviderChange(key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition duration-150 cursor-pointer ${
                provider === key
                  ? "bg-white text-indigo-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {PROVIDER_NAMES[key] || key}
            </button>
          ))}
        </div>
      </div>

      {/* 2 Female + 2 Male voice cards */}
      {!voices.length && !error ? (
        <div className="grid sm:grid-cols-2 gap-3">
          <div className="skeleton h-16" />
          <div className="skeleton h-16" />
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-3">
          {voices.map((voice) => {
            const selected = voice.id === voiceId;
            const playing = playingSampleId === voice.id;
            return (
              <div
                key={voice.id}
                className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 transition duration-150 ${
                  selected
                    ? "border-indigo-600 bg-indigo-50/60"
                    : "border-slate-200 bg-white hover:border-slate-300"
                }`}
              >
                <button
                  type="button"
                  disabled={loading}
                  aria-pressed={selected}
                  onClick={() => choose(voice.id)}
                  className="flex-1 text-left cursor-pointer"
                >
                  <div className="text-sm font-semibold text-slate-900">{voice.name}</div>
                  <div className="text-xs capitalize text-slate-500">
                    {voice.gender} {selected ? "· Selected" : ""}
                  </div>
                </button>
                <button
                  type="button"
                  aria-label={`${playing ? "Stop" : "Preview"} ${voice.name}`}
                  onClick={() => toggleSample(voice)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {playing ? "Stop" : "Preview"}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {loading && <div role="status" aria-label="Generating voice" className="skeleton h-14" />}

      {/* Generated voiceover player */}
      {!loading && audioUrl && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5">
          <div className="mb-2 text-xs font-semibold text-indigo-800">
            Generated voiceover ({duration}s)
          </div>
          <audio key={audioUrl} controls autoPlay src={`${BACKEND_URL}${audioUrl}`} className="w-full" />
        </div>
      )}

      {durationWarning && <p role="status" className="alert-warn">{durationWarning}</p>}
      {error && <p role="alert" className="alert-error">{error}</p>}
      {!voices.length && error && (
        <button type="button" onClick={loadCatalog} className="btn-secondary">
          Retry loading voices
        </button>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <button
          type="button"
          className={audioFilename ? "btn-secondary" : "btn-primary"}
          onClick={handleGenerateVoice}
          disabled={loading || !voiceId}
        >
          {loading ? "Generating..." : audioUrl ? "Try Again" : "Generate Voice"}
        </button>

        {audioFilename && (
          <button type="button" className="btn-primary" onClick={handleApprove} disabled={loading}>
            Approve Voice &amp; Make Video →
          </button>
        )}
      </div>
    </div>
  );
}
