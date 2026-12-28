# Cifrado companion · Rust CLI

Run in PowerShell from the repository root with stable Rust installed.

```powershell
$env:Path = "$HOME\.cargo\bin;$env:Path"
Set-Location baseline
cargo test --locked
cargo run -- public-demo ../carrier.png target/public.png "Hello Pa 🌅"
cargo run -- public-read target/public.png
```

Use a fresh output filename each time. Anyone can read public demos. Use only sample text.

## How the PNG works

The first four bytes identify the format. The next four give the payload length. Each byte uses eight red channels in row order. A red value of 33 gives one, 30 gives zero. Try counting the bytes in a message with an emoji. Why does it need more space than the same number of ASCII letters?

Use an 8-bit RGB or RGBA static PNG up to 4096 pixels per side. Re-encoding discards metadata and animation. Send as an original file attachment. Resizing or recompression may destroy data.

## Files

- `src/main.rs` handles commands and PNG input/output. The original `demo INPUT.png NEW.png` and `read INPUT.png` exercise uses `src/pixels.rs` for a single byte.
- `src/frame.rs` checks capacity and stores or extracts complete payloads. Unit tests live alongside the code.
- `Cargo.toml` selects dependencies. The image crate provides PNG support. `Cargo.lock` pins versions.
- `.gitignore` excludes build artifacts and local samples. Keep test output under `target/`.

## Profiles and verified contacts

Each person runs init once on their own PC. Choose a unique, long passphrase and keep it safe. Losing it or the local profile means losing access. Use test identities only.

```powershell
cargo run -- init CM CM.pub
cargo run -- init Pa Pa.pub
```

Exchange only the public .pub files. Meet in person and read the entire 64-character fingerprint from the other person's own screen. Replace the placeholder below with those digits. A fingerprint delivered alongside an untrusted file is insufficient.

```powershell
cargo run -- trust CM Pa Pa.pub PA_FINGERPRINT
cargo run -- trust Pa CM CM.pub CM_FINGERPRINT
cargo run -- check Pa CM
```

Use `cargo run -- export CM another.pub` to display your fingerprint again and write another public copy. Names are case sensitive in contact signatures. Use 1–32 ASCII letters or digits. Existing files and contacts cannot be overwritten.

### Key storage

`src/profile.rs` keeps each encrypted private profile and locally signed contact records under `%LOCALAPPDATA%\Cifrado\profile-NAME` on Windows or `$HOME/Cifrado/profile-NAME` elsewhere. Keep this directory private. Local usernames are labels, not proof of identity. The fingerprint check is what binds a person to their keys.

- age generates X25519 keys and encrypts the private profile using a passphrase and scrypt.
- ed25519-dalek signs and verifies contact records. rand supplies operating-system randomness for signing seeds.
- sha2 computes SHA-256 fingerprints of both public keys together.
- rpassword hides passphrase input. zeroize clears selected temporary secret buffers on drop.
- Cargo optimizes dependencies during development to keep passphrase operations usable.

## Send and open a signed message

After both people verify each other, CM runs the first command. Enter a single line at the hidden prompt. Send target/message.png as an original attachment. Pa saves it as received.png and runs the second command.

```powershell
cargo run -- protect CM Pa ../carrier.png target/message.png
cargo run -- open Pa CM received.png
```

`src/message.rs` signs the text, both public key fingerprints and a digest of the cover with Ed25519. The cover digest excludes the low bit of every red channel. The age library encrypts the signed packet for Pa. The CFE1 frame stores the ciphertext. Only after decryption and signature verification does the CLI display the locally verified sender label and text.

**Research prototype. Use test data only.** The cover remains public. The frame reveals that a payload exists and its size. Changes to unused red low bits can go unnoticed. The terminal displays recovered text and may retain it. A valid file can be replayed. There is no forward secrecy, revocation, Android client or protection against recipient copying. This protocol has not been independently audited.

### Checks

- [x] Unicode, capacity and invalid length
- [x] Profile protection, fingerprint mismatch and contact substitution
- [x] Saved encrypted PNG, wrong recipient, forged sender, changed cover and ciphertext
- [ ] Test original file delivery across two devices and compare their results

Cargo currently reports a future Rust compatibility warning for proc-macro-error2 2.0.1 via age. Recheck on dependency upgrades.

## Whole files · version 1

`src/attachment.rs` signs the raw file and both contact fingerprints under a separate format label. The signature and content are encrypted together with age. Only the format marker, approximate length and external filename are public. The receiver chooses the destination name. No path, extension or executable action comes from the sender. Empty inputs and files over 8 MiB are rejected. This format is separate from the public cover PNG.

After verifying contacts, CM can protect a photo or document. Pa picks a new filename when restoring the plaintext. Never run an unexpected attachment.

```powershell
cargo run -- seal CM Pa ../carrier.png target/letter.cifrado
cargo run -- unseal Pa CM target/letter.cifrado target/recovered.png
```

`seal` encrypts the whole file including embedded metadata. The recipient gets an exact copy, including any location data. Use a neutral outer filename. Output is never overwritten.

## Shared Android core

`src/lib.rs` exposes the same PNG reader, contacts, message and file operations to both clients. `src/mobile.rs` adapts byte arrays to these operations and uses the Android-only `jni` dependency for Kotlin calls. The phone wraps the serialized private keys in its own protected storage. The desktop keeps using the passphrase-protected profile. Never exchange private keys. Exchange public cards only.

Run `cargo test --locked` from this directory. The interoperability test uses the repository's carrier.png to check Android-format PNG creation, desktop verification and the reverse direction for whole files. Hardware and Android UI checks are separate.
