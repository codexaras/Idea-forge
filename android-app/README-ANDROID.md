# JeevanSetu 112 — Android APK (demo wrapper)

A minimal WebView app that wraps the JeevanSetu web app with native
microphone + GPS permission grants, so Voice SOS works on the phone.

## Build (any machine with Android Studio, ~10 minutes)
1. Open Android Studio → "Open" → select this `android-app` folder.
2. Let Gradle sync (first time downloads dependencies).
3. Edit ONE line in `app/src/main/java/com/jeevansetu/app/MainActivity.kt`:
   set `APP_URL` to your ngrok HTTPS URL (recommended) or laptop LAN IP.
4. Build → Build Bundle(s)/APK(s) → Build APK(s).
5. APK appears at `app/build/outputs/apk/debug/app-debug.apk` —
   send to the phone (WhatsApp/USB), install (allow unknown sources).

## No Android Studio? Use the PWA instead (identical demo)
1. On the laptop: `ngrok http 3000`  → copy the https URL.
2. Open that URL in Chrome on the phone → ⋮ menu → "Add to Home screen".
3. JeevanSetu installs with its icon; launches fullscreen like an app,
   with working mic + GPS (HTTPS = secure context).

Note: the laptop must keep running `start-all.bat` (it is the server),
and phone + laptop on the same network is NOT required when using ngrok.
