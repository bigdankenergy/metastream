[← README](../README.md)

# Build your own copy

MetaStream isn't in the App Store or on Google Play. You fork the repo, add your keys as GitHub secrets, and GitHub
Actions builds the app: `build-ipa` for iOS (on macOS runners, so no Mac needed) and `build-apk` for Android. You
install the result over USB from Windows, Linux or macOS.

| | iOS / iPadOS | Android |
|---|---|---|
| Device | iPhone or iPad on iOS 26.0+ | Phone on Android 13 (API 33)+ |
| Account | A **paid Apple Developer team** (yours, or a friend who exports a development certificate for you) | None |
| Workflow | `build-ipa` (`.github/workflows/build.yml`) | `build-apk` (`.github/workflows/build-apk.yml`) |
| Installs with | `pymobiledevice3` over USB | `adb` over USB |

Meta glasses and the Meta AI app are optional on both.

## Both platforms

### 1. Fork and rename

Fork this repo. Pick an app ID (**no hyphens**, Meta rejects them) and replace `com.saeedkolivand.metastream`:

- **iOS:** everywhere outside `android/` (`git grep -l com.saeedkolivand.metastream -- ':!android'` lists the files:
  `project.yml`, the plists, the app group and Keychain names).
- **Android:** only `applicationId` in `android/app/build.gradle.kts`. Leave `namespace` and the Kotlin packages alone.

Replace `metastream.iamsaeed.dev` with your redirect page host (step 3) in the files
`git grep -l metastream.iamsaeed.dev -- '*.swift' '*.kt'` lists.

### 2. Platform apps (optional, one per platform you want in Stream Manager)

One app per platform serves both builds.

| Platform | Where | Settings |
|---|---|---|
| Kick | kick.com → Settings → Developer (2FA required) | Redirect `https://<your-redirect-host>/oauth.html`, all scopes |
| Twitch | <https://dev.twitch.tv/console> | Redirect `http://localhost`, client type **Public** (device-code login, no secret) |
| Restream | <https://developers.restream.io/apps> | Redirect `https://<your-redirect-host>/oauth.html`, all permissions |
| Spotify | <https://developer.spotify.com/dashboard> | Add the exact redirect URI `https://bigdankenergy.github.io/metastream/oauth.html` to the app's Redirect URIs and save; authorization and token exchange both use this URI |
| YouTube | <https://console.cloud.google.com> | Enable *YouTube Data API v3*; OAuth consent screen (Testing, add yourself as test user); OAuth client of type **iOS** with your bundle ID (Android redirects to `com.googleusercontent.apps.<client-id-prefix>:/oauth2redirect`, using the client's reversed-ID scheme) |

### 3. Redirect page

Kick and Restream require an `https` redirect. `docs/oauth.html` is a static page that sends the browser back
into the app. Serve it with GitHub Pages (*Settings → Pages → Deploy from branch → `main` `/docs`*), optionally
behind a custom domain (add a `CNAME` record → `<you>.github.io`, **DNS only**).

### 4. Meta Wearables Developer Center (only for glasses)

Skip this step if you won't use Meta glasses. Without a Meta app ID, the iOS build hides every glasses control,
and on Android the glasses stay off until you turn them on in Settings.

1. Sign up at <https://wearables.developer.meta.com> and create a project. Add an iOS app (bundle ID = yours,
   Apple Team ID = the paid team's ID, universal link = `metastream://`) and/or an Android app (package = your
   `applicationId`). Enable the **Camera** permission with a rationale.
2. Copy **MetaAppID** and **ClientToken** (shown under *Application ID*).
3. In the Meta AI app: *Settings → App Info → tap the version 5× → Developer Mode on*. Glasses firmware ≥ v126, Meta AI ≥ V282.

### 5. Secrets

*Settings → Secrets and variables → Actions* in your fork. Both workflows read the same secrets:

| Secret | Value | Used by |
|---|---|---|
| `KICK_CLIENT_ID`, `TWITCH_CLIENT_ID`, `RESTREAM_CLIENT_ID`, `YOUTUBE_CLIENT_ID` | from step 2, only the ones you created | both |
| `META_APP_ID` | from step 4; leave out for a build without glasses | both |
| `CLIENT_TOKEN` | from step 4 | iOS |
| `IPA_PASSWORD` | any long random string; encrypts both build artifacts (the repo is public) | both |
| `TEAM_ID` | the paid team's 10-character Team ID | iOS |
| `P12_BASE64`, `P12_PASSWORD` | `base64 -w0 cert.p12`, and its export password (iOS step 1) | iOS |
| `PROVISIONING_PROFILE_BASE64` | `base64 -w0 profile.mobileprovision` (iOS step 1) | iOS |

