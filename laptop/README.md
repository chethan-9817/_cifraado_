# Cifrado Laptop

Run `npm.cmd ci` once, then `npm.cmd run laptop` from the repository root with Node.js and stable Rust installed. Keep the terminal running. Open [the workspace](http://127.0.0.1:4173/app). Stop the server with Ctrl+C. The regular Vite demo alone cannot process private files.

## First exchange

1. **Create profile** with a unique local name (1–32 ASCII letters or digits) and a long passphrase of at least 15 characters. **Unlock** also accepts an existing desktop CLI profile. Each phone or laptop has its own identity.
2. Both people download and exchange their public .pub cards. Under **Contacts**, give the other person a local name and select their card. Compare every fingerprint group with the other person's own device in person. Stop on any mismatch. Confirm the match on both sides.
3. Under **Protect**, select a verified recipient. Choose **Entire photo or document** to encrypt all bytes, including metadata. Choose **Text in a visible PNG** to keep the cover public and the message private. Download the output and send the original as a file. A resized or recompressed PNG may fail to open.
4. Under **Open**, select the expected sender and the attachment. The app displays the sender only after signature verification. A saved recovered file is plaintext. Check its type before opening it.
5. Use **Lock** when finished. Each tab has a separate session. It expires after five minutes without a successful operation. There is no passphrase reset. Downloads remain after locking.

For a local exercise, use two test profiles in separate tabs and exchange their cards. Try opening the result with the sender profile. It should fail. For a real exchange test, repeat with Android and compare the recovered file to the original.

## Files and limits

- `index.html`, `app.css` and `app.js` provide the forms, local artwork, browser file picker, image previews and downloads.
- `start.mjs` builds the Rust executable and the existing 3D introduction, then starts the loopback server.
- `server.mjs` uses Node's built-in HTTP and process modules. It serves a fixed file list and accepts same-origin requests on 127.0.0.1. A random in-memory token points to one Rust process per unlocked tab, up to four sessions. Credentials travel locally in a request body and a private process pipe. No profile secrets are passed on the command line.
- `../baseline/src/laptop.rs` reads bounded binary fields and calls the same profile, file and PNG routines as the other clients. Profiles live under %LOCALAPPDATA%/Cifrado on Windows or $HOME/Cifrado on systems without LOCALAPPDATA. Private keys are passphrase-encrypted on disk. Contact names are visible locally.
- `server.test.mjs` exercises two disposable profiles, verified cards, a Unicode message, byte-for-byte photo recovery and failure cases. No additional packages are required.

Use nonempty files up to 8 MiB. Covers must be static RGB or RGBA PNGs, up to 4096 pixels per side. The text limit is 65,536 UTF-16 code units and the encrypted packet must fit. The receiver accepts attachments up to 32 MiB.

Use sample data on a trusted computer. Browser extensions, local software, saved passwords, screenshots and downloaded plaintext are outside this prototype's protection. Locking cannot undo a copy. No forward secrecy, revocation or replay protection. Never expose this server through a network proxy or port forward.

## Tests

From the root after installing dependencies, run

```powershell
cargo build --locked --manifest-path baseline/Cargo.toml --bin cifrado
cargo test --locked --manifest-path baseline/Cargo.toml
npm.cmd test
```
