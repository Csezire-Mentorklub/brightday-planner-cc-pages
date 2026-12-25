// A static single-page app for GitHub Pages: TanStack Router with file-based routes,
// React and Tailwind. There is no server build; server work runs in Supabase Edge
// Functions (supabase/functions-src, bundled by scripts/build-functions.ts).
import path from "node:path";

import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";
import tsConfigPaths from "vite-tsconfig-paths";

import { securityMetaTags } from "./src/lib/security-headers";

/** The Pages address is https://<owner>.github.io/<repo>/, so the build lives under /<repo>/. */
const PAGES_BASE = "/brightday-planner-cc-pages/";

/** Writes the security rules into index.html (Pages sends no headers of our choosing). */
function securityMeta(supabaseUrl: string | undefined): Plugin {
  return {
    name: "brightday-security-meta",
    apply: "build",
    transformIndexHtml: (html) =>
      html.replace("<!-- security-meta -->", securityMetaTags({ supabaseUrl })),
  };
}

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    // BASE_PATH="/" builds for a custom domain at the root.
    base: env["BASE_PATH"] ?? (command === "build" ? PAGES_BASE : "/"),
    plugins: [
      tanstackRouter({ target: "react", autoCodeSplitting: true }),
      react(),
      tailwindcss(),
      tsConfigPaths(),
      securityMeta(env["VITE_SUPABASE_URL"]),
    ],
    resolve: {
      alias: { "@": path.resolve(process.cwd(), "src") },
      dedupe: ["react", "react-dom", "@tanstack/react-router", "@tanstack/react-query"],
    },
    server: { host: "::", port: 8080, strictPort: true },
    preview: { port: 8080 },
  };
});
