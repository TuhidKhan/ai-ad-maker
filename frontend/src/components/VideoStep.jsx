import { useEffect, useState } from "react";
import { BACKEND_URL, approveVideo, generateVideo, pollVideo } from "../api.js";

export default function VideoStep({ project, onApproved, onRestart }) {
  const [videoUrl, setVideoUrl] = useState("");
  const [videoFilename, setVideoFilename] = useState("");
  const [musicEnabled, setMusicEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [message, setMessage] = useState("Preparing the video...");
  const [approved, setApproved] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!loading) return;
    setElapsed(0);
    const id = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [loading]);

  async function runBuild(withMusic = musicEnabled) {
    setLoading(true);
    setError("");
    setVideoUrl("");
    setApproved(false);
    setProgress(5);
    setMessage("Queuing your render...");
    try {
      const { jobId } = await generateVideo(project.project_id, withMusic);
      const data = await pollVideo(jobId, (msg, pct) => {
        setMessage(msg);
        setProgress(pct);
      });
      setProgress(100);
      setVideoUrl(`${BACKEND_URL}${data.video_url}`);
      setVideoFilename(data.video_filename);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    runBuild(musicEnabled);
  }, [project.project_id]);

  function handleMusicToggle() {
    const next = !musicEnabled;
    setMusicEnabled(next);
    if (!loading) runBuild(next);
  }

  async function handleApprove() {
    try {
      await approveVideo(project.project_id, videoFilename);
      setApproved(true);
      setError("");
      onApproved?.();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">Your advertisement video</h2>
          <p className="mt-1 text-sm text-slate-500">
            Review the overlays, synchronized script, and background music, then approve to download.
          </p>
        </div>

        <label className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={musicEnabled}
            disabled={loading}
            onChange={handleMusicToggle}
            className="size-4 accent-indigo-600 cursor-pointer"
          />
          Background music (105 BPM)
        </label>
      </div>

      {loading && (
        <div role="status" aria-live="polite" className="rounded-2xl border border-slate-200 bg-slate-50 p-6 space-y-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
            <span>{message}</span>
            <span className="tabular-nums text-indigo-700">{progress}% · {elapsed}s</span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-indigo-600 transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="skeleton h-40" />
          <p className="text-center text-xs text-slate-500">
            Rendering 30fps HD video with synchronized phrases{musicEnabled ? " and ducked music" : ""}...
          </p>
        </div>
      )}

      {!loading && videoUrl && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-950">
          <video className="aspect-video w-full" controls playsInline src={videoUrl} />
        </div>
      )}

      {error && <p role="alert" className="alert-error">{error}</p>}

      {!loading && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary" onClick={onRestart}>
              Create Another Ad
            </button>
            <button type="button" className="btn-secondary" onClick={() => runBuild(musicEnabled)}>
              Try Again
            </button>
          </div>

          {videoUrl && (
            approved ? (
              <a className="btn-primary" download={videoFilename} href={videoUrl}>
                Download MP4
              </a>
            ) : (
              <button type="button" className="btn-primary" onClick={handleApprove}>
                Approve Video
              </button>
            )
          )}
        </div>
      )}
    </div>
  );
}
