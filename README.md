# Yomi

<img src="assets/images/icon.png" alt="Yomi app icon" width="88">

**Yomi** is a video player for Android and iOS, built with Expo and React Native. Android is the primary target, with iOS supported from the same codebase.

Yomi combines an on-device video library and a gesture-driven player with playlists, watch history, WebDAV browsing, and Cloudflare R2 integration.

## Features

### Video library
- Browse videos by folder, folder tree, or the complete library.
- Choose list or grid view for every screen (Settings → List or grid view), sort naturally, and search the library.
- Resume playback and see new-video and watch-progress markers.
- Hide folders and select multiple videos to play, share, delete, or add to playlists.

### Video player
- Resume playback, autoplay, shuffle, and repeat.
- Playback speed from 0.25× to 4×.
- Select audio and subtitle tracks.
- Load external SRT, VTT, and ASS subtitle files, with timing delay and subtitle styling controls.
- Choose video scaling, rotate the display, lock player controls, and use picture-in-picture.
- Support background playback where the platform and device allow it.

### Gestures and controls
- Swipe to seek and adjust brightness or volume.
- Double-tap playback controls.
- Pinch to zoom and pan.
- Press and hold to temporarily increase playback speed to 2×; the speed is adjustable.
- Customize player button size, opacity, background, and visibility (**Settings → Player**).
- See an on-screen level when changing the volume with the phone's volume keys.

### Playlists, network, and cloud
- Create playlists and keep watch history.
- Play a video from a URL.
- Browse and stream from WebDAV servers.
- Connect Cloudflare R2 buckets to list, stream, download, rename, and delete videos, with optional thumbnails (off by default). Each one downloads only the video's index and first frame, never more than a set limit (0.5 MB unless changed below), then stays cached. Videos that need more keep the film icon. For almost no data, upload a picture under 100 KB with the same name next to a video (`Film.mp4` and `Film.jpg`).
- Optionally ship a shared, read-only R2 storage that is unlocked with a password.
- **Downloads** lists unfinished and finished downloads. Open it from a tab in the bottom bar or from an icon at the top of Videos (**Settings → Appearance → Downloads button**). Pause and resume from where it stopped, or cancel, which deletes the partial file. One video downloads at a time; the rest wait.
- Keep downloads in internal storage or on an SD card (**Settings → Network & downloads**), and move existing ones between them. App settings, playlists, passwords and thumbnails stay in internal storage.
- Play downloaded videos offline, and optionally copy downloads to the device gallery.
- Open videos shared from other apps.

### Personalization and data
- Switch between system, light and dark themes with one tap (**Settings → Appearance**), with an optional liquid-glass appearance. Player controls and dialogs follow the theme.
- Customize folder colours and optionally show a Playlists tab.
- Tune gestures and preferred languages.
- Back up and restore app data without a recovery key. The backup file holds your passwords as readable text, so keep it private.
- Store R2 credentials and WebDAV passwords in secure storage.

## Over-the-air updates

Yomi uses EAS Update to deliver JavaScript, assets, and dynamic app-config changes that are compatible with the installed native runtime. Native dependency, permission, plugin, or other native-runtime changes still require a new APK/AAB.

The first build you distribute should include `expo-updates` and this EAS configuration. Since no earlier Yomi builds have been distributed, there is no separate migration build to prepare: make the first public build OTA-ready from the start.

## Thumbnail settings

Thumbnail behavior is controlled by each user inside **Settings → Network & downloads**. No Expo/EAS thumbnail environment variables are needed. The settings are saved on that phone:

- **Maximum data per thumbnail:** 32 KB to 2048 KB.
- **Thumbnail width:** 64 to 480 pixels; height follows the video frame ratio.
- **JPEG image quality:** 10% to 90%.

Changing a thumbnail setting clears cached previews so they are regenerated using the new values. The **Show R2 video thumbnails** switch can disable thumbnail downloads entirely.

## Shared R2 storage (optional)

