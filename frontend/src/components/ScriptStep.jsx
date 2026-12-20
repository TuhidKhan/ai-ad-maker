import { useEffect, useState } from "react";
import { approveScript, generateScript } from "../api.js";

export default function ScriptStep({ project, onComplete }) {
  const [script, setScript] = useState("");
  const [overlayLines, setOverlayLines] = useState([]);
  const [provider, setProvider] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Reusable function for both the first load AND the "Try Again" button.
  // Why: Lets the shop owner request new AI scripts until they love the wording.
  async function loadNewScript() {
    setLoading(true);
    setError("");
    try {
      const data = await generateScript(project.project_id);
      setScript(data.script);
      setOverlayLines(data.overlay_lines || []);
      setProvider(data.provider);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  // Generate the first script automatically as soon as Screen 2 opens.
  useEffect(() => {
    loadNewScript();
  }, [project.project_id]);

  // Save the approved script on the server and advance to Step 3 (Voice).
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

      <label htmlFor="script-box">Spoken Voiceover Script</label>
      <textarea
        id="script-box"
        rows={4}
        value={script}
        disabled={loading}
        onChange={(e) => setScript(e.target.value)}
        placeholder={loading ? "AI is writing your script..." : ""}
      />

      {overlayLines.length > 0 && (
        <p><strong>On-screen video captions:</strong> {overlayLines.join("  •  ")}</p>
      )}

      {error && <p className="error">{error}</p>}

      <div className="btn-row">
        <button type="button" className="btn-secondary" onClick={loadNewScript} disabled={loading}>
          {loading ? "Working..." : "Try Again"}
        </button>
        <button type="button" className="btn-primary" onClick={handleApprove} disabled={loading || !script.trim()}>
          Approve Script →
        </button>
      </div>
    </div>
  );
}
