// Edge Function entry: bundled by scripts/build-functions.ts into
// supabase/functions/delete-account/index.js, which the Supabase CLI deploys.
import { deleteAccountHandler } from "./lib/handlers";

declare const Deno: {
  env: { toObject(): Record<string, string> };
  serve(handler: (request: Request) => Promise<Response>): void;
};

Deno.serve(deleteAccountHandler(Deno.env.toObject()));
