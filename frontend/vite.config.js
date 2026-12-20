import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";

// Forward only backend routes. Vite still serves React and hot updates.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { proxy: {
    "^/(health|upload|script|voice|video|storage)(/|$)": "http://127.0.0.1:8000"
  }}
});
