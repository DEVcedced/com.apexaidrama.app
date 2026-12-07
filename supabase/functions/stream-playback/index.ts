import { createClient } from "npm:@supabase/supabase-js@2.117.2";

const allowedOrigins = new Set(["https://localhost", "capacitor://localhost", "http://localhost", "http://localhost:5173"]);
function corsHeaders(origin: string | null): Record<string, string> {
  const configuredOrigin = Deno.env.get("APEX_WEB_ORIGIN");
  const allowed = !!origin && (allowedOrigins.has(origin) || origin === configuredOrigin);
  return {
    "access-control-allow-origin": allowed ? origin! : "https://localhost",
    "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
    "access-control-allow-methods": "POST, OPTIONS",
    "vary": "Origin",
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  };
}
function json(origin: string | null, message: string, status: number): Response {
  return new Response(JSON.stringify({ message }), { status, headers: corsHeaders(origin) });
}
Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin");
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(origin) });
  if (request.method !== "POST") return json(origin, "Method not allowed", 405);
  if (origin && !allowedOrigins.has(origin) && origin !== Deno.env.get("APEX_WEB_ORIGIN")) return json(origin, "Origin not allowed", 403);
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const accountId = Deno.env.get("CF_STREAM_ACCOUNT_ID");
    const cloudflareToken = Deno.env.get("CF_STREAM_API_TOKEN");
    if (!supabaseUrl || !serviceRoleKey || !accountId || !cloudflareToken) {
      console.error("Stream playback secrets are not configured");
      return json(origin, "Video playback is not configured", 503);
    }
    const jwt = (request.headers.get("authorization") ?? "").match(/^Bearer\s+(.+)$/i)?.[1];
    if (!jwt) return json(origin, "Authentication required", 401);
    const payload = await request.json().catch(() => null);
    const episodeId = typeof payload?.episode_id === "string" ? payload.episode_id.trim() : "";
    if (!episodeId || episodeId.length > 120) return json(origin, "Invalid episode identifier", 400);
    const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: authData, error: authError } = await admin.auth.getUser(jwt);
    if (authError || !authData.user) return json(origin, "Invalid session", 401);
    const userId = authData.user.id;
    const { data: episode, error: episodeError } = await admin.from("episodes")
      .select("id,drama_id,is_free,is_published,dramas!inner(is_published)")
      .eq("id", episodeId).eq("is_published", true).eq("dramas.is_published", true).maybeSingle();
    if (episodeError) throw episodeError;
    if (!episode) return json(origin, "Episode not found", 404);
    let entitled = episode.is_free === true;
    if (!entitled) {
      const { data: unlock } = await admin.from("episode_unlocks")
        .select("episode_id").eq("user_id", userId).eq("episode_id", episodeId).maybeSingle();
      entitled = !!unlock;
    }
    if (!entitled) return json(origin, "Episode is locked", 403);
    const { data: media, error: mediaError } = await admin.from("episode_media")
      .select("cloudflare_video_uid,status").eq("episode_id", episodeId).eq("status", "ready").maybeSingle();
    if (mediaError) throw mediaError;
    if (!media?.cloudflare_video_uid) return json(origin, "Episode video is not published yet", 404);
    const tokenResponse = await fetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/stream/${encodeURIComponent(media.cloudflare_video_uid)}/token`, {
      method: "POST",
      headers: { authorization: `Bearer ${cloudflareToken}`, "content-type": "application/json" },
      body: JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }),
    });
    const tokenPayload = await tokenResponse.json().catch(() => null);
    const playbackToken = tokenPayload?.result?.token;
    if (!tokenResponse.ok || !tokenPayload?.success || typeof playbackToken !== "string") {
      console.error("Cloudflare Stream token request failed", tokenPayload?.errors ?? tokenResponse.status);
      return json(origin, "Unable to authorize video playback", 502);
    }
    return new Response(JSON.stringify({ playback_url: `https://videodelivery.net/${encodeURIComponent(playbackToken)}/manifest/video.m3u8`, expires_in: 3600 }), {
      status: 200, headers: corsHeaders(origin),
    });
  } catch (error) {
    console.error("Stream playback error", error instanceof Error ? error.message : "unknown");
    return json(origin, "Unable to load episode video", 500);
  }
});
