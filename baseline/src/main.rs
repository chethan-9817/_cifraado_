mod attachment;
mod frame;
mod message;
mod pixels;
mod profile;

use image::{ImageFormat, ImageReader, Limits, RgbaImage};
use std::{env, error::Error, fs::File, io::BufWriter, io::Write, path::Path, process::ExitCode};

const SAMPLE: u8 = 0x8f;
type Result<T> = std::result::Result<T, Box<dyn Error>>;

fn load_png(path: &Path) -> Result<RgbaImage> {
    let mut reader = ImageReader::open(path)?;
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

fn demo(input: &Path, output: &Path) -> Result<()> {
    let mut image = load_png(input)?;
    let before: Vec<u8> = image.pixels().take(8).map(|pixel| pixel[0]).collect();
    pixels::store_byte(&mut image, SAMPLE)?;

    save_png(output, &image)?;
    // Check the sample again after decoding.
    let saved = load_png(output)?;
    let recovered = pixels::read_byte(&saved)?;
    if saved != image || recovered != SAMPLE {
        return Err("PNG round trip failed.".into());
    }
    println!(
        "{} x {} pixels | public demo | no encryption",
        saved.width(),
        saved.height()
    );
    println!("Red before: {before:?}");
    let after: Vec<u8> = saved.pixels().take(8).map(|pixel| pixel[0]).collect();
    println!("Red after:  {after:?}");
    println!(
        "Recovered 0x{recovered:02X} ({recovered:08b}) from {}",
        output.display()
    );
    Ok(())
}

fn save_png(output: &Path, image: &RgbaImage) -> Result<()> {
    let mut writer = BufWriter::new(File::create_new(output)?);
    image.write_to(&mut writer, ImageFormat::Png)?;
    writer.flush()?;
    Ok(())
}

fn run() -> Result<()> {
    let args: Vec<_> = env::args_os().skip(1).collect();
    match args.as_slice() {
        [cmd, user, name, input, output] if cmd == "seal" || cmd == "unseal" => {
            let dir = profile::directory(user.to_str().ok_or("Invalid name")?)?;
            let me = profile::load(&dir)?;
            let name=name.to_str().ok_or("Invalid contact")?;
            let other=profile::contact(&dir,&me,name)?;
            transfer(&me,&other,Path::new(input),Path::new(output),cmd=="seal")?;
            if cmd=="seal" {println!("Protected attachment for {name}")} else {println!("Verified file from {name}. Saved as plaintext.")};
            Ok(())
        }

        [cmd, user, name, input, output] if cmd == "protect" => {
            let dir = profile::directory(user.to_str().ok_or("Invalid name")?)?;
            let me = profile::load(&dir)?;
            let to = profile::contact(&dir, &me, name.to_str().ok_or("Invalid name")?)?;
            let mut image = load_png(Path::new(input))?;
            let text = zeroize::Zeroizing::new(rpassword::prompt_password("Private message (hidden): ")?);
            message::protect(&mut image, &me, &to, &text)?;
            save_png(Path::new(output), &image)?;
            println!("Encrypted text saved. The cover photo is public. Share as a file.");
            Ok(())
        }
        [cmd, user, name, input] if cmd == "open" => {
            let dir = profile::directory(user.to_str().ok_or("Invalid name")?)?;
            let me = profile::load(&dir)?;
            let name = name.to_str().ok_or("Invalid name")?;
            let from = profile::contact(&dir, &me, name)?;
            let image = load_png(Path::new(input))?;
            let text = message::open(&image, &me, &from)
                .map_err(|_| "Cannot decrypt or verify this message")?;
            println!("From {name} (verified) {:?}", text.as_str());
            Ok(())
        }

        [cmd, user, file] if cmd == "init" || cmd == "export" => {
            let dir = profile::directory(user.to_str().ok_or("Invalid name")?)?;
            if cmd == "init" {
                profile::create(&dir, Path::new(file))
            } else {
                profile::export_card(&profile::load(&dir)?, Path::new(file))
            }
        }
        [cmd, user, name, file, fingerprint] if cmd == "trust" => {
            let dir = profile::directory(user.to_str().ok_or("Invalid name")?)?;
            let me = profile::load(&dir)?;
            let name = name.to_str().ok_or("Invalid name")?;
            profile::trust(&dir, &me, name, Path::new(file), fingerprint.to_str().ok_or("Invalid fingerprint")?)?;
            println!("Stored contact {name}");
            Ok(())
        }
        [cmd, user, name] if cmd == "check" => {
            let dir = profile::directory(user.to_str().ok_or("Invalid name")?)?;
            let me = profile::load(&dir)?;
            let name = name.to_str().ok_or("Invalid name")?;
            println!("{name} {}", profile::contact(&dir, &me, name)?.fingerprint());
            Ok(())
        }

        [command, input, output] if command == "demo" => demo(Path::new(input), Path::new(output)),
        [command, input] if command == "read" => {
            let image = load_png(Path::new(input))?;
            let byte = pixels::read_byte(&image)?;
            println!("Raw byte: 0x{byte:02X} ({byte:08b})");
            Ok(())
        }
        [cmd, input, output, text] if cmd == "public-demo" => {
            let mut image = load_png(Path::new(input))?;
            frame::put(&mut image, frame::PUBLIC, text.to_str().ok_or("Invalid text")?.as_bytes())?;
            save_png(Path::new(output), &image)?;
            println!("Public sample saved. Anyone can read it.");
            Ok(())
        }
        [cmd, input] if cmd == "public-read" => {
            let bytes = frame::get(&load_png(Path::new(input))?, frame::PUBLIC)?;
            println!("Unverified public text {:?}", std::str::from_utf8(&bytes)?);
            Ok(())
        }
        _ => Err("Usage: cifrado seal|unseal USER CONTACT INPUT OUTPUT | protect USER TO INPUT.png NEW.png | open USER FROM INPUT.png | init|export USER CARD | trust USER NAME CARD FINGERPRINT | check USER NAME | public-demo INPUT.png NEW.png TEXT | cifrado public-read INPUT.png | cifrado demo INPUT.png NEW.png | cifrado read INPUT.png".into()),
    }
}

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("Cifrado: {error}");
            ExitCode::FAILURE
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn png_round_trip_and_overwrite_protection() -> Result<()> {
        let dir = env::temp_dir().join(format!("cifrado-test-{}", std::process::id()));
        fs::create_dir(&dir)?;
        let input = dir.join("input.png");
        let output = dir.join("output.png");
        RgbaImage::new(4, 2).save(&input)?;
        let original = fs::read(&input)?;

        demo(&input, &output)?;
        assert_eq!(pixels::read_byte(&load_png(&output)?), Ok(SAMPLE));
        assert!(demo(&input, &input).is_err());
        assert_eq!(fs::read(&input)?, original);
        assert!(load_png(&output.with_extension("missing")).is_err());

        fs::remove_file(input)?;
        fs::remove_file(output)?;
        fs::remove_dir(dir)?;
        Ok(())
    }
}
fn transfer(
    me: &profile::Profile,
    other: &profile::Card,
    input: &Path,
    output: &Path,
    seal: bool,
) -> Result<()> {
    use std::io::Read;
    let mut data = zeroize::Zeroizing::new(Vec::new());
    File::open(input)?
        .take(attachment::MAX_PACKET as u64 + 1)
        .read_to_end(&mut data)?;
    let bytes = if seal {
        zeroize::Zeroizing::new(attachment::seal(me, other, &data)?)
    } else {
        attachment::unseal(me, other, &data)?
    };
    // No output until verification succeeds. Never trust a sender-supplied path.
    let mut file = File::create_new(output)?;
    file.write_all(&bytes)?;
    file.sync_all()?;
    Ok(())
}

#[test]
fn private_photo_and_document_roundtrip() -> Result<()> {
    let cm = profile::Profile::generate();
    let pa = profile::Profile::generate();
    let dir = env::temp_dir().join(format!("transfer-{}", rand::random::<u64>()));
    std::fs::create_dir(&dir)?;
    for path in ["../carrier.png", "README.md"] {
        let input = Path::new(path);
        let sealed = dir.join("letter.cifrado");
        let out = dir.join("plain");
        transfer(&cm, &pa.card(), input, &sealed, true)?;
        assert!(transfer(&cm, &pa.card(), &sealed, &out, false).is_err());
        assert!(!out.exists());
        transfer(&pa, &cm.card(), &sealed, &out, false)?;
        assert_eq!(std::fs::read(&out)?, std::fs::read(input)?);
        assert!(transfer(&pa, &cm.card(), &sealed, &out, false).is_err());
        std::fs::remove_file(out)?;
        std::fs::remove_file(sealed)?;
    }
    std::fs::remove_dir(dir)?;
    Ok(())
}
