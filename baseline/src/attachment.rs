use crate::{
    Result,
    profile::{Card, Profile},
};
use ed25519_dalek::{Signature, Signer};
use zeroize::Zeroizing;

pub const LIMIT: usize = 8 * 1024 * 1024;
pub const MAX_PACKET: usize = LIMIT + 4096;
const MAGIC: &[u8] = b"CIFRADO-FILE-1\n";

// File signatures cannot be reused for a PNG message or a contact.
fn signed_bytes(from: &Card, to: &Card, data: &[u8]) -> Zeroizing<Vec<u8>> {
    let mut bytes = Zeroizing::new(Vec::with_capacity(data.len() + 160));
    bytes.extend_from_slice(MAGIC);
    bytes.extend_from_slice(from.fingerprint().as_bytes());
    bytes.extend_from_slice(to.fingerprint().as_bytes());
    bytes.extend_from_slice(data);
    bytes
}

pub fn seal(me: &Profile, to: &Card, data: &[u8]) -> Result<Vec<u8>> {
    if data.is_empty() || data.len() > LIMIT {
        return Err("Choose a nonempty file up to 8 MiB".into());
    }
    let sig = me.signing.sign(&signed_bytes(&me.card(), to, data));
    let mut packet = Zeroizing::new(Vec::with_capacity(data.len() + 64));
    packet.extend_from_slice(&sig.to_bytes());
    packet.extend_from_slice(data);
    let mut out = MAGIC.to_vec();
    out.extend(age::encrypt(&to.recipient, &packet)?);
    Ok(out)
}

pub fn unseal(me: &Profile, from: &Card, file: &[u8]) -> Result<Zeroizing<Vec<u8>>> {
    if file.len() > MAX_PACKET {
        return Err("Attachment too large".into());
    }
    let body = file.strip_prefix(MAGIC).ok_or("Unknown file format")?;
    let packet = Zeroizing::new(age::decrypt(&me.secret, body)?);
    let (sig, data) = packet.split_at_checked(64).ok_or("Missing signature")?;
    if data.is_empty() || data.len() > LIMIT {
        return Err("Bad attachment size".into());
    }
    from.verification.verify_strict(
        &signed_bytes(from, &me.card(), data),
        &Signature::from_slice(sig)?,
    )?;
    Ok(Zeroizing::new(data.to_vec()))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn attachment_is_randomized_and_recipient_bound() -> Result<()> {
        let a = Profile::generate();
        let b = Profile::generate();
        let x = Profile::generate();
        let data = b"\x00\xff\x80test";
        let mut sealed = seal(&a, &b.card(), data)?;
        assert_ne!(sealed, seal(&a, &b.card(), data)?);
        assert_eq!(unseal(&b, &a.card(), &sealed)?.as_slice(), data);
        assert!(unseal(&x, &a.card(), &sealed).is_err());
        assert!(unseal(&b, &x.card(), &sealed).is_err());
        *sealed.last_mut().unwrap() ^= 1;
        assert!(unseal(&b, &a.card(), &sealed).is_err());
        Ok(())
    }
    #[test]
    fn reject_invalid_inputs() {
        let a = Profile::generate();
        assert!(seal(&a, &a.card(), &[]).is_err());
        assert!(seal(&a, &a.card(), &vec![0; LIMIT + 1]).is_err());
        assert!(unseal(&a, &a.card(), MAGIC).is_err());
        assert!(unseal(&a, &a.card(), b"not a file").is_err());
    }
}
