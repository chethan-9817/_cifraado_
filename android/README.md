# Cifrado for Android

A local research build for sample data. This repository distributes source only. There is no hosted APK or Play Store release.

## First exchange

1. Install your own build on both devices. Use Android 9 or newer on ARM64, or a compatible x86-64 emulator. Use a screen lock.
2. On each device, open **My public card**. Share the .pub file with the other person as a document. Keep the private profile on its own device.
3. Choose **Verify a contact**. Give the person a local name, select their card and compare **all eight groups** with their screen in person. Stop on any mismatch. Both people must do this.
4. Choose **Private photo or document** for an encrypted .cifrado file, or **Private text in a public PNG** for an encrypted message. Select the intended recipient and file. Enter text if prompted.
5. Tap **Protect** and send the original output as a file. A visible PNG cover stays public. Resizing, cropping or recompression may break recovery.
6. The recipient selects **Open protected file or PNG**, chooses the expected sender and original file, and taps **Verify and open**. Android Share or Open with can supply a file directly. If the sender or key is wrong, or verification fails, no message is shown.

The sender and receiver can also use the [Rust CLI](../baseline/README.md). Ignore spaces when entering an Android fingerprint on the CLI. Never trust a fingerprint from the same unverified channel as the card.

## Build on Windows

Install Rust with rustup, Android Studio with JDK 25, SDK Platform 36, Build Tools 36.0.0, platform-tools and NDK 28.2.13676358. Run in PowerShell from the repository root.

```powershell
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
$env:ANDROID_HOME = "$HOME\AppData\Local\Android\Sdk"
$env:Path = "$HOME\.cargo\bin;$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:Path"
rustup target add aarch64-linux-android x86_64-linux-android
.\android\build.ps1
```

The local debug build is `android/build/outputs/apk/debug/Cifrado-debug.apk`. The build script compiles both Rust libraries first. It downloads the Gradle 9.6.0 wrapper JAR if missing and verifies its published SHA-256 before running it. The build targets SDK 36. Run it again after changing Rust. Android Studio alone does not rebuild Rust. Use your own local APK and a test device you control. On a connected test emulator:

```powershell
adb devices
adb -s emulator-5554 install -r android/build/outputs/apk/debug/Cifrado-debug.apk
```

Replace the example serial with the intended emulator. Opening an ordinary PNG does not install an app. The web launcher requests the installed package on supported Android browsers. It passes no file, key or message. **Invite someone** shares this guide.

## Tests

From the android directory, use a disposable unlocked emulator with no credential prompt. Do not run instrumentation against a personal profile. It writes test records, and Gradle can remove test app data.

```powershell
.\gradlew.bat lintDebug connectedDebugAndroidTest
```

The Android tests cover the Rust bridge, local storage, contact screens and incoming shared attachments. For a separate real-world check, exchange cards on two phones and send an original PNG and an encrypted document through the intended messaging app. Compare file hashes before and after transfer. Record the app version, device and observed outcome. Try a wrong sender and a modified file.

## What to read

- `src/main/java/app/cifrado/MainActivity.kt` builds the screens with native Kotlin views, runs file work in the background and uses the Android picker and share sheet.
- `Core.kt` calls the shared Rust library through JNI. An Android Keystore AES-GCM key wraps the serialized private identity and contact cards. The app handles decrypted key bytes in memory. Local contact names are visible in the app's private preferences.
- `AndroidManifest.xml` declares launch and sharing entry points. AndroidX Core supplies FileProvider and compatibility helpers. `res/xml/outbox.xml` limits shareable cache paths. `data_rules.xml` excludes preferences from backup and migration. `mark.xml` draws the launcher icon. `strings.xml` holds status messages.
- `build.ps1` builds Rust for ARM64 and x86-64. The Gradle wrapper, settings, properties and build file pin tooling, configure repositories, compile Kotlin and package the APK. `.gitignore` keeps generated files and signing keys out of Git.
- `src/androidTest/.../CompanionTest.kt` uses AndroidX Test Runner and JUnit for emulator checks.

## Limits

Use nonempty files up to 8 MiB. PNG covers must be static 8-bit RGB or RGBA, at most 4096 pixels per side. Text must fit the remaining cover capacity. File size and format may be visible. The original filename is not included in a protected file. Verify the extension before opening a recovered document. A saved private copy is plaintext and may include location metadata.

This is a debuggable prototype without an independent security audit. Screen-lock authentication only runs when a lock is configured. The app requests screenshot protection but cannot prevent copying or external photography. It has no key recovery, forward secrecy, revocation or replay protection. Uninstalling or clearing storage can permanently lose access. Use no real secrets.
