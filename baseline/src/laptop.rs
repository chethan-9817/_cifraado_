// Each unlocked browser tab owns a single child process. It never accepts a file path.
use crate::{
    Result, attachment, decode_png, message,
    profile::{self, Card, Profile},
};
use std::{
    io::{self, Cursor, Read, Write},
    path::PathBuf,
};
use zeroize::Zeroizing;

struct Session {
    dir: PathBuf,
    me: Profile,
}

fn field(input: &mut impl Read, max: usize) -> Result<Zeroizing<Vec<u8>>> {
    let mut length = [0; 4];
    input.read_exact(&mut length)?;
    let size = u32::from_be_bytes(length) as usize;
    if size > max {
        return Err("Input too large".into());
    }
    let mut data = Zeroizing::new(vec![0; size]);
    input.read_exact(&mut data)?;
    Ok(data)
}

impl Session {
    fn login(op: u8, name: &str, password: &str) -> Result<Self> {
        let dir = profile::directory(name)?;
        let me = match op {
            1 => profile::initialize(&dir, password)?,
            2 => profile::unlock_profile(&dir, password.into())?,
            _ => return Err("Locked".into()),
        };
        Ok(Self { dir, me })
    }

    fn info(&self) -> Result<Vec<u8>> {
        let mut contacts = Vec::new();
        for entry in std::fs::read_dir(&self.dir)? {
            let file = entry?.file_name();
            if let Some(name) = file.to_str().and_then(|s| s.strip_prefix("contact-")) {
                if let Ok(card) = profile::contact(&self.dir, &self.me, name) {
                    contacts.push(format!("{} {}", name, card.fingerprint()));
                }
            }
        }
        contacts.sort();
        Ok(format!("{}\n{}", self.me.card().fingerprint(), contacts.join("\n")).into_bytes())
    }

    fn handle(&self, op: u8, name: &str, extra: &str, data: &[u8]) -> Result<Vec<u8>> {
        match op {
            3 => return Ok(self.me.card().bytes()),
            4 => return Ok(Card::parse(data)?.fingerprint().into_bytes()),
            5 => {
                profile::trust_card(&self.dir, &self.me, name, data, extra)?;
                return self.info();
            }
            _ => {}
        }
        let peer = profile::contact(&self.dir, &self.me, name)?;
        match op {
            6 => attachment::seal(&self.me, &peer, data),
            7 => Ok(attachment::unseal(&self.me, &peer, data)?.to_vec()),
            8 => {
                let mut cover = decode_png(Cursor::new(data))?;
                message::protect(&mut cover, &self.me, &peer, extra)?;
                let mut output = Cursor::new(Vec::new());
                cover.write_to(&mut output, image::ImageFormat::Png)?;
                Ok(output.into_inner())
            }
            9 => Ok(
                message::open(&decode_png(Cursor::new(data))?, &self.me, &peer)?
                    .as_bytes()
                    .to_vec(),
            ),
            _ => Err("Unknown command".into()),
        }
    }
}

// Binary fields are length-prefixed so files, Unicode and newlines survive unchanged.
// A failed request sends only a status byte and an empty result.
pub fn run() -> Result<()> {
    let mut input = io::stdin().lock();
    let mut output = io::stdout().lock();
    let mut session: Option<Session> = None;
    let mut op = [0];
    while input.read(&mut op)? != 0 {
        let name = field(&mut input, 32)?;
        let extra = field(&mut input, 256 * 1024)?;
        let data = field(&mut input, 32 * 1024 * 1024)?;
        let name = std::str::from_utf8(&name)?;
        let extra = std::str::from_utf8(&extra)?;
        let result = match &session {
            Some(active) => active.handle(op[0], name, extra, &data),
            None => Session::login(op[0], name, extra).and_then(|active| {
                let info = active.info()?;
                session = Some(active);
                Ok(info)
            }),
        };
        output.write_all(&[u8::from(result.is_err())])?;
        let bytes = Zeroizing::new(result.unwrap_or_default());
        output.write_all(&(bytes.len() as u32).to_be_bytes())?;
        output.write_all(&bytes)?;
        output.flush()?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn bounded_binary_fields() {
        assert!(field(&mut Cursor::new([0, 0, 0, 9]), 8).is_err());
        assert!(field(&mut Cursor::new([0, 0, 0, 2, 0]), 2).is_err());
        assert_eq!(
            &*field(&mut Cursor::new([0, 0, 0, 2, 0, 255]), 2).unwrap(),
            &[0, 255]
        );
    }
}
