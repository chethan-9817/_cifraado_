# Cifrado

Cifrado is a research project for sending text messages inside images. The goal is for a sender to type a message, choose an image, and export a PNG. The recipient imports that PNG into Cifrado to recover and read the message.

The first version is planned as a local Python prototype. The sender shares the PNG as a file through a channel they already use. A network service can be considered after the local workflow works.

## Planned architecture

```mermaid
flowchart LR
    Message[Sender types a message] --> Encrypt[Encrypt message]
    Encrypt --> Embed[Embed encrypted data in RGB pixels]
    Image[Sender chooses an image] --> Embed
    Embed --> Export[Export PNG]
    Export --> Share[Share PNG as a file]
    Share --> Import[Recipient imports PNG]
    Import --> Extract[Extract encrypted data]
    Extract --> Verify[Verify and decrypt with recipient key]
    Verify --> Read[Recipient reads message]
```

| Component | Role |
| --- | --- |
| Image processing | Use Pillow to load and save images and NumPy to inspect and modify their RGB pixels. |
| Message embedding | Encode the encrypted message bytes into the image pixels and recover them when the recipient imports the file. Hiding data inside an image is called *steganography*. |
| Message protection | Use a vetted library for authenticated encryption so the recipient can verify the encrypted message before reading it. Key setup and exchange will be designed before this phase is implemented. |
| Sender and recipient workflow | Give the sender a way to export a PNG and the recipient a way to import it and read the recovered message. Start with a command-line workflow. |

The PNG needs to reach the recipient with its pixel values intact. Resizing or lossy recompression can change those values and prevent recovery. The app should report a clear error if the message exceeds an image’s capacity, the image has no recognizable message, or message verification fails.

## Development roadmap

1. **Phase 1 · Image basics.** Create a small rectangular RGB image, read and change pixels, inspect its `(height, width, 3)` NumPy shape, invert colors, and save and reload a PNG. Test channel order, known inversion values, and the PNG round trip with Python’s built-in `unittest`.
2. **Phase 2 · Embed and extract.** Use sample bytes to test local embedding and recovery. Check payload capacity and handling of missing or damaged data.
3. **Phase 3 · Protect messages.** Add authenticated encryption and key handling. Test successful decryption, incorrect keys, and modified data.
4. **Phase 4 · Send and receive.** Connect the components into a local export and import workflow. Test a message from text input through a saved PNG to recovered text.

## Interactive introduction

The [interactive ui](./interactive%20ui/) folder contains the frontend, assets, tests and build configuration. After building, open `interactive ui/dist/index.html` in Chrome or Edge. The standalone file contains the campus screenshot, fonts and 3D scene. Drag the camera to rotate it, double-click to reset, or focus it and use the arrow keys and Home. Scroll slowly through the message section to separate the camera, lens rings and sensor. Continue to the pixel grid, then reverse the scroll to reassemble the camera.

### Follow a byte through the simulation

1. Type sample text in the sender step. The first eight UTF-8 bytes appear in hexadecimal.
2. Scroll to close the 3D lock. Select a byte from the illustrative ciphertext. For example, `8F` is `10001111` in binary.
3. Watch the campus image split. Select a bit to inspect an example red channel. Storing a 1 in the last bit of 124 changes it to 125.
4. Continue scrolling to reassemble the PNG and drag the slider to highlight the illustrated pixel changes.
5. The recipient reads the eight sample values in order. The bit tiles leave the image and form the selected byte again.
6. Compare **Wrong key** with **Matching key** to see how the demo handles verification failure and recovery.

The UTF-8 conversion and eight example channel changes run locally. The ciphertext is a fixed illustration independent of the text. Key checks are simulated and the recovered text comes from the editor. **Start Cifrado** opens a browser-only workspace with a local image preview. Real encryption, PNG embedding, extraction and file export are planned for the Python project.

### Run from source

With Node.js and npm installed, run these commands in PowerShell from the repository root.

```powershell
Set-Location -LiteralPath 'interactive ui'
npm.cmd ci
node --test story.test.js
npm.cmd run dev
```

Open the local URL printed by Vite. Run `npm.cmd run build` from `interactive ui` to regenerate the standalone page.

- `index.html` defines the story sections and workspace. `style.css` provides responsive layouts with locally packaged Inter and Space Grotesk fonts.
- `main.js` maps scrolling to story progress and handles the local demo. `scene.js` manages the Three.js lighting, model rotation and pixel blocks. `camera.js` builds the rangefinder body, glass, controls and lens assembly and animates each moving part.
- `sequence.js` animates the lock, moving bytes and bit tiles. `story.js` supplies the sample data and channel calculations. `story.test.js` uses the built-in Node.js test runner to check UTF-8 conversion, byte recovery and simulated key choices.
- `carrier.png` is the supplied St Joseph Engineering College screenshot. Its dimensions determine the pixel grid and frame proportions. `frame.py` builds and bevels the rim in Blender 5 and exports its geometry to `rim.json`. Rebuild it only when editing the model with `blender --background --factory-startup --python-exit-code 1 --python frame.py`.
- `package.json` defines the scripts and dependencies. `package-lock.json` records their versions. `vite.config.js` uses vite-plugin-singlefile to bundle the Vite build into one page.

### Manual checks

1. Rotate and reset the model. Scroll forward and backward through the camera breakup and check that the image reassembles.
2. Change the sample message, inspect the pixel lens and move the comparison slider. Check that the recovery section displays the edited sample.
3. Open Start Cifrado. Choose a local image and run both preview modes. Close the workspace with Escape.
4. Repeat on a narrow screen and check that the model clears the text and buttons. With WebGL disabled, check that the campus screenshot still appears.
