// Bundles each Edge Function (supabase/functions-src/<name>.ts) into one self-contained
// file, supabase/functions/<name>/index.js, for the Supabase CLI to deploy. The rules the
// app also uses (recurrence, unsubscribe tokens, the email template, translations) are
// imported from src/ through the @ alias, so they live in one place.
//
//   bun run build:functions
//   bun x supabase functions deploy --use-api --remote=<ref>   (see README.md)
import path from "node:path";

import { build } from "esbuild";

const root = path.resolve(import.meta.dirname, "..");
export const FUNCTIONS = ["daily-summary", "unsubscribe", "delete-account"] as const;

for (const name of FUNCTIONS) {
  await build({
    entryPoints: [path.join(root, "supabase/functions-src", `${name}.ts`)],
    outfile: path.join(root, "supabase/functions", name, "index.js"),
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    // Deno has the web APIs; the bundle needs no Node built-ins.
    conditions: ["worker", "browser"],
    alias: { "@": path.join(root, "src") },
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    minify: true,
    legalComments: "none",
    banner: {
      js: `// Built by scripts/build-functions.ts from supabase/functions-src/${name}.ts. Do not edit.`,
    },
    logLevel: "warning",
  });
  console.log(`built supabase/functions/${name}/index.js`);
}
