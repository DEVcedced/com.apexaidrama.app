# APEX AI DRAMA

Production-hardened Capacitor 9 Android app with Supabase Auth, a server-authoritative coin wallet, AdMob Server-Side Verification, and Cloudflare Stream playback.

## Active project

- App ID: `com.apexaidrama.app`
- Capacitor: 9
- Supabase project: `akdeiicqriohuvpithbl`
- Active app: `www/`
- Supabase Edge Functions: `supabase/functions/`

## Monetization rules

- First 3 episodes per drama are free.
- Each later episode costs 40 coins.
- A completed and Google-verified rewarded ad grants 10 coins.
- Maximum 5 rewarded ads per UTC day, shared by coin rewards and ad-based episode unlocks.
- Paid episodes can be unlocked with a rewarded ad without spending coins.
- No VIP, subscriptions, or subscription billing.

Ad reward claims are credited only after the signed Google SSV callback. Client-side ad completion never mutates wallet balances or episode unlocks.

## Repository contents

- `www/index.html`, `www/apex-supabase.js`: application UI and Supabase integration.
- `www/admob.js`, `www/admob-config.json`: AdMob client integration and public ad configuration.
- `src/app-entry.js`: bundled vendor entry for Supabase, HLS.js, and Capacitor AdMob.
- `database-secure-rewards.sql`, `database-coin-only-economy.sql`: applied database changes.
- `supabase/functions/admob-ssv/`: Google SSV verification and reward processing.
- `supabase/functions/stream-playback/`: authenticated Cloudflare Stream playback authorization.
- `source-originals/`: archived original source files; do not use the legacy reward SQL files.

## Build

Requirements: Node.js 24+, JDK 21, Android SDK/API 36, and Android Studio.

```bash
npm install
npm run build
npx cap add android
npm run admob
npx cap sync android
cd android && ./gradlew assembleDebug
```

The generated APK is at `android/app/build/outputs/apk/debug/app-debug.apk`. The generated `android/` directory is intentionally gitignored; Capacitor recreates it during setup.

## AdMob configuration

The current public ad configuration contains the supplied live unit IDs:

- Banner: `ca-app-pub-3937670183169515/3928449672`
- Interstitial: `ca-app-pub-3937670183169515/1302286334`
- Rewarded: `ca-app-pub-3937670183169515/9090498209`

Set the Supabase Edge Function secret `ADMOB_REWARDED_AD_UNIT_ID` to the exact rewarded unit ID. The AdMob rewarded unit's SSV callback URL must be:

`https://akdeiicqriohuvpithbl.supabase.co/functions/v1/admob-ssv`

Keep SSV `userId` and `customData` enabled. Do not credit rewards from the client callback. Configure Google UMP consent messaging for applicable regions before public release.

## Secrets and security

The browser app contains only the Supabase URL and publishable key. Never commit Supabase service-role keys, Cloudflare API tokens, signing secrets, private keystores, or production credentials. Configure Edge Function secrets in Supabase Dashboard → Edge Functions → Secrets. The example environment file contains variable names only.

## Media dependency

The database has 116 published episodes but no ready `episode_media` records. Upload licensed episode videos to Cloudflare Stream and create matching ready media records before expecting playback. Replace catalog poster assets with artwork you have rights to use before commercial release.

## Validation status

The source bundle includes JavaScript and TypeScript validation work documented in the original handoff. APK compilation and device testing still need to be run in an Android build environment with Node 24, JDK 21, and Android API 36 installed.
