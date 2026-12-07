"use strict";

const fs = require("node:fs");
const path = require("node:path");

const manifestPath = path.join(process.cwd(), "android", "app", "src", "main", "AndroidManifest.xml");
if (!fs.existsSync(manifestPath)) {
  throw new Error("Generated AndroidManifest.xml was not found. Run 'npx cap add android' first.");
}

let manifest = fs.readFileSync(manifestPath, "utf8");
if (!manifest.includes('android:name=".MainActivity"')) {
  throw new Error("Capacitor MainActivity declaration was not found; refusing to patch an unknown manifest.");
}

if (!/android:launchMode="singleTask"/.test(manifest)) {
  manifest = manifest.replace(/(<activity\\b(?=[^>]*android:name="\\.MainActivity")[^>]*)(>)/, '$1 android:launchMode="singleTask"$2');
}

const intentFilter = [
  '            <intent-filter>',
  '                <action android:name="android.intent.action.VIEW" />',
  '                <category android:name="android.intent.category.DEFAULT" />',
  '                <category android:name="android.intent.category.BROWSABLE" />',
  '                <data android:scheme="com.apexaidrama.app" android:host="auth" android:path="/callback" />',
  '            </intent-filter>'
].join("\\n");

if (!manifest.includes('android:scheme="com.apexaidrama.app"')) {
  const activityStart = manifest.indexOf('<activity');
  const activityEnd = manifest.indexOf('</activity>', activityStart);
  if (activityStart < 0 || activityEnd < 0) throw new Error("Could not safely locate MainActivity bounds.");
  manifest = manifest.slice(0, activityEnd) + intentFilter + "\\n        " + manifest.slice(activityEnd);
}

fs.writeFileSync(manifestPath, manifest);
console.log("Registered com.apexaidrama.app://auth/callback on MainActivity.");
