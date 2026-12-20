import { useEffect, useState } from "react";
import { BACKEND_URL, generateVideo, pollVideo, approveVideo } from "../api.js";

export default function VideoStep({ project, onRestart }) {
  const [videoUrl, setVideoUrl] = useState("");
  const [videoFilename, setVideoFilename] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Start building the final MP4 automatically when Screen 4 opens.
  const [message,setMessage] = useState("");
  const [approved,setApproved] = useState(false);
  async function runBuild() {
    setLoading(true);
    setError("");
    try {
      setMessage("Preparing the video...");
      setVideoUrl("");
      setApproved(false);
      const {jobId} = await generateVideo(project.project_id);
      const data = await pollVideo(jobId,setMessage);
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
  async function handleApprove() {
    try {
      await approveVideo(project.project_id,videoFilename);
      setApproved(true);
      setError("");
    } catch(err) { setError(err.message); }
  }

  return (
    <div>
      <h2>Review your ad</h2>
      {loading && <div role="status"><div className="skeleton"/><p>{message}</p></div>}
      {videoUrl && <video className="aspect-video w-full rounded-xl bg-black" controls playsInline src={videoUrl} />}
      {error && <p role="alert" className="error">{error}</p>}
      {!loading && <div className="btn-row">
        <button className="btn-secondary" onClick={onRestart}>Make Another Ad</button>
        <button className="btn-secondary" onClick={runBuild}>Try Again</button>
        {videoUrl && (approved
          ? <a className="download btn-primary" download={videoFilename} href={videoUrl}>Download MP4</a>
          : <button className="btn-primary" onClick={handleApprove}>Approve Video</button>)}
      </div>}
    </div>
  );
}
