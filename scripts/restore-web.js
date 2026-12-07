"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { gunzipSync } = require("node:zlib");

const root = path.resolve(__dirname, "..");
const packedSource = path.join(root, "src", "packed", "apex-supabase.js.gz");
const output = path.join(root, "www", "apex-supabase.js");

if (!fs.existsSync(packedSource)) {
  throw new Error("Packed APEX Supabase frontend source is missing.");
}

fs.mkdirSync(path.dirname(output), { recursive: true });
let source = gunzipSync(fs.readFileSync(packedSource)).toString("utf8");

const oldEpisodeQuery = `    const { data, error } = await sb.from("episodes")
      .select("id,drama_id,season_number,episode_number,title,synopsis,coin_cost,is_free,duration_seconds")
      .eq("is_published", true)
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) throw error;`;
const readyFeedQuery = `    const { data, error } = await sb.rpc("get_full_video_feed", {
      p_limit: 100,
      p_offset: 0
    });
    if (error) throw error;`;
if (source.includes(oldEpisodeQuery)) source = source.replace(oldEpisodeQuery, readyFeedQuery);
else if (!source.includes(readyFeedQuery)) {
  throw new Error("Expected full-video catalog query was not found in the packed frontend.");
}

const oldEmptyState = `    target.innerHTML = filtered.map((episode) => \`
      <article class="full-episode">`;
const readyEmptyState = `    if (fullVideoEpisodes.length === 0) {
      target.innerHTML = '<div class="meta">No full videos have been published yet. Episodes will appear here when licensed source videos are ready.</div>';
      return;
    }
    target.innerHTML = filtered.map((episode) => \`
      <article class="full-episode">`;
if (!source.includes("if (fullVideoEpisodes.length === 0)")) {
  if (!source.includes(oldEmptyState)) {
    throw new Error("Expected full-video empty state was not found in the packed frontend.");
  }
  source = source.replace(oldEmptyState, readyEmptyState);
}

fs.writeFileSync(output, source);
console.log("Restored www/apex-supabase.js from the checked-in compressed source.");
