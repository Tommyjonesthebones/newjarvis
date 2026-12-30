# Android

The Android APK is an installable mobile client for an existing OpenJarvis API
server. It does not start the desktop Python service or bundle an inference
runtime. Set the server URL in **Settings → API URL** to an address reachable
from the phone. For release builds, use an HTTPS endpoint; Android release
builds block unencrypted HTTP traffic by default.

## Device app access

In **Settings → Device apps**, select which installed apps OpenJarvis may
launch. **Allow AI screen access and interaction** is a separate, off-by-default
choice for each selected app. Enabling it also requires you to enable the
OpenJarvis Accessibility service in Android Settings. Android will show its
system-level disclosure before enabling the service.

The service filters accessibility events to packages with that second option
enabled. The assistant can list selected apps, launch them, read visible
accessibility text, and click/type/press Back. Each launch, screen read, and UI
action requires a separate confirmation in OpenJarvis. A confirmed screen read
is sent to the configured OpenJarvis server; screen text is not stored by the
device-access integration. Password fields are not included in screen reads or
eligible for text entry. Apps set to launch-only are not exposed to screen
reading or interaction.

The Accessibility service must remain disabled unless you explicitly enable
it. The app does not request broad package visibility: the chooser is limited
to apps with launcher activities. General-purpose app automation may be
restricted by Google Play's Accessibility policy, so this build is intended
for direct installation unless the distribution use case qualifies.

## Build an APK

Install the Android SDK, Android NDK, Java 17, Rust, and Node.js 22. Then run:

```bash
cd frontend
npm ci
npx tauri android init --ci
node scripts/prepare-android.mjs
VITE_ANDROID_CLIENT=true npx tauri android build --target aarch64 --apk --ci
```

The local Tauri release output is generated under
`src-tauri/gen/android/app/build/outputs/apk/` and is unsigned by default.

The `Android APK` GitHub Actions workflow signs the APK with a temporary debug
key for sideload testing, then uploads it as the `openjarvis-android-apk`
artifact. This key is not suitable for Play Store distribution or signing
future upgrades; use a persistent release key for those.

On-device model inference is not included in this Android client yet; it will
be added as a separate model source when an Android-native runtime is integrated.
