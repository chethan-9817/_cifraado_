pub mod attachment;
pub mod frame;
#[cfg(not(target_os = "android"))]
pub mod laptop;
pub mod message;
#[cfg(any(test, target_os = "android"))]
mod mobile;
pub mod profile;
use image::{ImageFormat, ImageReader, Limits, RgbaImage};
use std::{
    fs::File,
    io::{BufReader, BufWriter, Seek, Write},
    path::Path,
};
pub type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
pub fn load_png(path: &Path) -> Result<RgbaImage> {
    decode_png(BufReader::new(File::open(path)?))
}
fn decode_png(input: impl std::io::BufRead + Seek) -> Result<RgbaImage> {
    let mut reader = ImageReader::new(input);
    reader.set_format(ImageFormat::Png);
    let mut limits = Limits::default();
    limits.max_image_width = Some(4096);
    limits.max_image_height = Some(4096);
    reader.limits(limits);
    let image = reader.decode()?;
    if !matches!(
        image.color(),
        image::ColorType::Rgb8 | image::ColorType::Rgba8
    ) {
        return Err("Use an 8-bit RGB or RGBA PNG.".into());
    }
    Ok(image.into_rgba8())
}

pub fn save_png(output: &Path, image: &RgbaImage) -> Result<()> {
    let mut writer = BufWriter::new(File::create_new(output)?);
    image.write_to(&mut writer, ImageFormat::Png)?;
    writer.flush()?;
    Ok(())
}
