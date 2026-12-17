# Lite 2.0 Android Release Guide (`RELEASE_GUIDE.md`)

## 1. Build Prerequisites (Windows)
- **JDK 17:** `D:\Java\jdk-17` (`JAVA_HOME`)
- **Android SDK:** `D:\Android\Sdk` (`ANDROID_HOME` / `ANDROID_SDK_ROOT`)
- **Gradle User Home:** `D:\Android\Gradle` (`GRADLE_USER_HOME`)
- **Node.js & npm:** Installed dependencies (`npm install`)

## 2. Release Signing Setup (Outside Git Repository)
Lite reads release signing credentials from environment variables (`LITE_UPLOAD_STORE_FILE`, `LITE_UPLOAD_KEY_ALIAS`, `LITE_UPLOAD_STORE_PASSWORD`, `LITE_UPLOAD_KEY_PASSWORD`) or from `D:\Lite-Release-Signing\signing.properties`. Release builds fail immediately if signing credentials are missing—they never fall back to debug signing.

### Generate a Private Keystore (One-Time)
```powershell
New-Item -ItemType Directory -Force -Path "D:\Lite-Release-Signing"
& "D:\Java\jdk-17\bin\keytool.exe" -genkeypair -v `
  -keystore "D:\Lite-Release-Signing\lite-release.jks" `
  -alias lite-release `
  -keyalg RSA -keysize 2048 -validity 10000
```

> [!CAUTION]
> **Keep `D:\Lite-Release-Signing\lite-release.jks` and its passwords backed up securely offline.**
> Losing this keystore prevents future in-place APK updates over an existing installation.

## 3. Local Standalone Release APK Generation
```powershell
$env:JAVA_HOME = "D:\Java\jdk-17"
$env:ANDROID_HOME = "D:\Android\Sdk"
$env:ANDROID_SDK_ROOT = "D:\Android\Sdk"
$env:GRADLE_USER_HOME = "D:\Android\Gradle"

cd D:\Lite-Finance-App\android
.\gradlew.bat assembleRelease
```

### APK Output Location & Verified Build Details (v2.0.0)
- **Output Path:** `D:\Lite-Finance-App\android\app\build\outputs\apk\release\app-release.apk`
- **APK Size:** `93,688,095` bytes (~89.3 MB)
- **Application ID:** `com.kosh.finance` (`versionName: 2.0.0`, `versionCode: 2`, `minSdkVersion: 24`)
- **Architectures:** `arm64-v8a`, `armeabi-v7a`, `x86`, `x86_64`
- **Embedded JS Bundle:** `assets/index.android.bundle` (`4,129,424` bytes)
- **Signature Verification (`apksigner`):** Verified (APK Signature Scheme v2, 1 signer, RSA 2048-bit, SHA-256 `07ee6c01c7283c0d04cd2619e65e12fac9fe1984b5a348eb3c6db1ad4647b548`).

### Verify Signature
```powershell
& "D:\Android\Sdk\build-tools\35.0.0\apksigner.bat" verify --verbose --print-certs `
  "D:\Lite-Finance-App\android\app\build\outputs\apk\release\app-release.apk"
```

## 4. Physical Android Phone Installation
### Option A: Direct APK Transfer (No USB Debugging Required)
1. Copy `app-release.apk` to your phone (e.g., `Downloads` folder).
2. Open the Android Files app and tap `app-release.apk`.
3. If prompted, allow **Install unknown apps** for the Files app, complete installation, then disable that permission afterward in Android Settings.
4. Keep Google Play Protect enabled.

### Option B: ADB Install
```powershell
& "D:\Android\Sdk\platform-tools\adb.exe" install -r "D:\Lite-Finance-App\android\app\build\outputs\apk\release\app-release.apk"
```

## 5. Future Updates & Versioning
1. Increment `versionCode` (e.g., `2` -> `3`) and update `versionName` in `android/app/build.gradle` and `app.json`.
2. Build with the **same** `applicationId` (`com.kosh.finance`) and **same** `lite-release.jks` keystore.
3. Install **over** the existing app (do **not** uninstall first) so SQLite data and SecureStore keys remain intact.

## 6. Migrating Data from Older `com.personalfinanceos.app` Builds
Because `com.kosh.finance` is a new Android application ID, Android isolates its private storage from `com.personalfinanceos.app`:
1. Open the existing app (`com.personalfinanceos.app`) → **Manage → Data center & Settings → Export complete backup**, and save the `.json` / `.litebackup` file to `Downloads`.
2. Install the new `कOSH:` (`com.kosh.finance`) APK.
3. Open `कOSH:` → **Manage → Data center & Settings → Import backup** and select the exported backup file.
4. Verify all accounts, balances, goals, and recurring payments before uninstalling the old dev build.

## 7. Troubleshooting
- **App not installed / conflicting package:** An existing debug-signed build with `com.kosh.finance` is installed. Export a backup first, uninstall the debug build, then install the release APK.
- **Missing signing configuration error:** Ensure `D:\Lite-Release-Signing\signing.properties` or all 4 `LITE_UPLOAD_*` environment variables are set.

