import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Tell Vite to support React JSX files (.jsx).
export default defineConfig({ plugins: [react()] });
