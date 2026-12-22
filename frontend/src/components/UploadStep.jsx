import { useRef, useState } from "react";
import { uploadProduct } from "../api.js";
import { DURATION_OPTIONS } from "../durations.js";

const TONE_OPTIONS = ["Friendly", "Energetic", "Luxury", "Minimal"];

export default function UploadStep({ draft, onDraftChange, onComplete }) {
  const [photo, setPhoto] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef(null);

  // Update the live preview in the right panel as soon as an image is chosen or dropped.
  function selectFile(file) {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Please choose a JPG, PNG, or WebP image.");
      return;
    }
    if (file.size > 10_000_000) {
      setError("Choose an image under 10 MB.");
      return;
    }
    if (draft.photoPreviewUrl) URL.revokeObjectURL(draft.photoPreviewUrl);
    setPhoto(file);
    setError("");
    onDraftChange({ photoPreviewUrl: URL.createObjectURL(file) });
  }

  function handleDrop(e) {
    e.preventDefault();
    setDragOver(false);
    selectFile(e.dataTransfer.files?.[0]);
  }

  function handleRemovePhoto() {
    if (draft.photoPreviewUrl) URL.revokeObjectURL(draft.photoPreviewUrl);
    setPhoto(null);
    if (inputRef.current) inputRef.current.value = "";
    onDraftChange({ photoPreviewUrl: "" });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!photo || !draft.description.trim()) {
      setError("Add a product photo and a short one-line description to continue.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const saved = await uploadProduct(photo, draft.description, draft.targetSeconds, {
        brandName: draft.brandName,
        whatsapp: draft.whatsapp,
        email: draft.email,
        cta: draft.cta,
        tone: draft.tone,
      });
      onComplete(saved);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-slate-900">Upload product</h2>
        <p className="mt-1 text-sm text-slate-500">
          Add your product photo, shop details, and target ad length.
        </p>
      </div>

      {/* Drag-and-drop area with click-to-browse and Replace/Remove controls */}
      <div>
        <span className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500">
          Product photo
        </span>
        <input
          ref={inputRef}
          id="photo-input"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          disabled={loading}
          onChange={(e) => selectFile(e.target.files?.[0])}
        />

        {!draft.photoPreviewUrl ? (
          <label
            htmlFor="photo-input"
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-5 py-7 text-center transition duration-200 ${
              dragOver
                ? "border-indigo-500 bg-indigo-50/70"
                : "border-slate-200 bg-slate-50/60 hover:border-indigo-400 hover:bg-indigo-50/30"
            }`}
          >
            <span className="mb-2 flex size-9 items-center justify-center rounded-xl bg-white text-indigo-600 shadow-xs border border-slate-200 text-base">
              +
            </span>
            <span className="text-sm font-medium text-slate-800">
              Drop your product photo here, or <span className="text-indigo-600">browse</span>
            </span>
            <span className="mt-1 text-xs text-slate-400">JPG, PNG, or WebP up to 10 MB</span>
          </label>
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 flex items-center gap-3.5">
            <img
              src={draft.photoPreviewUrl}
              alt="Uploaded product"
              className="h-20 w-20 rounded-xl object-contain bg-white border border-slate-200 p-1 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-slate-800 truncate">{photo?.name}</p>
              <p className="text-xs text-slate-500">
                {photo ? `${(photo.size / 1024).toFixed(0)} KB` : "Ready"}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn-secondary py-1 px-2.5 text-xs"
                  disabled={loading}
                  onClick={() => inputRef.current?.click()}
                >
                  Replace
                </button>
                <button
                  type="button"
                  className="btn-secondary py-1 px-2.5 text-xs text-red-600 hover:bg-red-50 hover:border-red-200"
                  disabled={loading}
                  onClick={handleRemovePhoto}
                >
                  Remove
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Product description */}
      <div>
        <label htmlFor="desc-input" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
          One-line product description
        </label>
        <input
          id="desc-input"
          type="text"
          autoComplete="off"
          maxLength={500}
          disabled={loading}
          className="studio-input"
          placeholder="e.g., Handmade leather wallet with three colors available"
          value={draft.description}
          onChange={(e) => onDraftChange({ description: e.target.value })}
        />
      </div>

      {/* Shop/Brand name + Call to Action */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="brand-input" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
            Shop / Brand name
          </label>
          <input
            id="brand-input"
            type="text"
            maxLength={80}
            disabled={loading}
            className="studio-input"
            placeholder="e.g., Artisan Leather Co."
            value={draft.brandName}
            onChange={(e) => onDraftChange({ brandName: e.target.value })}
          />
        </div>
        <div>
          <label htmlFor="cta-input" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
            Call to action
          </label>
          <input
            id="cta-input"
            type="text"
            maxLength={40}
            disabled={loading}
            className="studio-input"
            placeholder="e.g., Shop Now"
            value={draft.cta}
            onChange={(e) => onDraftChange({ cta: e.target.value })}
          />
        </div>
      </div>

      {/* Optional WhatsApp + Email */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="wa-input" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
            WhatsApp number <span className="font-normal lowercase text-slate-400">(optional)</span>
          </label>
          <input
            id="wa-input"
            type="tel"
            maxLength={40}
            disabled={loading}
            className="studio-input"
            placeholder="e.g., +92 300 1234567"
            value={draft.whatsapp}
            onChange={(e) => onDraftChange({ whatsapp: e.target.value })}
          />
        </div>
        <div>
          <label htmlFor="email-input" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
            Shop email <span className="font-normal lowercase text-slate-400">(optional)</span>
          </label>
          <input
            id="email-input"
            type="email"
            maxLength={120}
            disabled={loading}
            className="studio-input"
            placeholder="e.g., hello@shop.com"
            value={draft.email}
            onChange={(e) => onDraftChange({ email: e.target.value })}
          />
        </div>
      </div>

      {/* Ad tone */}
      <div>
        <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
          Ad tone
        </span>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="group" aria-label="Ad tone">
          {TONE_OPTIONS.map((t) => (
            <button
              key={t}
              type="button"
              disabled={loading}
              aria-pressed={draft.tone === t}
              onClick={() => onDraftChange({ tone: t })}
              className={`pill-btn ${draft.tone === t ? "pill-active" : "pill-idle"}`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* Video duration selectable button group */}
      <div>
        <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
          Target video duration
        </span>
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2" role="group" aria-label="Target video duration">
          {DURATION_OPTIONS.map((opt) => (
            <button
              key={opt.seconds}
              type="button"
              disabled={loading}
              aria-pressed={draft.targetSeconds === opt.seconds}
              onClick={() => onDraftChange({ targetSeconds: opt.seconds })}
              className={`pill-btn ${draft.targetSeconds === opt.seconds ? "pill-active" : "pill-idle"}`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {error && <p role="alert" className="alert-error">{error}</p>}

      <div className="flex justify-end pt-1">
        <button type="submit" className="btn-primary" disabled={loading}>
          {loading ? "Uploading..." : "Continue to Script →"}
        </button>
      </div>
    </form>
  );
}
