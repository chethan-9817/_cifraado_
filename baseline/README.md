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
