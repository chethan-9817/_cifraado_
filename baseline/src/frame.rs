use crate::Result;
use image::RgbaImage;

pub const PUBLIC: &[u8; 4] = b"CFT1";
const HEADER: usize = 8;

// Four bytes identify the format. Four more give the payload length in bytes.
pub fn put(image: &mut RgbaImage, kind: &[u8; 4], data: &[u8]) -> Result<()> {
    let capacity = (image.pixels().len() / 8).saturating_sub(HEADER);
    if data.is_empty() || data.len() > capacity {
        return Err(format!("Expected 1 to {capacity} payload bytes, got {}", data.len()).into());
    }
    let length = (data.len() as u32).to_be_bytes();
    let mut pixels = image.pixels_mut();
    for byte in kind.iter().chain(&length).chain(data) {
        for shift in (0..8).rev() {
            let pixel = pixels.next().ok_or("Image too small")?;
            pixel[0] = (pixel[0] & 254) | ((byte >> shift) & 1);
        }
    }
    Ok(())
}

pub fn get(image: &RgbaImage, kind: &[u8; 4]) -> Result<Vec<u8>> {
    let mut pixels = image.pixels();
    let mut next_byte = || -> Result<u8> {
        let mut byte = 0;
        for _ in 0..8 {
            let pixel = pixels.next().ok_or("Incomplete image")?;
            byte = (byte << 1) | (pixel[0] & 1);
        }
        Ok(byte)
    };
    let mut header = [0; HEADER];
    for byte in &mut header {
        *byte = next_byte()?;
    }
    if &header[..4] != kind {
        return Err("Unexpected or missing Cifrado format".into());
    }
    let length = u32::from_be_bytes(header[4..].try_into()?) as usize;
    if length == 0 || length > (image.pixels().len() / 8).saturating_sub(HEADER) {
        return Err("Invalid payload size".into());
    }
    (0..length).map(|_| next_byte()).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unicode_fits_exactly() -> Result<()> {
        let text = "Hello Pa! 🌅\nನಮಸ್ಕಾರ";
        let mut image = RgbaImage::new(8, (HEADER + text.len()) as u32);
        put(&mut image, PUBLIC, text.as_bytes())?;
        assert_eq!(get(&image, PUBLIC)?, text.as_bytes());
        assert!(get(&image, b"XXXX").is_err());
        Ok(())
    }

    #[test]
    fn reject_empty_oversize_and_corrupt_length() -> Result<()> {
        let mut image = RgbaImage::new(72, 1);
        assert!(put(&mut image, PUBLIC, b"").is_err());
        assert!(put(&mut image, PUBLIC, b"AB").is_err());
        put(&mut image, PUBLIC, b"A")?;
        image.get_pixel_mut(32, 0)[0] ^= 1;
        assert!(get(&image, PUBLIC).is_err());
        Ok(())
    }
}
