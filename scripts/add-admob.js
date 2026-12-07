"use strict";
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const config = JSON.parse(fs.readFileSync(path.join(root, "www", "admob-config.json"), "utf8"));
const manifestPath = path.join(root, "android", "app", "src", "main", "AndroidManifest.xml");
const stringsPath = path.join(root, "android", "app", "src", "main", "res", "values", "strings.xml");
if (!fs.existsSync(manifestPath) || !fs.existsSync(stringsPath)) {
  console.error("Android project not found. Run: npx cap add android");
  process.exit(1);
}
if (!/^ca-app-pub-\d{16}~\d{10}$/.test(config.appId || "")) throw new Error("Invalid AdMob application ID");
const xml = value => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
let manifest = fs.readFileSync(manifestPath, "utf8");
const metadata = '<meta-data android:name="com.google.android.gms.ads.APPLICATION_ID" android:value="@string/admob_app_id" />';
if (manifest.includes("com.google.android.gms.ads.APPLICATION_ID")) {
  manifest = manifest.replace(/<meta-data\s+android:name="com\.google\.android\.gms\.ads\.APPLICATION_ID"[^>]*\/>/, metadata);
} else {
  manifest = manifest.replace("</application>", `    ${metadata}\n    </application>`);
}
fs.writeFileSync(manifestPath, manifest);
let strings = fs.readFileSync(stringsPath, "utf8");
const entry = `<string name="admob_app_id">${xml(config.appId)}</string>`;
if (/<string\s+name="admob_app_id">.*?<\/string>/.test(strings)) {
  strings = strings.replace(/<string\s+name="admob_app_id">.*?<\/string>/, entry);
} else {
  strings = strings.replace("</resources>", `    ${entry}\n</resources>`);
}
fs.writeFileSync(stringsPath, strings);
console.log("AdMob Android application ID configured.");
