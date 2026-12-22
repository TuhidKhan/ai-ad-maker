import { useState } from "react";
import { approveScript, generateScript } from "../api.js";
import {
  DURATION_OPTIONS,
  countWords,
  estimateSeconds,
  getDurationMeta,
  getLengthWarning,
} from "../durations.js";

const WRITERS = [
  { id: "auto", label: "Auto" },
  { id: "gemini", label: "Gemini" },
  { id: "groq", label: "Groq" },
];

export default function ScriptStep({ project, draft, onDraftChange, onComplete }) {
  const [script, setScript] = useState(project.approved_script || "");
  const [overlayLines, setOverlayLines] = useState(project.overlay_lines || []);
  const [seconds, setSeconds] = useState(draft.targetSeconds || project.target_seconds || 15);
  const [writer, setWriter] = useState("auto");
  const [provider, setProvider] = useState("");
  const [elapsedSec, setElapsedSec] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const words = countWords(script);
  const estSeconds = estimateSeconds(words);
  const meta = getDurationMeta(seconds);
  const warning = getLengthWarning(words, seconds);

  function handleDurationChange(newSeconds) {
    setSeconds(newSeconds);
    onDraftChange({ targetSeconds: newSeconds });
  }

  function updateCaption(index, value) {
    const next = overlayLines.map((old, j) => (index === j ? value : old));
    setOverlayLines(next);
    onDraftChange({ overlayLines: next });
  }

  async function loadNewScript() {
    if (loading) return;
    setLoading(true);
    setError("");
    try {
      const data = await generateScript(project.project_id, writer, seconds);
      const nextLines = data.overlay_lines || [];
      setScript(data.script);
      setOverlayLines(nextLines);
      setProvider(data.provider);
      setElapsedSec(data.elapsed_sec ?? null);
      onDraftChange({ scriptText: data.script, overlayLines: nextLines, targetSeconds: seconds });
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
      const updated = await approveScript(project.project_id, script, overlayLines, seconds);
      onComplete(updated);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const hasDraft = Boolean(script.trim());

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">Write &amp; refine script</h2>
          <p className="mt-1 text-sm text-slate-500">
            Choose your target length and AI writer, then edit the script and captions before approving.
          </p>
        </div>
        {provider && (
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
            {provider}{elapsedSec !== null ? ` · ${elapsedSec}s` : ""}
          </span>
        )}
      </div>

      {/* Compact duration + writer controls */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <span className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500">
            Target duration ({meta.minWords}–{meta.maxWords} words)
          </span>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Script duration">
            {DURATION_OPTIONS.map((opt) => (
              <button
                key={opt.seconds}
                type="button"
                disabled={loading}
                aria-pressed={seconds === opt.seconds}
                onClick={() => handleDurationChange(opt.seconds)}
                className={`pill-btn px-2.5 py-1.5 ${seconds === opt.seconds ? "pill-active" : "pill-idle"}`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500">
            AI writer
          </span>
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1" role="group" aria-label="AI writer">
            {WRITERS.map((w) => (
              <button
                key={w.id}
                type="button"
                disabled={loading}
                aria-pressed={writer === w.id}
                onClick={() => setWriter(w.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition duration-150 cursor-pointer ${
                  writer === w.id
                    ? "bg-white text-indigo-700 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {w.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Loading skeleton while AI writes */}
      {loading ? (
        <div role="status" aria-label="Generating script" className="space-y-3">
          <div className="skeleton h-24" />
          <div className="grid grid-cols-3 gap-2">
            <div className="skeleton h-10" />
            <div className="skeleton h-10" />
            <div className="skeleton h-10" />
          </div>
          <p className="text-xs text-slate-500">Writing your {seconds}s ad script...</p>
        </div>
      ) : (
        <>
          {/* Script editor + live word/time metrics */}
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="script-box" className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Spoken voiceover script
              </label>
              <div className="flex items-center gap-3 text-xs text-slate-500">
                <span><strong className="text-slate-700">{words}</strong> words</span>
                <span>Est. <strong className="text-slate-700">{estSeconds}s</strong> / {seconds}s target</span>
              </div>
            </div>
            <textarea
              id="script-box"
              rows={5}
              maxLength={2500}
              className="studio-input leading-relaxed"
              value={script}
              onChange={(e) => {
                setScript(e.target.value);
                onDraftChange({ scriptText: e.target.value });
              }}
              placeholder="Click Generate Script to create a draft, or type your own script here."
            />
          </div>

          {warning && <p role="status" className="alert-warn">{warning}</p>}

          {/* Editable on-screen captions */}
          {overlayLines.length > 0 && (
            <div>
              <span className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                On-screen video captions
              </span>
              <div className="grid gap-2.5 sm:grid-cols-3">
                {overlayLines.map((line, i) => (
                  <input
                    key={i}
                    type="text"
                    maxLength={50}
                    aria-label={`Caption ${i + 1}`}
                    className="studio-input text-xs"
                    value={line}
                    onChange={(e) => updateCaption(i, e.target.value)}
                  />
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {error && (
        <div role="alert" className="alert-error flex items-center justify-between gap-3">
          <span>{error}</span>
          <button type="button" className="btn-secondary py-1 px-2.5 text-xs shrink-0" onClick={loadNewScript}>
            Retry
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <button
          type="button"
          className={hasDraft ? "btn-secondary" : "btn-primary"}
          onClick={loadNewScript}
          disabled={loading}
        >
          {loading ? "Generating..." : hasDraft ? "Try Again" : "Generate Script"}
        </button>

        {hasDraft && (
          <button
            type="button"
            className="btn-primary"
            onClick={handleApprove}
            disabled={loading || !overlayLines.length || overlayLines.some((l) => !l.trim())}
          >
            Approve Script →
          </button>
        )}
      </div>
    </div>
  );
}
