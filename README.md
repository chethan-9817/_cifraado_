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

Only the architecture and roadmap are documented so far. Phase 1 builds the image-processing foundation for the messaging workflow. Test outcomes and research measurements will be recorded after they are run.
