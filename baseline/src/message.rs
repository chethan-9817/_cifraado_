use crate::{
    Result, frame,
    profile::{Card, Profile},
};
use ed25519_dalek::{Signature, Signer};
use image::RgbaImage;
use sha2::{Digest, Sha256};
use zeroize::Zeroizing;

const PRIVATE: &[u8; 4] = b"CFE1";

// Bind the signature to both parties and the picture. The red low bits
// carry the encrypted packet, so exclude them from the picture digest.
fn context(image: &RgbaImage, sender: &Card, recipient: &Card) -> Vec<u8> {
    let mut hash = Sha256::new();
    hash.update(image.width().to_be_bytes());
    hash.update(image.height().to_be_bytes());
    let mut row = Vec::new();
    for pixels in image.rows() {
        row.clear();
        for pixel in pixels {
            let [r, g, b, a] = pixel.0;
            row.extend_from_slice(&[r & 254, g, b, a]);
        }
        hash.update(&row);
    }
    let mut bytes = b"Cifrado signed text v1".to_vec();
    bytes.extend(sender.fingerprint().as_bytes());
    bytes.extend(recipient.fingerprint().as_bytes());
    bytes.extend(hash.finalize());
    bytes
}

pub fn protect(image: &mut RgbaImage, me: &Profile, to: &Card, message: &str) -> Result<()> {
    if message.trim().is_empty() || message.len() > image.pixels().len() / 8 {
        return Err("Empty message or insufficient PNG capacity".into());
    }
    let mut signed = Zeroizing::new(context(image, &me.card(), to));
    signed.extend(message.as_bytes());
    let signature = me.signing.sign(&signed);
    let mut packet = Zeroizing::new(Vec::with_capacity(64 + message.len()));
    packet.extend(signature.to_bytes());
    packet.extend(message.as_bytes());
    let encrypted = age::encrypt(&to.recipient, &packet)?;
    frame::put(image, PRIVATE, &encrypted)
}

pub fn open(image: &RgbaImage, me: &Profile, from: &Card) -> Result<Zeroizing<String>> {
    let encrypted = frame::get(image, PRIVATE)?;
    let packet = Zeroizing::new(age::decrypt(&me.secret, &encrypted)?);
    let (signature, text) = packet.split_at_checked(64).ok_or("Incomplete message")?;
    let mut signed = Zeroizing::new(context(image, from, &me.card()));
    signed.extend(text);
    from.verification
        .verify_strict(&signed, &Signature::from_slice(signature)?)?;
    Ok(Zeroizing::new(std::str::from_utf8(text)?.to_owned()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn signed_png_round_trip_and_failure_cases() -> Result<()> {
        let cm = Profile::generate();
        let pa = Profile::generate();
        let stranger = Profile::generate();
        let mut image = RgbaImage::new(128, 128);
        let text = "Hello Pa 🌅\nMeet at 7";
        protect(&mut image, &cm, &pa.card(), text)?;
        let path = std::env::temp_dir().join(format!("cifrado-{}.png", rand::random::<u64>()));
        crate::save_png(&path, &image)?;
        let mut saved = crate::load_png(&path)?;
        std::fs::remove_file(path)?;
        assert_eq!(open(&saved, &pa, &cm.card())?.as_str(), text);
        assert!(open(&saved, &stranger, &cm.card()).is_err());
        assert!(open(&saved, &pa, &stranger.card()).is_err());
        assert!(frame::get(&saved, frame::PUBLIC).is_err());
        saved.get_pixel_mut(0, 0)[1] ^= 1;
        assert!(open(&saved, &pa, &cm.card()).is_err());
        let mut data = frame::get(&image, PRIVATE)?;
        *data.last_mut().unwrap() ^= 1;
        frame::put(&mut image, PRIVATE, &data)?;
        assert!(open(&image, &pa, &cm.card()).is_err());
        Ok(())
    }

    #[test]
    fn reject_forgery_empty_message_and_insufficient_capacity() -> Result<()> {
        let pa = Profile::generate();
        let cm = Profile::generate();
        let attacker = Profile::generate();
        let mut image = RgbaImage::new(128, 128);
        protect(&mut image, &attacker, &pa.card(), "Fake")?;
        assert!(open(&image, &pa, &cm.card()).is_err());
        assert!(protect(&mut image, &cm, &pa.card(), "").is_err());
        assert!(protect(&mut RgbaImage::new(8, 16), &cm, &pa.card(), "A").is_err());
        Ok(())
    }
}
