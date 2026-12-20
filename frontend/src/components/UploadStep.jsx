import { useState } from "react";
import { uploadProduct } from "../api.js";

export default function UploadStep({ onComplete }) {
  const [photo, setPhoto] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Show an instant local preview when the shop owner chooses a product image.
  // Why: Lets them verify they picked the right photo before sending it to the server.
  function handlePhotoChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    URL.revokeObjectURL(previewUrl);
    setPhoto(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  // Send photo + one-line description to FastAPI and move to Step 2 on success.
  async function handleSubmit(e) {
    e.preventDefault(); // Stop the browser from reloading the whole page on form submit.
    if (!photo || !description.trim()) {
      setError("Please select a product photo and type one short line.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const savedProject = await uploadProduct(photo, description);
      onComplete(savedProject);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <h2>What are you selling?</h2>
      {loading && <div role="status" aria-label="Working" className="skeleton" />}

      <label htmlFor="photo-input">Product Photo</label>
      <input id="photo-input" type="file" accept="image/jpeg,image/png,image/webp" disabled={loading} onChange={handlePhotoChange} />

      {!previewUrl && <p>Choose a JPG, PNG or WebP under 10 MB with the whole product in view.</p>}
      {previewUrl && (
        <img
          src={previewUrl}
          alt="Selected product preview"
          style={{ maxHeight: "200px", marginTop: "12px", borderRadius: "8px" }}
        />
      )}

      <label htmlFor="desc-input">One-Line Product Description</label>
      <input
        maxLength={500} id="desc-input" disabled={loading}
        type="text"
        placeholder="e.g., Handmade leather wallet with three colors available"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />

      {error && <p role="alert" className="error">{error}</p>}

      <div className="btn-row">
        {photo && <button className="btn-secondary" type="reset" disabled={loading}
          onClick={() => { URL.revokeObjectURL(previewUrl); setPhoto(null); setPreviewUrl(""); setDescription(""); setError(""); }}>Try Again</button>}
        <button type="submit" className="btn-primary" disabled={loading}>
          {loading ? "Uploading..." : "Approve & Continue →"}
        </button>
      </div>
    </form>
  );
}
