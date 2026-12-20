import { useState } from "react";
import { approveScript, generateScript } from "../api.js";

export default function ScriptStep({ project, onComplete }) {
  const [script, setScript] = useState("");
  const [overlayLines, setOverlayLines] = useState([]);
  const [seconds, setSeconds] = useState(15);
  const [writer, setWriter] = useState("auto");
  const [provider, setProvider] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Reusable function for both the first load AND the "Try Again" button.
  // Why: Lets the shop owner request new AI scripts until they love the wording.
  async function loadNewScript() {
    setLoading(true);
    setError("");
    try {
      const data = await generateScript(project.project_id, writer, seconds);
      setScript(data.script);
      setOverlayLines(data.overlay_lines || []);
      setProvider(data.provider);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  // Save the edited draft only when the owner approves it.
  async function handleApprove() {
    setLoading(true);
    setError("");
    try {
      const updated = await approveScript(project.project_id, script, overlayLines);
      onComplete(updated);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <h2>Make the script yours</h2>
      {loading && <div role="status" aria-label="Working" className="skeleton" />}
      <p>Product: <strong>{project.description}</strong> {provider && <em>(via {provider})</em>}</p>

      <p>Length and writer apply to the next draft. Regenerating replaces your edits.</p>
      <label>Target length
        <select value={seconds} disabled={loading} onChange={e=>setSeconds(Number(e.target.value))}>
          {[15,30,45,60].map(n=><option key={n} value={n}>{n}s</option>)}
        </select>
      </label>
      <label>Script writer
        <select value={writer} disabled={loading} onChange={e => setWriter(e.target.value)}>
          <option value="auto">Auto (Gemini, then Groq)</option>
          <option value="gemini">Gemini</option><option value="groq">Groq</option>
        </select>
      </label>
      <label htmlFor="script-box">Spoken Voiceover Script</label>
      <textarea
        id="script-box"
        maxLength={2000} rows={4}
        value={script}
        disabled={loading}
        onChange={(e) => setScript(e.target.value)}
        placeholder={loading ? "AI is writing your script..." : "Generate a draft, then edit the words here."}
      />

      {/* Let the owner approve exactly what the video will show. */}
      {overlayLines.map((line,i) => <label key={i}>Caption {i+1}
        <input value={line} maxLength={50} disabled={loading}
          onChange={e => setOverlayLines(overlayLines.map((old,j) => i===j ? e.target.value : old))} />
      </label>)}
      {error && <p role="alert" className="error">{error}</p>}

      <div className="btn-row">
        <button type="button" className="btn-secondary" onClick={loadNewScript} disabled={loading}>
          {loading ? "Working..." : provider ? "Try Again" : "Generate Script"}
        </button>
        <button type="button" className="btn-primary" onClick={handleApprove} disabled={loading || !script.trim() || !overlayLines.length || overlayLines.some(line => !line.trim())}>
          Approve Script →
        </button>
      </div>
    </div>
  );
}
