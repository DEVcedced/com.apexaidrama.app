# APEX AI DRAMA

Android app source migration for package `com.apexaidrama.app`.

## Repository status

The `main` branch contains the active web application (`www/index.html`, `www/apex-supabase.js`, and `www/apex-feeds.js`), Capacitor configuration, build scripts, Supabase migrations, and the Android debug-APK workflow. The recovery branches are preserved as historical restore points; do not merge them over `main` without reviewing their diffs. The CI workflow builds a **debug APK** and uploads it as a GitHub Actions artifact. A signed production release has not been built or verified.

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
- `20261207062921_create_source_linked_short_clips`
- `20261207063013_consolidate_short_clip_read_policy_and_duration_guard`
- `20261207064300_publish_ready_full_video_feed_rpc`
- `20261207065100_replace_full_video_feed_rpc_with_safe_view`
- `20261207065300_secure_full_video_feed_with_invoker_view`
- `20261207065400_restrict_short_feed_to_ready_source_media`

The first watch-library audit migration briefly added duplicate indexes because equivalent unique indexes already existed. The next migration removed only the redundant indexes; original unique indexes remain. The watch-progress migration adds a composite foreign key so a watch-progress row cannot pair a drama ID with an episode belonging to a different drama. Preflight found zero mismatched rows. The Shorts migrations add source-episode-linked clip metadata, timestamp-range validation, admin-only content mutations, and a consolidated public/authenticated read policy. A follow-up trigger prevents an episode duration edit from invalidating existing clip ranges.

The database linter reports no warning-level database-policy findings after the Shorts SELECT policy consolidation. Informational findings include private tables intentionally protected by RLS with no client policies, and several indexes not yet used because the user-library tables currently have no rows. The separate Supabase Auth advisor still reports one warning: leaked-password protection is disabled.

Reward RPC privileges were checked: anonymous execution is denied, authenticated users can call only their own user-facing unlock/check-in paths, and reward-credit RPCs are service-role-only. RLS policies restrict user library rows to their owner and admin content mutations to members of `admin_users`. The current Auth security advisor still reports leaked-password protection disabled; enable Supabase Auth password breach protection before production sign-ups.

SQL files under `supabase/archive/` are reference snapshots, not runnable migrations. Do not replay them.

## Playback dependency

There are 8 published dramas and 116 published episodes. There are currently zero `episode_media` records, so no episode can play yet. Playback is intentionally denied until licensed video assets are uploaded to Cloudflare Stream, marked ready, and associated with the correct episode. The live `stream-playback` function verifies the user's Supabase session, published episode and drama, and free/unlocked entitlement before minting a one-hour Cloudflare Stream token.

## Shorts and full-episode relationship

The production database now has a `public.short_clips` metadata table. Each short references one canonical `episodes.id` and stores `start_seconds` / `end_seconds`; drama identity is derived through the episode relationship rather than duplicated. Multiple clips can reference the same episode. An exact duplicate source range for the same episode is rejected.

Short clips are metadata-only records. There is no clip upload field or upload workflow. A clip cannot be published until its source episode has a ready Cloudflare Stream media record, and its end timestamp cannot exceed the known episode duration. Public feed reads require the clip, source episode, and parent drama to be published. Only admin users can create, edit, or delete clip metadata.

The full-video catalog remains the existing `dramas` and `episodes` tables. The Shorts feed queries `short_clips`, then resolves each clip through its canonical `episode_id` and parent drama. The Full Videos feed queries the canonical `episodes` catalog. “Watch Full Episode” navigates using the clip's `episode_id` and seeks to `start_seconds`. Do not create a second drama or episode catalog. The restored frontend has separate Shorts and Full Videos feeds. Shorts resolve through `short_clips` to their source episode, enforce the clip's start/end range in the player, and open the original episode at the source timestamp. The Full Videos feed reads the `full_video_feed` security-invoker view, which returns only published episodes with ready media. Anonymous access is limited to `episode_media.episode_id` and `status`; Cloudflare media identifiers remain inaccessible to the public feed. No upload flow or sample video is included.

Important playback security constraint: a Cloudflare Stream token for the original episode authorizes the entire source asset, not just a timestamp range. Do not expose a full-episode token to a user who is only entitled to a short preview of a locked episode. Before enabling Shorts playback for locked episodes, implement a separately restricted clip asset/token path or explicitly limit previews to episodes the viewer is entitled to watch. Timestamp seeking is navigation, not an access-control boundary.

## AdMob configuration

- App ID: `ca-app-pub-3937670183169515~4645141688`
- Banner: `ca-app-pub-3937670183169515/3928449672`
- Interstitial: `ca-app-pub-3937670183169515/1302286334`
- Rewarded: `ca-app-pub-3937670183169515/9090498209`
- SSV endpoint: `https://akdeiicqriohuvpithbl.supabase.co/functions/v1/admob-ssv`

Supabase Edge Function secret `ADMOB_REWARDED_AD_UNIT_ID` must equal the rewarded unit ID. Never expose the Supabase service-role key or Cloudflare Stream API token in client code.

## Build requirements and validation

Requires Node.js 24+, JDK 21, Android SDK/API 36, and Android Studio. From the repository root:

```bash
npm install
npm run build
npx cap add android
npm run admob
npx cap sync android
cd android && ./gradlew assembleDebug
```

The GitHub Actions workflow runs the source checks, generates the Capacitor Android project, configures AdMob and email-confirmation deep links, builds `assembleDebug`, and uploads the APK artifact. A successful workflow run is required before treating the APK as build-verified. Physical-device testing, Play Console signing, and a production release remain separate release gates. Replace sample Unsplash posters with licensed production artwork before commercial release.
