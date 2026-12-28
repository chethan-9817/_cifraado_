use crate::{
    Result, attachment, decode_png, message,
    profile::{Card, Profile},
};
use std::io::Cursor;
// The caller wraps the returned identity in Android Keystore storage immediately.
fn process(op: i32, secret: &[u8], card: &[u8], data: &[u8], text: &[u8]) -> Result<Vec<u8>> {
    if op == 0 {
        return Ok(Profile::generate().serialize().to_vec());
    }
    if op == 2 {
        return Ok(Card::parse(card)?.fingerprint().into_bytes());
    }
    let me = Profile::restore(secret)?;
    if op == 1 {
        return Ok(me.card().bytes());
    }
    let peer = Card::parse(card)?;
    match op {
        3 => attachment::seal(&me, &peer, data),
        4 => Ok(attachment::unseal(&me, &peer, data)?.to_vec()),
        5 => {
            let mut image = decode_png(Cursor::new(data))?;
            message::protect(&mut image, &me, &peer, std::str::from_utf8(text)?)?;
            let mut output = Cursor::new(Vec::new());
            image.write_to(&mut output, image::ImageFormat::Png)?;
            Ok(output.into_inner())
        }
        6 => Ok(message::open(&decode_png(Cursor::new(data))?, &me, &peer)?
            .as_bytes()
            .to_vec()),
        _ => Err("Invalid operation".into()),
    }
}

#[cfg(target_os = "android")]
mod bridge {
    use super::process;
    use jni::{
        JNIEnv,
        objects::{JByteArray, JObject},
        sys::jbyteArray,
    };
    use zeroize::Zeroizing;

    #[unsafe(no_mangle)]
    pub extern "system" fn Java_app_cifrado_Core_run(
        env: JNIEnv,
        _obj: JObject,
        op: i32,
        secret: JByteArray,
        card: JByteArray,
        data: JByteArray,
        text: JByteArray,
    ) -> jbyteArray {
        // Never allow a panic across JNI. A null result leaves the UI locked.
        std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            let key = Zeroizing::new(env.convert_byte_array(secret).ok()?);
            let peer = env.convert_byte_array(card).ok()?;
            let input = Zeroizing::new(env.convert_byte_array(data).ok()?);
            let msg = Zeroizing::new(env.convert_byte_array(text).ok()?);
            let result = Zeroizing::new(process(op, &key, &peer, &input, &msg).ok()?);
            Some(env.byte_array_from_slice(&result).ok()?.into_raw())
        }))
        .ok()
        .flatten()
        .unwrap_or(std::ptr::null_mut())
    }
}

#[test]
fn phone_and_desktop_interoperate() -> Result<()> {
    let phone = process(0, &[], &[], &[], &[])?;
    let card = process(1, &phone, &[], &[], &[])?;
    let desktop = Profile::generate();
    let peer = desktop.card().bytes();
    let cover = std::fs::read("../carrier.png")?;
    let png = process(5, &phone, &peer, &cover, b"Hello Pa")?;
    let image = decode_png(Cursor::new(png))?;
    assert_eq!(
        message::open(&image, &desktop, &Card::parse(&card)?)?.as_str(),
        "Hello Pa"
    );
    let sealed = attachment::seal(&desktop, &Card::parse(&card)?, b"private")?;
    assert_eq!(process(4, &phone, &peer, &sealed, &[])?, b"private");
    assert!(process(4, &phone, &card, &sealed, &[]).is_err());
    assert!(process(6, &phone, &peer, &cover, &[]).is_err());
    Ok(())
}