The Kick and Restream client secrets never go in the apps: deploy `auth-proxy/` as a Cloudflare Worker with those secrets (steps in `auth-proxy/wrangler.jsonc`). Both OAuth and donation routes use `https://metastream.kevwebtech.workers.dev`; keep `PlatformConfig.authProxy` (iOS) and `AUTH_PROXY` (Android) pointed at this Worker. Deploy the updated Worker and configure its Kick/Restream secrets before using OAuth on this hostname.

### Donation sources: Ko-fi, StreamElements, and Zelle

StreamElements continues to connect with its JWT and built-in API/socket integration. Ko-fi sends donation and
subscription events directly to the authenticated Worker webhook; Streamer.bot is not required. Zelle events can be
sent by an event sender such as Streamer.bot to the Worker's normalized-event endpoint.

1. In `auth-proxy/`, create the D1 database if needed with `npx wrangler d1 create metastream-donations`, then put its
   ID in `d1_databases[0].database_id` in `wrangler.jsonc`.
2. Apply pending migrations and deploy from `auth-proxy/`:
   `npx wrangler d1 migrations apply metastream-donations --remote`, then `npx wrangler deploy`.
   Migration `0002_kofi_donations.sql` limits the table to Ko-fi; migration `0003_kofi_zelle_donations.sql` adds Zelle.
   Legacy Cash App/PayPal webhook rows are intentionally discarded.
3. In Ko-fi, open **Settings → API → Webhooks**, add this webhook URL:
   `https://metastream.kevwebtech.workers.dev/donations/kofi`. Copy Ko-fi's verification token.
4. Store that exact verification token as the Worker secret by running
   `npx wrangler secret put KOFI_WEBHOOK_TOKEN` from `auth-proxy/` and pasting the token when prompted. Do not put
   the token in source control or shared logs.
5. In MetaStream, open **Settings → Donation sources → Ko-fi** and save the same verification token. The apps poll
   the Worker's authenticated feed; on first connection, existing events are imported without alerts, then new
   donations/subscriptions are counted and announced once.
6. For Zelle, create a secret token for the event sender, then set it as a Worker secret with
   `npx wrangler secret put ZELLE_WEBHOOK_TOKEN`. Save that same token in **Settings → Donation sources → Zelle**.
   Configure the sender to POST to `https://metastream.kevwebtech.workers.dev/donations/zelle` with
   `Authorization: Bearer <token>` and a JSON body containing `id`, `amount`, `currency`, `name`, `message`,
   `created_at` (ISO 8601), and an optional successful `status` (`paid`, `completed`, `succeeded`, or `success`).
   Amount must be positive, and `currency` must be a three-letter currency code. Zelle itself does not send this
   webhook; the sender must receive/observe the payment event and forward it.

Ko-fi posts its standard `application/x-www-form-urlencoded` webhook containing a JSON `data` field. The Worker checks
`verification_token`, deduplicates by Ko-fi `message_id`, stores accepted events in D1 for up to 90 days, and ignores
shop/commission/test events. A test donation should receive HTTP 200 but is not recorded; a new event returns HTTP 201,
and a duplicate returns HTTP 200. An unauthenticated GET to either webhook feed should return HTTP 401 when its secret
is configured; HTTP 404 means the Worker/route is not deployed at that hostname.


Put the `IPA_PASSWORD` value in `signing/ipa-password.txt` too (gitignored); the install commands below read it.
Install the tools once (on Windows, run these in Git Bash, which ships `openssl`):

```bash
gh auth login
pip install pymobiledevice3        # iOS
# Android: install platform-tools (adb) from developer.android.com/tools/releases/platform-tools
```

## iOS and iPadOS

### 1. Apple signing (the paid-team part)

In <https://developer.apple.com/account> → Certificates, Identifiers & Profiles:

1. **Devices** → register your iPhone's UDID (`pymobiledevice3 usbmux list`).
2. **Identifiers** → App ID with your bundle ID; enable **Access Wi-Fi Information** and **Hotspot** (the glasses need both).
3. **Profiles** → *iOS App Development* profile for that App ID, your device, an Apple Development certificate → download.
4. Export that certificate **with its private key** from Keychain Access as a `.p12`.

### 2. Build and install

Push to `main` or run the *build-ipa* workflow. Then, from the repo root with every iPhone/iPad unlocked and on USB:

