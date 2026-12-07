# APEX AI DRAMA

Android app source migration for package `com.apexaidrama.app`.

## Repository status

This repository is being populated from the supplied `APEX_AI_DRAMA_COMPLETE.zip` source bundle. The initial migration commits currently include:

- Capacitor 9 app configuration and npm dependency manifest.
- Supabase public project configuration and AdMob public unit configuration.
- Native AdMob controller and Android manifest setup script.
- Supabase Edge Function source for AdMob SSV verification and Cloudflare Stream playback.
- Reference SQL snapshots archived outside the active Supabase migration directory.
- Build instructions and environment variable names.

**The app is not yet buildable from this repository.** The main UI and backend client files (`www/index.html` and `www/apex-supabase.js`) are still missing. Do not run a release build from this incomplete repository.

## Coin economy

Target configuration from the supplied project:

- First 3 episodes per drama are free.
- Later episodes cost 40 coins.
- Google-verified rewarded ad grants 10 coins.
- Maximum 5 rewarded ads per UTC day, shared by coin rewards and ad-based episode unlocks.
- Paid episodes may be unlocked with a rewarded ad without spending coins.
- No VIP, subscription, or subscription billing system.

The deployed AdMob SSV function is version 6. It verifies Google's ECDSA signature and checks the configured rewarded unit, reward item/amount, callback timestamp, user ID, transaction ID, and placement metadata before calling the service-role-only reward RPC. The dashboard test callback was acknowledged with HTTP 200 by version 5; the latest version 6 includes that same test-callback handling. The browser callback must never directly credit coins.

## Supabase migration state

The production project already has its database migrations recorded. Relevant applied versions include:

- `20261206130317_user_library`
- `20261206130723_drama_catalog_and_episodes`
- `20261207020655_secure_rewards_and_daily_checkin`
- `20261207022310_coin_only_economy_and_ad_episode_unlocks`
- `20261207022637_episode_free_window_cross_season_fix`
- `20261207022838_remove_vip_unlock_api_contract`
- `20261207023003_harden_ad_episode_unlock_idempotency`
- `20261207024158_harden_reward_transaction_idempotency`
- `20261207050738_add_watchlist_and_progress_unique_keys`
- `20261207050824_remove_duplicate_watch_library_indexes`

The last two migrations are an audit correction: the original unique indexes on `watch_progress(user_id, episode_id)` and `watchlist(user_id, drama_id)` already existed. A redundant pair was briefly added during the audit and then removed. The original unique indexes remain; the app's watch-progress upsert was already supported. Supabase's duplicate-index warning was rechecked after cleanup.

SQL files under `supabase/archive/` are reference snapshots from the source handoff, not runnable CLI migrations. Do not copy them into `supabase/migrations/` or apply them again; doing so could replay already-applied schema changes.

Reward RPC privileges were checked: anonymous execution is denied, user-facing unlock/check-in RPCs require authenticated users, and reward-credit RPCs are service-role-only.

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

The source handoff reports 116 published episodes and no `episode_media` records. Playback requires uploading licensed videos to Cloudflare Stream and creating matching ready media records. Replace poster artwork with assets you have rights to use before commercial release.

## Build validation

The source bundle passes JavaScript syntax checks for the app entry, Supabase client, AdMob controller, manifest script, and inline HTML script. The AdMob manifest injector also passed an isolated fixture test. A dependency install was attempted but timed out. The available environment has Node.js 22.16.0 (below the declared Node.js 24 minimum), JDK 21, and no Android SDK configured. No Gradle build, APK build, or physical-device test has been performed.
