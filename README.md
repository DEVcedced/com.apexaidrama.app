# Apex AI Drama — Full-Stack Android, AdMob, Firebase, Supabase, Cloudflare & Telegram Kit

Ready to push to **GitHub**, hand off to **ChatGPT**, or open in **Android Studio**.

## Project Structure
- `app/src/main/assets/index.html` — Full Apex AI Drama vertical streaming UI + `AndroidAdMob` JS bridge
- `app/src/main/java/com/apex/aidrama/MainActivity.kt` — Kotlin WebView + Google AdMob Interstitial & Rewarded bridge
- `firebase/firebase-config.example.js` — Firebase Auth & Analytics template
- `supabase/schema.sql` — PostgreSQL tables for profiles, dramas, episodes, and reports
- `cloudflare-worker/worker.js` & `wrangler.toml` — Cloudflare Worker + R2 video CDN + Telegram report webhook
- `.github/workflows/android-apk.yml` — GitHub Actions workflow to build the `.apk` automatically
- `.env.example` — All required environment keys (Firebase, Supabase, Cloudflare, Telegram, AdMob)

## Quick Setup
1. **Supabase**: Run `supabase/schema.sql` in your Supabase SQL Editor.
2. **Cloudflare**: Deploy `cloudflare-worker/worker.js` with `wrangler deploy` and set `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ADMIN_CHAT_ID`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY` as Worker secrets.
3. **Firebase**: Add your `google-services.json` to `app/` and fill in `firebase/firebase-config.example.js`.
4. **AdMob & APK**: Replace the test AdMob IDs in `AndroidManifest.xml` and `MainActivity.kt`, then build in Android Studio or via GitHub Actions.

## Push to Your GitHub Repo
Run these commands inside the extracted `apex-ai-drama-android` folder (or run `bash PUSH_TO_GITHUB.sh`):
```bash
git init
git branch -M main
git add .
git commit -m "Initial Apex AI Drama setup"
git remote add origin https://github.com/DEVcedrick-project/Apex-AI-Drama.git
git push -u origin main
```
Once pushed, GitHub Actions (`.github/workflows/android-apk.yml`) will automatically build your debug `.apk`.
