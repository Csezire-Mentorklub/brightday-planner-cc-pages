// Edge Function entry: bundled by scripts/build-functions.ts into
// supabase/functions/daily-summary/index.js, which the Supabase CLI deploys.
import { dailySummaryHandler } from "./lib/handlers";

declare const Deno: {
  env: { toObject(): Record<string, string> };
  serve(handler: (request: Request) => Promise<Response>): void;
};

Deno.serve(dailySummaryHandler(Deno.env.toObject()));
