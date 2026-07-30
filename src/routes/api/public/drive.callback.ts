import { createFileRoute } from "@tanstack/react-router";

// Google redirects here with ?code & ?state. We bounce the browser to /app
// where a client-side effect calls exchangeDriveCode (carrying the user's
// Supabase bearer token). State is the user_id, used only to confirm intent.
export const Route = createFileRoute("/api/public/drive/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const code = url.searchParams.get("code");
        const state = url.searchParams.get("state");
        const error = url.searchParams.get("error");
        const target = new URL("/app", url.origin);
        if (error) target.searchParams.set("drive_error", error);
        else if (code && state) {
          target.searchParams.set("drive_code", code);
          target.searchParams.set("drive_state", state);
        }
        return Response.redirect(target.toString(), 302);
      },
    },
  },
});
