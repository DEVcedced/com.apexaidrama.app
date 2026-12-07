# APEX AI DRAMA

Android app source migration for package `com.apexaidrama.app`.

## Repository status

This repository is still incomplete. The main UI and backend client files (`www/index.html` and `www/apex-supabase.js`) are in the supplied source archive but have not been committed. Do not build a release APK from this repository yet.

## Coin economy

- First 3 episodes per drama are free.
- Later episodes cost 40 coins.
- Google-verified rewarded ad grants 10 coins.
- Maximum 5 rewarded ads per UTC day, shared by coin rewards and ad-based episode unlocks.
- Paid episodes may be unlocked with a rewarded ad without spending coins.
- No VIP or subscription system.

The live AdMob SSV function is version 6. It verifies Google's ECDSA P-256 signature and checks the configured rewarded unit, reward item/amount, callback timestamp, user ID, transaction ID, and placement metadata before calling the service-role-only reward RPC. The test callback was acknowledged with HTTP 200 by version 5; version 6 has not yet received a logged callback in the available log window. The browser callback never credits coins directly.

## Supabase migration state

The production database migration history includes the core schema, reward economy, cross-season free episode fix, reward idempotency hardening, and the following audit changes:

- `20261207050738_add_watchlist_and_progress_unique_keys`
- `20261207050824_remove_duplicate_watch_library_indexes`
- `20261207050912_enforce_watch_progress_drama_episode_pair`

The first audit migration briefly added duplicate indexes because equivalent unique indexes already existed. The next migration removed only the redundant indexes; original unique indexes remain. The final migration adds a composite foreign key so a watch-progress row cannot pair a drama ID with an episode belonging to a different drama. Preflight found zero mismatched rows.

The database linter currently reports no warning-level issues. Informational findings include private tables intentionally protected by RLS with no client policies, and several indexes not yet used because the user-library tables currently have no rows.

Reward RPC privileges were checked: anonymous execution is denied, authenticated users can call only their own user-facing unlock/check-in paths, and reward-credit RPCs are service-role-only. RLS policies restrict user library rows to their owner and admin content mutations to members of `admin_users`.

SQL files under `supabase/archive/` are reference snapshots, not runnable migrations. Do not replay them.

## Playback dependency

There are 8 published dramas and 116 published episodes. There are currently zero `episode_media` records, so no episode can play yet. Playback is intentionally denied until licensed video assets are uploaded to Cloudflare Stream, marked ready, and associated with the correct episode. The live `stream-playback` function verifies the user's Supabase session, published episode and drama, and free/unlocked entitlement before minting a one-hour Cloudflare Stream token.

## AdMob configuration

- App ID: `ca-app-pub-3937670183169515~4645141688`
- Banner: `ca-app-pub-3937670183169515/3928449672`
- Interstitial: `ca-app-pub-3937670183169515/1302286334`
- Rewarded: `ca-app-pub-3937670183169515/9090498209`
- SSV endpoint: `https://akdeiicqriohuvpithbl.supabase.co/functions/v1/admob-ssv`

Supabase Edge Function secret `ADMOB_REWARDED_AD_UNIT_ID` must equal the rewarded unit ID. Never expose the Supabase service-role key or Cloudflare Stream API token in client code.

## Build requirements and validation

Requires Node.js 24+, JDK 21, Android SDK/API 36, and Android Studio. After the missing frontend files are committed:

```bash
npm install
npm run build
npx cap add android
npm run admob
npx cap sync android
cd android && ./gradlew assembleDebug
```

The supplied archive's JS syntax checks and isolated AdMob manifest injection fixture pass. The prior dependency install timed out; the available environment has Node.js 22.16.0 and no Android SDK, so no Gradle build, APK build, or physical-device test has been performed. Replace sample Unsplash posters with licensed production artwork before commercial release.
