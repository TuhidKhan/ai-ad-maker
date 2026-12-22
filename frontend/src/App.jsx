import { useEffect, useState } from "react";
import { checkBackendHealth } from "./api.js";
import ScriptStep from "./components/ScriptStep.jsx";
import UploadStep from "./components/UploadStep.jsx";
import VideoStep from "./components/VideoStep.jsx";
import VoiceStep from "./components/VoiceStep.jsx";

const STEPS = ["Upload", "Script", "Voice", "Video"];

const EMPTY_DRAFT = {
  photoPreviewUrl: "",
  description: "",
  brandName: "",
  whatsapp: "",
  email: "",
  cta: "Shop Now",
  tone: "Friendly",
  targetSeconds: 15,
  scriptText: "",
  overlayLines: [],
  recordedSeconds: null,
};

export default function App() {
  const [step, setStep] = useState(1);
  const [project, setProject] = useState(null);
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [videoApproved, setVideoApproved] = useState(false);
  const [backendOnline, setBackendOnline] = useState(null);

  useEffect(() => {
    async function refresh() {
      try {
        setBackendOnline((await checkBackendHealth()).status === "ok");
      } catch {
        setBackendOnline(false);
      }
    }
    refresh();
    const timer = setInterval(refresh, 15000);
    return () => clearInterval(timer);
  }, []);

  function updateDraft(patch) {
    setDraft((prev) => ({ ...prev, ...patch }));
  }

  function handleRestart() {
    if (draft.photoPreviewUrl) URL.revokeObjectURL(draft.photoPreviewUrl);
    setProject(null);
    setDraft(EMPTY_DRAFT);
    setVideoApproved(false);
    setStep(1);
  }

  // Mirror the exact first phrase from the approved script (or fallback) in uppercase italic.
  const firstPhrase = (draft.scriptText || "").trim().split(/\s+/).slice(0, 4).join(" ");
  const promoHeadline = (firstPhrase || draft.overlayLines[0] || draft.description.trim() || "Make the moment yours.").toUpperCase();
  const hasContact = Boolean(draft.whatsapp.trim() || draft.email.trim());

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* TOP BAR: Branding, horizontal progress steps, and backend status */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 sm:px-6 py-3.5">
          <div className="flex items-center gap-3">
            <div className="grid size-9 place-items-center rounded-xl bg-indigo-600 text-sm font-bold text-white">
              Ad
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-slate-900">AI Ad Maker</h1>
              <p className="text-xs text-slate-500">For small shops</p>
            </div>
          </div>

          <nav aria-label="Ad progress" className="flex items-center gap-1.5 sm:gap-2">
            {STEPS.map((label, i) => {
              const num = i + 1;
              const done = step > num || (num === 4 && videoApproved);
              const active = step === num && !done;
              return (
                <div key={label} className="flex items-center gap-1.5 sm:gap-2">
                  <div
                    aria-current={active ? "step" : undefined}
                    className={`flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition duration-150 ${
                      active
                        ? "bg-indigo-50 text-indigo-700"
                        : done
                        ? "text-slate-700"
                        : "text-slate-400"
                    }`}
                  >
                    <span
                      className={`grid size-5 shrink-0 place-items-center rounded-full text-[11px] border ${
                        active
                          ? "border-indigo-600 bg-indigo-600 text-white"
                          : done
                          ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                          : "border-slate-200 bg-white text-slate-400"
                      }`}
                    >
                      {done ? "\u2713" : num}
                    </span>
                    <span className="hidden sm:inline">{label}</span>
                  </div>
                  {i < STEPS.length - 1 && <span className="text-slate-300 text-xs">/</span>}
                </div>
              );
            })}
          </nav>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
              backendOnline ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
            }`}
          >
            <span className={`size-1.5 rounded-full ${backendOnline ? "bg-emerald-500" : "bg-slate-400"}`} />
            {backendOnline === null ? "Checking..." : backendOnline ? "Backend Connected" : "Backend Offline"}
          </span>
        </div>
      </header>

      {/* TWO-PANE WORKSPACE: Left input form + Larger right-side live preview */}
      <div className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 py-6">
        <div className="grid gap-6 lg:grid-cols-[460px_minmax(0,1fr)] items-start">
          {/* LEFT: Active step form */}
          <main className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
            {step === 1 && (
              <UploadStep
                draft={draft}
                onDraftChange={updateDraft}
                onComplete={(savedProject) => {
                  setProject(savedProject);
                  setStep(2);
                }}
              />
            )}
            {step === 2 && (
              <ScriptStep
                key={project?.project_id}
                project={project}
                draft={draft}
                onDraftChange={updateDraft}
                onComplete={(updatedProject) => {
                  setProject(updatedProject);
                  setStep(3);
                }}
              />
            )}
            {step === 3 && (
              <VoiceStep
                key={project?.project_id}
                project={project}
                draft={draft}
                onDraftChange={updateDraft}
                onComplete={(updatedProject) => {
                  setProject(updatedProject);
                  setStep(4);
                }}
              />
            )}
            {step === 4 && (
              <VideoStep
                key={project?.project_id}
                project={project}
                onApproved={() => setVideoApproved(true)}
                onRestart={handleRestart}
              />
            )}
          </main>

          {/* RIGHT: Larger live ad preview matching exported 1280x720 MP4 composition */}
          <aside className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4 lg:sticky lg:top-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Live Ad Preview
                </h2>
                <p className="text-xs text-slate-400">Matches your exported 1280×720 video composition</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                  1080p · 30fps
                </span>
                <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                  {draft.tone}
                </span>
                <span className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
                  {draft.targetSeconds}s
                </span>
              </div>
            </div>

            {/* 16:9 Studio Preview Stage (matches exported 1920x1080 MP4) */}
            <div
              className="relative aspect-video overflow-hidden rounded-2xl border border-slate-200 text-white"
              style={{
                background:
                  "radial-gradient(circle at 75% 48%, rgba(71, 85, 118, 0.92) 0%, rgba(28, 36, 56, 0.98) 48%, #0c101a 100%)",
              }}
            >
              {/* Main composition: Left brand + Montserrat bold uppercase italic + white CTA | Right sharp product + shadow */}
              <div className="relative z-10 grid h-full grid-cols-[1.1fr_0.9fr] items-center gap-3 p-5 sm:p-7 pb-11">
                <div className="flex h-full flex-col justify-between min-w-0">
                  <div>
                    {draft.brandName.trim() && (
                      <span
                        className="text-xs sm:text-sm font-bold tracking-widest uppercase text-white/95"
                        style={{ fontFamily: "Montserrat, Inter, sans-serif" }}
                      >
                        /// &nbsp;{draft.brandName.trim()}
                      </span>
                    )}
                  </div>

                  <div className="space-y-4 my-auto py-2">
                    <p
                      className="text-xl sm:text-3xl font-extrabold uppercase italic leading-[1.06] tracking-tight text-white drop-shadow-sm line-clamp-3"
                      style={{ fontFamily: "Montserrat, Inter, sans-serif" }}
                    >
                      {promoHeadline}
                    </p>
                    {draft.cta.trim() && (
                      <span
                        className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2 text-xs sm:text-sm font-bold text-slate-900 shadow-sm"
                        style={{ fontFamily: "Montserrat, Inter, sans-serif" }}
                      >
                        {draft.cta.trim()} <span aria-hidden="true">→</span>
                      </span>
                    )}
                  </div>
                  <div />
                </div>

                {/* Sharp product on the right with realistic ground shadow */}
                <div className="relative flex h-full items-center justify-center">
                  {draft.photoPreviewUrl ? (
                    <>
                      <div
                        aria-hidden="true"
                        className="absolute bottom-2 h-5 w-3/4 rounded-full bg-black/65 blur-md"
                      />
                      <img
                        src={draft.photoPreviewUrl}
                        alt="Product preview"
                        className="relative z-10 max-h-full max-w-full object-contain drop-shadow-xl"
                      />
                    </>
                  ) : (
                    <div className="flex h-36 w-full items-center justify-center rounded-xl border border-dashed border-white/25 text-xs text-slate-300">
                      Product photo appears here
                    </div>
                  )}
                </div>
              </div>

              {/* Bottom contact bar with icons (hidden when optional fields are empty) */}
              {hasContact && (
                <div className="absolute inset-x-0 bottom-0 z-10 flex flex-wrap items-center gap-x-5 gap-y-1 bg-slate-950/70 px-5 sm:px-7 py-2 text-[11px] sm:text-xs font-semibold text-slate-100">
                  {draft.whatsapp.trim() && <span>📱 {draft.whatsapp.trim()}</span>}
                  {draft.email.trim() && <span>✉ {draft.email.trim()}</span>}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-1">
              {project?.project_id ? (
                <span>
                  Project ID: <span className="font-mono text-slate-700">{project.project_id.slice(0, 12)}...</span>
                </span>
              ) : (
                <span>Upload a photo to begin</span>
              )}
              {draft.recordedSeconds !== null && (
                <span>
                  Voiceover: <strong className="text-slate-700">{draft.recordedSeconds}s</strong>
                </span>
              )}
            </div>
          </aside>
        </div>
      </div>

      {/* Preserved footer on every screen */}
      <footer className="mx-auto w-full max-w-7xl px-4 sm:px-6">
        <div className="flex flex-wrap items-center gap-4 border-t border-slate-200 py-5 text-xs text-slate-500">
          <span>Developed by Tuhid Khan</span>
          <a
            className="hover:text-indigo-600 transition-colors"
            href="https://github.com/TuhidKhan"
            target="_blank"
            rel="noopener noreferrer"
          >
            GitHub
          </a>
          <a
            className="hover:text-indigo-600 transition-colors"
            href="https://www.linkedin.com/in/tuhid-khan/"
            target="_blank"
            rel="noopener noreferrer"
          >
            LinkedIn
          </a>
        </div>
      </footer>
    </div>
  );
}
