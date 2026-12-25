// Edge Function entry: bundled by scripts/build-functions.ts into
// supabase/functions/unsubscribe/index.js, which the Supabase CLI deploys.
import { unsubscribeHandler } from "./lib/handlers";

declare const Deno: {
  env: { toObject(): Record<string, string> };
  serve(handler: (request: Request) => Promise<Response>): void;
};

Deno.serve(unsubscribeHandler(Deno.env.toObject()));