The shared drive is a Cloudflare R2 bucket that opens with a password. A server on Render checks the password and returns the bucket credentials; the app then lists, streams, downloads and makes thumbnails straight from R2. No video data passes through Render.

The app keeps the credentials in memory only. Leaving the shared drive, or closing the app, discards them, and the password is asked again. A download already queued keeps a signed link for that one video, also in memory only, so it can finish.

### Server

The server provides `POST /api/shared-drive/credentials`. It takes `{"password":"..."}` and returns `accountId`, `bucket`, `accessKeyId`, `secretAccessKey`, `sessionToken` and `expiresIn` (seconds), or `{"error":"..."}` with a 4xx or 5xx status.

Return [temporary credentials](https://developers.cloudflare.com/r2/api/s3/temporary-credentials/) limited to `object-read-only` on the one bucket, never a key that can write or delete: anyone who knows the password receives them and could use them outside Yomi. Rate-limit wrong passwords and use a long one.

### Expo

Set one optional variable in each EAS environment (`development`, `preview` and `production`):

| Name | Value |
| --- | --- |
| `BASE_URL` | Root HTTPS URL of the Render service, e.g. `https://your-service.onrender.com` |

Do not set the password or any R2 keys in Expo. Deploy the server first, then publish an EAS Update.

## App size

Android builds include only the ARM processor types (`armeabi-v7a` and `arm64-v8a`), which keeps the APK small. To run on an x86 emulator, add `x86_64` to `buildArchs` in `app.json` for that build.

## Requirements

- Node.js and npm.
- Android Studio and the Android SDK for local Android builds.
- Xcode on macOS for local iOS builds.
- An Expo account and EAS access for cloud builds.

Yomi uses native modules, including `expo-video`, media-library access, secure storage, and device controls. **Expo Go is not a supported runtime for this project.** Use a native build for development and testing.

## Getting started

Clone this repository and install dependencies:

```bash
git clone https://github.com/Chaloyeshapar/Yomiapp.git
cd Yomiapp
npm install
cp .env.example .env
```

Fill in the required values in `.env` before running Expo commands. Never commit the actual `.env` file.

Run a native development build locally:

```bash
npm run android
```

On macOS with Xcode installed, run the iOS app with:

```bash
npm run ios
```

The `start` script is also available for starting the Expo bundler:

```bash
npm run start
```

## Cloud builds with EAS

The repository includes three Android build profiles in `eas.json`:

| Profile | Output | Use |
| --- | --- | --- |
| `preview` | APK | Internal testing and distribution |
| `production` | APK | Production APK |
| `store` | Android App Bundle (AAB) | Google Play submission |

Build an APK for internal testing:

```bash
npx eas-cli@latest build --platform android --profile preview
```

Build the production APK:

```bash
npx eas-cli@latest build --platform android --profile production
```

Build an Android App Bundle for Google Play:

```bash
npx eas-cli@latest build --platform android --profile store
```

The EAS configuration uses remote app-version management and automatically increments build numbers for these profiles.

### Expo project identity

This repository is linked to the existing Expo project whose slug is **`yomii`**. That slug is intentionally fixed in `app.json`; the visible app name remains **Yomi**, and the npm package name remains **`yomi`**. These names do not need to match.

The `EAS_PROJECT_ID` value must be the UUID of that exact Expo project. An EAS project ID is permanently associated with one slug, so do not replace it with an ID belonging to another project. Do not set `APP_SLUG`; it is not used by the app config.

### Expo/EAS environment variables

The dynamic config reads these variables when resolving the app config. Configure the required values in **all three** EAS environments used by the build profiles: `development`, `preview`, and `production`.

| Variable | Required | Purpose |
| --- | --- | --- |
| `EAS_PROJECT_ID` | Yes | UUID of the existing Expo project with slug `yomii`; use the same value in every environment. |
| `IOS_BUNDLE_ID` | Yes | Existing iOS bundle identifier for this app. |
| `ANDROID_PACKAGE` | Yes | Existing Android application ID for this app. |
| `APP_NAME` | No | Display name; defaults to `Yomi`. |
| `APP_VERSION` | No | App version; defaults to `1.3.0`. EAS uses remote app-version management for build numbers. |
| `APP_OWNER` | No | Expo account or organization slug. |
| `APP_SCHEME` | No | Deep-link scheme; defaults to `yomii`. |
| `BASE_URL` | No | Root HTTPS URL of the shared-drive Render service. |

These are app-configuration values, not credentials. In Expo, use **Plain text** or **Sensitive** visibility for them; EAS **Secret** variables are not available when EAS CLI resolves a dynamic app config. See [Expo's environment-variable usage guide](https://docs.expo.dev/eas/environment-variables/usage/).

For local commands, copy `.env.example` to `.env` and fill in the same IDs. Then verify the fully resolved config before building:

```bash
npx expo config --json
npx eas-cli@latest project:info
```

The resolved config must show `slug: "yomii"`, and its `extra.eas.projectId` must be the ID of the same Expo project. If `project:info` reports a different project, stop and correct `EAS_PROJECT_ID` in all three EAS environments before building.

Native app identifiers and plugin settings are also defined in `app.json` and `app.config.ts`. Review these files before changing application identity, native permissions, plugins, or build properties.

## Quality checks

Run the checks defined by this repository:

```bash
npm run typecheck
npm run lint
npm test
```

## Project structure

```text
.
├── assets/             # App icons, splash screen, and other assets
├── src/
│   ├── app/            # Expo Router routes and screens
│   ├── components/     # Shared UI components
│   ├── lib/            # Library, storage, subtitles, WebDAV, and R2 logic
│   ├── player/         # Player screen, controls, and gestures
│   └── theme.ts        # Theme definitions
├── modules/            # Local native module that finds the SD card
├── tests/              # Unit tests
├── app.json            # Static Expo app identity and native configuration
├── app.config.ts       # Dynamic Expo/EAS environment configuration
├── eas.json            # EAS build and submit profiles
├── package.json        # Dependencies and scripts
└── tsconfig.json       # TypeScript configuration
```

## Known limitations

| Limitation | Details |
| --- | --- |
| Software video decoders | Yomi uses device decoders through `expo-video`; some formats or audio codecs (including AC-3, DTS, and TrueHD) may not play on a given device. |
| Background R2 downloads | Downloads run while Yomi is open or recently used. If Android closes the app, they wait, paused, in the Downloads tab. |
| SD card | Removable cards only. Uninstalling Yomi deletes its downloads there too. |
| Very large R2 renames | R2 files larger than approximately 5 GB cannot be renamed using the current single-request copy flow. |
| HLS and DASH in R2 buckets | These streaming formats are not supported for R2 playback because each segment would need its own signed URL. |
| SMB, FTP, and SFTP | These protocols are not implemented; WebDAV is supported. |
| Additional library features | A vault, recycle bin, local-file renaming, and Android TV interface are not implemented. |
| Local sidecar subtitles on Android | Android media access is limited to video files, so subtitles beside local videos must be selected from the player subtitle panel. |
| Styled external ASS subtitles | External ASS subtitles are displayed as plain text. |

## License

Yomi is distributed under the [GNU General Public License v3.0](LICENSE).

## Download notification

While a file downloads, Android's notification area shows its name, progress bar, size, what is left, speed and time left. A small foreground service keeps downloads going when you leave Yomi. Turn it off in **Settings → Network & downloads → Download notification**. Android 13 and newer asks once for notification permission.

## Video decoders

`plugins/with-nextlib-video.js` adds [NextLib](https://github.com/anilbeesetti/nextlib) (FFmpeg) to expo-video, so videos the phone's chip cannot decode, such as 10-bit HEVC, play on the processor. `package.json` sets `expo.autolinking.android.buildFromSource` for `expo-video`: without it, Expo uses a prebuilt copy and the plugin's change is ignored. Needs a new APK, not an OTA update.
