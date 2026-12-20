import { useEffect, useState } from "react";
import { checkBackendHealth } from "./api.js";
import ScriptStep from "./components/ScriptStep.jsx";
import UploadStep from "./components/UploadStep.jsx";
import VideoStep from "./components/VideoStep.jsx";
import VoiceStep from "./components/VoiceStep.jsx";

const STEPS = ["1. Upload", "2. Script", "3. Voice", "4. Video"];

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

      {/* Step progress bar so the shop owner always sees where they are */}
      <nav className="steps">
        {STEPS.map((label, idx) => (
          <div key={label} className={step === idx + 1 ? "step active" : "step"}>
            {label}
          </div>
        ))}
      </nav>

      <section className="card">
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
    </main>
  );
}
