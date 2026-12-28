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
