# APEX AI DRAMA — production hardening bundle

This package uses the uploaded APEX AI DRAMA HTML/Capacitor project as its UI baseline and connects it to the existing Supabase project `Apex Studio Project` (`akdeiicqriohuvpithbl`). The original uploaded files are preserved in `source-originals/` for traceability. The active app lives in `www/`.

## Implemented

- Supabase Auth email/password sign-up and sign-in; no local password hashes or locally stored account database.
- Catalog, watchlist, wallet, daily check-in, episode unlocks, and watch progress wired to Supabase.
- Removed the legacy local-only demo password store, mock balances, fake bonus coin display, and client-side episode unlock path from the active app.
- Rewards UI shows the exact coin economy; rewarded coin claims remain pending until the server-side balance update is observed.
- Server-authoritative coin balance. Client-side balance changes are display-only.
- Daily check-in RPC with a 7-day reward schedule and one claim per UTC day. The UI starts with no assumed streak and updates the streak from the server response after a successful claim.
- AdMob SSV callback verification using Google's rotating public keys, unique transaction IDs, a 10-coin reward allowlist, and a five-per-UTC-day limit.
- Cloudflare Stream playback endpoint that checks the signed-in user, episode publication, free-episode or account-unlock entitlement, and media readiness before issuing a one-hour playback token.
- Native video playback via HTML video and HLS.js.
- Capacitor Android configuration and a corrected AdMob manifest setup script.
- Basic output escaping for catalog/profile values and safer profile data restoration.

## Coin-only monetization (live configuration)

- No subscriptions, VIP membership, VIP entitlements, or subscription billing are part of the active app.
- First three episodes in each drama are free; every later episode costs 40 coins.
- A verified rewarded ad grants 10 coins, limited to five rewarded ads per UTC day.
- Users can also unlock one paid episode by watching a rewarded ad, without spending coins. These unlock ads count toward the same five-ad daily limit.
- All rewarded ad actions are credited only after Google's signed SSV callback. A client-side ad completion callback never mutates the wallet or unlock table.
- Daily check-in continues to use the existing seven-day reward schedule; it is separate from the rewarded-ad limit.

## Live Supabase changes already applied

Project: `https://akdeiicqriohuvpithbl.supabase.co`

- Applied the additive `secure_rewards_and_daily_checkin` database change. The SQL source is `database-secure-rewards.sql`.
- Deployed Edge Function `admob-ssv` with JWT verification disabled because Google calls it server-to-server; the function verifies Google's ECDSA signature itself.
- Deployed Edge Function `stream-playback` with JWT verification enabled and no VIP entitlement path.
- Applied `coin_only_economy_and_ad_episode_unlocks`: 40-coin paid episodes, first three free per drama, a five-rewarded-ad daily cap shared by coin and episode-unlock ad placements, and service-role-only SSV episode unlocks.
- Removed the empty `vip_subscriptions` table after confirming it contained zero rows.
- Re-ran Supabase project checks after the database change. Security, performance, and health checks returned no findings.

The browser app contains only the Supabase URL and publishable key. No service-role key is included in this package. Edge Function source is included under `supabase/functions/` for reproducible deployments. The files `supabase-admob-legacy-review.sql` and `source-originals/supabase-admob*.sql` are archival copies of the original reward implementation; do not execute them. They predate the SSV-only reward path. The active secure reward baseline is `database-secure-rewards.sql`; the coin-only economy extension is `database-coin-only-economy.sql`. Both changes are applied to the linked project.

## Required production configuration

The committed AdMob IDs are the APEX publisher and ad-unit IDs supplied for this app. Verify that each unit is enabled in the linked AdMob account and that UMP consent messaging is configured for applicable regions before production:

1. Confirm the existing APEX app, banner, interstitial, and rewarded ad units in AdMob. Configure the rewarded unit's reward item as `Coins` with amount `10` (the server normalizes the reward item to lowercase and validates the amount for both coin grants and episode-unlock ads), and configure the Google UMP privacy messages for the regions where they are required.
2. Confirm `www/admob-config.json` matches the AdMob app and ad-unit IDs in your account, and keep `testing` set to `false` only for production builds.
3. Set the Supabase Edge Function secret `ADMOB_REWARDED_AD_UNIT_ID` to the exact rewarded ad-unit ID. Use Supabase Dashboard → Edge Functions → Secrets, or the Supabase CLI from a trusted workstation. Do not put this value in `apex-config.js`.
4. In the AdMob rewarded ad unit's Server-side verification settings, set the callback URL to:
   `https://akdeiicqriohuvpithbl.supabase.co/functions/v1/admob-ssv`
