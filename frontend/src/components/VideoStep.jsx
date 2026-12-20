import { useEffect, useState } from "react";
import { BACKEND_URL, generateVideo } from "../api.js";

export default function VideoStep({ project, onRestart }) {
  const [videoUrl, setVideoUrl] = useState("");
  const [videoFilename, setVideoFilename] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Start building the final MP4 automatically when Screen 4 opens.
  async function runBuild() {
    setLoading(true);
    setError("");
    try {
      const data = await generateVideo(project.project_id);
      setVideoUrl(`${BACKEND_URL}${data.video_url}`);
      setVideoFilename(data.video_filename);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    runBuild();
  }, [project.project_id]);

  // Download the MP4 directly to the user's computer instead of opening a new browser tab.
  // Why Blob: Browsers ignore the HTML "download" attribute across different ports (5173 vs 8000).
  async function handleDownload() {
    const res = await fetch(videoUrl);
    const blob = await res.blob();
    const localUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = localUrl;
    link.download = videoFilename || `ad_${project.project_id}.mp4`;
    link.click();
    URL.revokeObjectURL(localUrl);
  }

  return (
    <div>
      <h2>Review your ad</h2>
      {loading && <div role="status" aria-label="Working" className="skeleton" />}

      {/* Clear working message required by the PDF so the screen never looks frozen */}
      {loading && (
        <p style={{ background: "#eff6ff", padding: "16px", borderRadius: "8px", fontWeight: 600 }}>
          ⏳ Building your video... Adding smooth zoom, timed captions, and voiceover (about 5–10 seconds)...
        </p>
      )}

      {!loading && videoUrl && (
        <div>
          <video controls autoPlay src={videoUrl} style={{ width: "100%", borderRadius: "10px", marginTop: "8px" }} />
          <div className="btn-row">
            <button type="button" className="btn-primary" onClick={handleDownload}>
              ⬇ Download Video (.mp4)
            </button>
            <button type="button" className="btn-secondary" onClick={onRestart}>
              + Make Another Ad
            </button>
          </div>
        </div>
      )}

      {error && (
        <div>
          <p className="error">{error}</p>
          <button type="button" className="btn-secondary" onClick={runBuild}>Retry Video Build</button>
        </div>
      )}
    </div>
  );
}
