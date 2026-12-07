# APEX AI DRAMA

Android app source migration for package `com.apexaidrama.app`.

## Repository status

This repository is being populated from the supplied `APEX_AI_DRAMA_COMPLETE.zip` source bundle. The initial migration commits currently include:

- Capacitor 9 app configuration and npm dependency manifest.
- Supabase public project configuration and AdMob public unit configuration.
- AdMob Android manifest setup and inline-JavaScript validation scripts.
- Supabase Edge Function sources for AdMob SSV verification and Cloudflare Stream playback.
- Build instructions and environment variable names.

**The app is not yet buildable from this repository.** The main UI and client source files (`www/index.html`, `www/apex-supabase.js`, `www/admob.js`), SQL migrations, and original source archive have not yet been committed. The package build scripts reference those missing files. Do not run a release build from this incomplete repository.

## Coin economy

Target configuration from the supplied project:

- First 3 episodes per drama are free.
- Later episodes cost 40 coins.
- Google-verified rewarded ad grants 10 coins.
- Maximum 5 rewarded ads per UTC day, shared by coin rewards and ad-based episode unlocks.
- Paid episodes may be unlocked with a rewarded ad without spending coins.
- No VIP, subscription, or subscription billing system.

The AdMob SSV function verifies Google's ECDSA signature and checks the configured rewarded unit, reward item/amount, callback timestamp, user ID, transaction ID, and placement metadata before calling the service-role-only reward RPC. The browser callback must never directly credit coins.

## Android build requirements

Node.js 24+, JDK 21, Android SDK/API 36, and Android Studio.

Once all source files are committed:

```bash
npm install
npm run build
npx cap add android
npm run admob
npx cap sync android
cd android && ./gradlew assembleDebug
```

The generated debug APK should be at `android/app/build/outputs/apk/debug/app-debug.apk`.

## AdMob

The public configuration uses the supplied ad unit IDs:

- App ID: `ca-app-pub-3937670183169515~4645141688`
- Banner: `ca-app-pub-3937670183169515/3928449672`
- Interstitial: `ca-app-pub-3937670183169515/1302286334`
- Rewarded: `ca-app-pub-3937670183169515/9090498209`

Set the Supabase Edge Function secret `ADMOB_REWARDED_AD_UNIT_ID` to the rewarded unit ID. AdMob's rewarded SSV callback URL is:

`https://akdeiicqriohuvpithbl.supabase.co/functions/v1/admob-ssv`

## Supabase and Cloudflare secrets

Configure secrets in Supabase Dashboard → Edge Functions → Secrets:

- `ADMOB_REWARDED_AD_UNIT_ID`
- `SUPABASE_SERVICE_ROLE_KEY` (Supabase normally supplies this to Edge Functions)
- `CF_STREAM_ACCOUNT_ID`
- `CF_STREAM_API_TOKEN`
- `APEX_WEB_ORIGIN` (only when a web origin is deployed)

Never commit service-role keys, Cloudflare API tokens, private signing keys, keystores, or production credentials. The public Supabase publishable key in `www/apex-config.js` is intended for client use and must be protected by database RLS and server-side authorization.

## Media dependency

The source handoff reports 116 published episodes and no ready `episode_media` records. Playback requires uploading licensed videos to Cloudflare Stream and creating matching ready media records. Replace poster artwork with assets you have rights to use before commercial release.

## Build validation

A local dependency install was attempted in the available environment but did not complete before timeout. The environment has Node.js 22.16.0, below the declared Node.js 24 minimum. No APK build or device test has been performed here.
