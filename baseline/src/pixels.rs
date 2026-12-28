use image::RgbaImage;

// Each byte needs eight pixels. Read the most significant bit first.
pub fn store_byte(image: &mut RgbaImage, value: u8) -> Result<(), &'static str> {
    if image.pixels().len() < 8 {
        return Err("A sample byte needs at least eight pixels.");
    }

    for (index, pixel) in image.pixels_mut().take(8).enumerate() {
        let bit = (value >> (7 - index)) & 1;
        pixel[0] = (pixel[0] & 0b1111_1110) | bit;
    }
    Ok(())
}

pub fn read_byte(image: &RgbaImage) -> Result<u8, &'static str> {
    if image.pixels().len() < 8 {
        return Err("A sample byte needs at least eight pixels.");
    }

    let mut value = 0;
    for pixel in image.pixels().take(8) {
        let bit = pixel[0] & 1;
        value = (value << 1) | bit;
    }
    Ok(value)
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgba;

    #[test]
    fn all_byte_values_survive_across_rows() {
        let mut image = RgbaImage::new(4, 2);
        for value in 0..=255 {
            store_byte(&mut image, value).unwrap();
            assert_eq!(read_byte(&image), Ok(value));
        }
    }

    #[test]
    fn only_the_first_eight_red_channels_can_change() {
        let mut image = RgbaImage::from_pixel(9, 1, Rgba([124, 80, 210, 99]));
        store_byte(&mut image, 0x8f).unwrap();
        let expected = [125, 124, 124, 124, 125, 125, 125, 125, 124];
        for (pixel, red) in image.pixels().zip(expected) {
            assert_eq!(*pixel, Rgba([red, 80, 210, 99]));
        }
    }

    #[test]
    fn too_small_fails_before_writing() {
        let mut image = RgbaImage::new(7, 1);
        let before = image.clone();
        assert!(store_byte(&mut image, 255).is_err());
        assert_eq!(image, before);
        assert!(read_byte(&image).is_err());
    }
}
