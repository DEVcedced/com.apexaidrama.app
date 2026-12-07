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
fs.writeFileSync(output, gunzipSync(fs.readFileSync(packedSource)));
console.log("Restored www/apex-supabase.js from the checked-in compressed source.");
