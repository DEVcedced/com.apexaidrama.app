# APEX AI DRAMA - Android APK

## 1. Supabase (once)
- SQL Editor: run supabase-setup.sql (separate file).
- Also run supabase-admob.sql (rewarded-ad coins, max 5/day).
- Authentication > Providers > Email: turn OFF "Confirm email" while testing.

## 2. Build the APK (needs Node.js 18+ and Android Studio)
    npm install
    npx cap add android
    npm run admob
    npx cap sync
    npx cap open android
In Android Studio: Build > Build Bundle(s) / APK(s) > Build APK(s).
The file appears in android/app/build/outputs/apk/debug/app-debug.apk

Note: the app needs internet (Supabase + fonts). After editing www/, run: npx cap sync

## AdMob
Test ads are ON (Google test IDs). Before publishing: create an app in admob.google.com, then put your real App ID and the 3 ad unit IDs in www/admob-config.json, set "testing": false, run `npm run admob` and `npx cap sync`.
Never click your own live ads.