5. Keep the SDK SSV `userId` and `customData` settings enabled. The client only displays a pending state; the server credits coins after a valid Google callback. Test ads do not send production SSV callbacks, so they do not credit coins.
6. Set the Cloudflare Stream secrets `CF_STREAM_ACCOUNT_ID` and `CF_STREAM_API_TOKEN` in Supabase Edge Function secrets. The token needs permission to create Stream playback tokens (Stream edit access). If deploying a web version, also set `APEX_WEB_ORIGIN` to its exact HTTPS origin.
7. Upload actual episode videos to Cloudflare Stream and create matching `episode_media` rows with `status = 'ready'`. The existing database currently has 116 published episodes but zero `episode_media` records, so playback correctly reports that videos are not published until assets are attached.

Never expose a Supabase service-role/secret key, Cloudflare API token, or signing secret in `www/`, Android resources, or a public repository.

## Android build

Requirements: Node.js 24+, JDK 21, Android Studio, Android SDK/platform tools (Android API 36), and a configured `ANDROID_HOME`.

```bash
npm install
npm run build
npx cap add android
npm run android:configure
npm run admob
npx cap sync android
npx cap open android
```

Build a debug APK from Android Studio, or run:

```bash
npm run android:debug
```

The project is pinned to Capacitor 9 and AdMob plugin 9.0.0. Supabase JS, HLS.js, and the AdMob plugin are bundled into `www/app-vendors.js` from `src/app-entry.js`; the app does not depend on remote script CDNs or the deprecated global plugin registry. The Android project is generated by Capacitor in CI and is not committed in this source bundle. GitHub Actions has successfully built and uploaded a debug APK artifact (17.2 MB). A `package-lock.json` is still not committed; generate and commit one in a network-enabled Node 24 environment before treating dependency resolution as fully reproducible.

## App behavior and known content dependencies

- The eight published drama records and 116 published episodes are loaded from the connected Supabase catalog; the old static drama names are not the production catalog.
- Poster images use the catalog's HTTPS Unsplash URLs. Replace them with licensed artwork you control before commercial release.
- The supplied database has no ready media records. Real playback becomes available per episode only after its Cloudflare Stream asset is uploaded and linked.
- Subscription and VIP features have been removed from the active database schema, playback entitlement checks, and visible account UI. Monetization is coins plus rewarded ads only.
- Child/profile switching is device-local; the main account, wallet, watchlist, unlocks, and progress are server-backed.
- Email confirmation is handled by Supabase Auth PKCE redirects in the client (`detectSessionInUrl` enabled); the sign-up screen includes a resend-confirmation action. For web deployments, the current HTTPS origin is used as `emailRedirectTo`. Android builds use the custom callback `com.apexaidrama.app://auth/callback`; the Capacitor App plugin receives the deep link and exchanges the Supabase PKCE authorization code. The Android CI workflow injects the matching `VIEW` intent filter into the generated `MainActivity` manifest before the build. In Supabase Dashboard → Authentication → URL Configuration, add `com.apexaidrama.app://auth/callback` to Redirect URLs and set Site URL to a real HTTPS landing page you control (never `localhost`). For a web deployment, also allowlist its exact HTTPS origin. Configure a verified sending domain and production SMTP provider; client changes cannot compensate for missing SMTP delivery configuration.

## Validation performed

- JavaScript syntax checks passed for the inline HTML script, `src/app-entry.js`, `apex-supabase.js`, `admob.js`, and the Android AdMob setup script.
- TypeScript checks passed for both Supabase Edge Function sources using Deno/Supabase type stubs; both functions were also deployed and their active versions verified.
- Supabase grant checks confirmed `anon` cannot claim check-ins, `authenticated` can claim check-ins, `authenticated` cannot call the AdMob credit function, and `service_role` can.
- Supabase security/performance/health checks returned no findings after the coin-only migration.
- Verified 8 published dramas: 24 free episodes (3 per drama), 92 paid episodes at 40 coins each, and no incorrectly priced published episodes.
- Verified the VIP table is absent; the ad-unlock RPC is executable only by `service_role`, while normal coin unlock is executable by authenticated users.
- GitHub Actions successfully completed `assembleDebug` and uploaded the debug APK. APK identity/signature assertions are now part of the latest CI workflow; physical-device, playback, and real AdMob SSV tests remain pending.