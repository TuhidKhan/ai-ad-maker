import { useEffect, useState } from "react";
import { checkBackendHealth } from "./api.js";
import ScriptStep from "./components/ScriptStep.jsx";
import UploadStep from "./components/UploadStep.jsx";
import VideoStep from "./components/VideoStep.jsx";
import VoiceStep from "./components/VoiceStep.jsx";

const STEPS = ["Upload", "Script", "Voice", "Video"];

export default function App() {
  // "step" tracks which screen the shop owner is currently viewing (1 to 4).
  const [step, setStep] = useState(1);
  // "project" holds the saved data (project_id, script, audio, video) across screens.
  const [project, setProject] = useState(null);
  const [backendOnline, setBackendOnline] = useState(null);

  // Run once when the page opens to check if FastAPI is running on port 8000.
  useEffect(() => {
    // Recheck after startup so a sleeping server can recover.
    async function refresh() {
      try { setBackendOnline((await checkBackendHealth()).status === "ok"); }
      catch { setBackendOnline(false); }
    }
    refresh();
    const timer = setInterval(refresh, 15000);
    return () => clearInterval(timer);
  }, []);

  return (
    <main className="page">
      <header className="header">
        <h1>AI Ad Maker for Small Shops</h1>
        <span className={backendOnline ? "badge online" : "badge offline"}>
          {backendOnline === null ? "Checking connection..." : backendOnline ? "Backend Connected" : "Backend Offline"}
        </span>
      </header>

      {/* Only an approved step can unlock the next one. */}
      <div className="grid gap-6 md:grid-cols-[200px_minmax(0,1fr)]">
        <nav aria-label="Ad progress" className="flex md:flex-col gap-2">
          {STEPS.map((label,i) => (
            <div key={label} aria-current={step===i+1 ? "step" : undefined}
              className={"step " + (step>i+1 ? "done" : step===i+1 ? "active" : "")}>
              <span>{step>i+1 ? "\u2713" : i+1}</span>{label}
            </div>
          ))}
        </nav>
      <section className="card min-w-0 rounded-3xl bg-white p-5 sm:p-9 shadow-sm border border-gray-100">
        {step === 1 && (
          <UploadStep
            onComplete={(savedProject) => {
              setProject(savedProject);
              setStep(2);
            }}
          />
        )}
        {step === 2 && (
          <ScriptStep
            project={project}
            onComplete={(updatedProject) => {
              setProject(updatedProject);
              setStep(3);
            }}
          />
        )}
        {step === 3 && (
          <VoiceStep
            project={project}
            onComplete={(updatedProject) => {
              setProject(updatedProject);
              setStep(4);
            }}
          />
        )}
        {step === 4 && (
          <VideoStep
            project={project}
            onRestart={() => {
              setProject(null);
              setStep(1);
            }}
          />
        )}
      </section>
      </div>
      {/* Shared footer stays visible when a step changes. */}
      <footer className="flex flex-wrap gap-4 mt-12 py-6 text-sm text-gray-500 border-t border-gray-200">
        Developed by Tuhid Khan
        <a className="hover:text-indigo-600" href="https://github.com/TuhidKhan" target="_blank" rel="noopener noreferrer">GitHub</a>
        <a className="hover:text-indigo-600" href="https://www.linkedin.com/in/tuhid-khan/" target="_blank" rel="noopener noreferrer">LinkedIn</a>
      </footer>
    </main>
  );
}