```bash
gh run list -w build-ipa -L 1                    # wait until the newest run says "completed success"
rm -f build/MetaStream.ipa.enc build/MetaStream.ipa
gh run download -n MetaStream-ipa -D build       # newest artifact
openssl enc -d -aes-256-cbc -pbkdf2 -in build/MetaStream.ipa.enc -out build/MetaStream.ipa -pass file:signing/ipa-password.txt
for udid in $(pymobiledevice3 usbmux list --usb --simple | grep -oE '[0-9A-F]{8}-[0-9A-F]{16}'); do
  pymobiledevice3 apps install --udid "$udid" build/MetaStream.ipa && echo "OK $udid" || echo "FAILED $udid"
done
```

Each device must print `OK`; `pymobiledevice3` reports errors on stderr, so don't pipe it into `tail`. If a device
fails: unlock it, tap *Trust* on it, replug, and rerun only the loop. `bad decrypt` means the wrong password file.

First launch: *Settings → General → VPN & Device Management → trust the developer*. The development profile is valid
for a year; rebuilds install over the previous version and keep your settings. A device must be in the profile
(step 1) or the install fails with a provisioning error. Windows needs the *Apple Devices* app (or iTunes) for the
USB driver.

### Why a paid Apple team

Since DAT SDK 0.8 the glasses send video over a direct Wi-Fi link. Joining it needs two entitlements,
`com.apple.developer.networking.HotspotConfiguration` and `com.apple.developer.networking.wifi-info`, which Apple only
grants to paid teams. A build signed with a free Apple ID (Sideloadly, AltStore) registers the glasses and connects
over Bluetooth but never receives a frame. This is Apple's rule, and the app can't work around it.

## Android

### 1. Build and install

Push to `main` (changes under `android/`) or run the *build-apk* workflow. On the phone, turn on *Developer options →
USB debugging*, then from the repo root:

```bash
gh run list -w build-apk -L 1                    # wait until the newest run says "completed success"
rm -f build/MetaStream-*.apk*
gh run download -n MetaStream-apk -D build
openssl enc -d -aes-256-cbc -pbkdf2 -in build/MetaStream-arm64-v8a.apk.enc -out build/MetaStream.apk -pass file:signing/ipa-password.txt
adb install -r build/MetaStream.apk
```

The artifact has one APK per CPU: `arm64-v8a` (almost every phone), `armeabi-v7a` (old 32-bit phones), `x86_64`
(emulator). Not sure which one a phone needs? `adb shell getprop ro.product.cpu.abi`.

The APK is a release build signed with one fixed key, so each build installs over the last and keeps its settings. The
key lives in `signing/android-release.jks` (password in `signing/android-keystore-password.txt`). CI rebuilds it from
the `ANDROID_KEYSTORE_BASE64` and `ANDROID_KEYSTORE_PASSWORD` secrets. Keep a backup: a new key means every phone has to
uninstall once (`adb uninstall <your applicationId>`), which clears its settings. Without the keystore (a fresh clone),
release builds fall back to the debug key.

### 2. Build locally (optional)

Install JDK 17 and the Android 37 SDK platform, and set `ANDROID_HOME` to your SDK directory. Credentials are read from
environment variables; `local.properties` is not needed. In Git Bash, set any credentials you use before building:

```bash
export KICK_CLIENT_ID="..."
export TWITCH_CLIENT_ID="..."
export RESTREAM_CLIENT_ID="..."
export YOUTUBE_CLIENT_ID="..."
export META_APP_ID="..."       # optional, for Meta glasses
export CLIENT_TOKEN="..."      # optional, for Meta glasses
cd android
./gradlew assembleDebug                          # app/build/outputs/apk/debug/app-<abi>-debug.apk (arm64-v8a for phones, x86_64 for the emulator)
./gradlew installDebug                           # straight onto the connected phone
```

For platforms you want to connect, use their client IDs as environment variables. CI builds receive them from GitHub
repository secrets; local builds without credentials still work, but those platform connections remain unavailable.

## Security notes

- `android/local.properties` may be created by Android Studio for its SDK path, but is not needed for credentials.
  Keep credentials in environment variables or GitHub secrets, never source control.
- The `signing/` folder (certificate, profile, client-ID files, artifact password) is gitignored. Never commit it.
- Build artifacts are encrypted because anyone with a GitHub account can download public-repo artifacts, and both
  the IPA and the APK embed OAuth client secrets. Development-signed IPAs only install on the UDIDs in the profile;
  APKs install anywhere, so keep the decrypted file to yourself.
- Streaming-platform tokens stay on the device: the iOS Keychain and Android's encrypted storage. Donation webhook
  tokens are also stored in app-secure storage, but must be shared with Cloudflare as Worker secrets and with the
  configured event sender. Normalized donation events are stored in the Worker's D1 database for up to 90 days.
