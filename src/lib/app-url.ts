// The app's own address, with the Pages project path and a trailing slash, e.g.
// https://csezire-mentorklub.github.io/brightday-planner-cc-pages/. Sign-in links and
// password reset links return here; each must be listed among the Supabase project's
// Redirect URLs.
export function appUrl(path = ""): string {
  return `${window.location.origin}${import.meta.env.BASE_URL}${path.replace(/^\/+/, "")}`;
}
