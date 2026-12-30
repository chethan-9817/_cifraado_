use crate::Result;
use age::{
    secrecy::{ExposeSecret, SecretString},
    x25519,
};
use ed25519_dalek::{Signature, Signer, SigningKey, VerifyingKey};
use rand::{RngCore, rngs::OsRng};
use sha2::{Digest, Sha256};
use std::{
    env,
    fs::File,
    io::{Read, Write},
    path::{Path, PathBuf},
};
use zeroize::Zeroizing;

pub struct Profile {
    pub secret: x25519::Identity,
    pub signing: SigningKey,
}

pub struct Card {
    pub recipient: x25519::Recipient,
    pub verification: VerifyingKey,
}

impl Profile {
    pub fn generate() -> Self {
        let mut seed = Zeroizing::new([0; 32]);
        OsRng.fill_bytes(&mut *seed);
        Self {
            secret: x25519::Identity::generate(),
            signing: SigningKey::from_bytes(&seed),
        }
    }

    pub fn card(&self) -> Card {
        Card {
            recipient: self.secret.to_public(),
            verification: self.signing.verifying_key(),
        }
    }

    pub(crate) fn serialize(&self) -> Zeroizing<Vec<u8>> {
        let mut data = Zeroizing::new(Vec::with_capacity(128));
        data.extend_from_slice(self.signing.as_bytes());
        data.extend_from_slice(self.secret.to_string().expose_secret().as_bytes());
        data
    }
    fn lock(&self, password: SecretString) -> Result<Vec<u8>> {
        Ok(age::encrypt(
            &age::scrypt::Recipient::new(password),
            &self.serialize(),
        )?)
    }

    fn unlock(data: &[u8], password: SecretString) -> Result<Self> {
        let identity = age::scrypt::Identity::new(password);
        let plain = Zeroizing::new(age::decrypt(&identity, data)?);
        Self::restore(&plain)
    }
    pub(crate) fn restore(plain: &[u8]) -> Result<Self> {
        let (seed, key) = plain.split_at_checked(32).ok_or("Invalid profile")?;
        Ok(Self {
            signing: SigningKey::from_bytes(seed.try_into()?),
            secret: std::str::from_utf8(key)?.parse()?,
        })
    }
}

impl Card {
    pub(crate) fn bytes(&self) -> Vec<u8> {
        let mut bytes = self.verification.to_bytes().to_vec();
        bytes.extend_from_slice(self.recipient.to_string().as_bytes());
        bytes
    }

    pub(crate) fn parse(data: &[u8]) -> Result<Self> {
        let (signing, encryption) = data.split_at_checked(32).ok_or("Incomplete card")?;
        let card = Self {
            verification: VerifyingKey::from_bytes(signing.try_into()?)?,
            recipient: std::str::from_utf8(encryption)?.parse()?,
        };
        if card.verification.is_weak() || card.bytes() != data {
            return Err("Invalid card".into());
        }
        Ok(card)
    }

    pub fn fingerprint(&self) -> String {
        format!("{:x}", Sha256::digest(self.bytes()))
    }
}

fn label(name: &str) -> Result<&str> {
    if name.is_empty() || name.len() > 32 || !name.bytes().all(|b| b.is_ascii_alphanumeric()) {
        return Err("Use 1 to 32 ASCII letters or digits for names".into());
    }
    Ok(name)
}

pub fn directory(name: &str) -> Result<PathBuf> {
    let root = env::var_os("LOCALAPPDATA")
        .or_else(|| env::var_os("HOME"))
        .ok_or("Missing home")?;
    Ok(PathBuf::from(root)
        .join("Cifrado")
        .join(format!("profile-{}", label(name)?)))
}

fn read_small(path: &Path) -> Result<Vec<u8>> {
    let mut data = Vec::new();
    File::open(path)?.take(4097).read_to_end(&mut data)?;
    if data.len() > 4096 {
        return Err("Oversized profile or contact".into());
    }
    Ok(data)
}

pub fn create(dir: &Path, export: &Path) -> Result<()> {
    let first = Zeroizing::new(rpassword::prompt_password(
        "New profile passphrase (15+ characters): ",
    )?);
    let second = Zeroizing::new(rpassword::prompt_password("Repeat passphrase: ")?);
    if first.trim().chars().count() < 15 || first != second {
        return Err("Passphrase too short or entries differ".into());
    }
    let profile = initialize(dir, first.as_str())?;
    export_card(&profile, export)
}

pub(crate) fn initialize(dir: &Path, password: &str) -> Result<Profile> {
    if password.trim().chars().count() < 15 {
        return Err("Use at least 15 characters".into());
    }
    let profile = Profile::generate();
    let locked = profile.lock(password.into())?;
    std::fs::create_dir_all(dir)?;
    File::create_new(dir.join("private.age"))?.write_all(&locked)?;
    Ok(profile)
}

pub fn export_card(profile: &Profile, path: &Path) -> Result<()> {
    let card = profile.card();
    File::create_new(path)?.write_all(&card.bytes())?;
    println!("Your fingerprint {}", card.fingerprint());
    Ok(())
}

pub fn load(dir: &Path) -> Result<Profile> {
    let password = rpassword::prompt_password("Profile passphrase: ")?;
    unlock_profile(dir, password.into())
}

pub(crate) fn unlock_profile(dir: &Path, password: SecretString) -> Result<Profile> {
    let data = read_small(&dir.join("private.age"))?;
    Profile::unlock(&data, password)
}

// A local signature binds the chosen name to the exact card verified in person.
fn record(name: &str, card: &Card) -> Result<Vec<u8>> {
    let mut bytes = format!("Cifrado contact v1/{}/", label(name)?).into_bytes();
    bytes.extend(card.bytes());
    Ok(bytes)
}

pub fn trust(dir: &Path, me: &Profile, name: &str, path: &Path, expected: &str) -> Result<()> {
    trust_card(dir, me, name, &read_small(path)?, expected)
}

pub(crate) fn trust_card(
    dir: &Path,
    me: &Profile,
    name: &str,
    data: &[u8],
    expected: &str,
) -> Result<()> {
    let card = Card::parse(data)?;
    if !card.fingerprint().eq_ignore_ascii_case(expected) {
        return Err("Fingerprint mismatch. Contact was not added.".into());
    }
    let mut bytes = me.signing.sign(&record(name, &card)?).to_bytes().to_vec();
    bytes.extend(card.bytes());
    File::create_new(dir.join(format!("contact-{name}")))?.write_all(&bytes)?;
    Ok(())
}

pub fn contact(dir: &Path, me: &Profile, name: &str) -> Result<Card> {
    let bytes = read_small(&dir.join(format!("contact-{}", label(name)?)))?;
    let (sig, data) = bytes.split_at_checked(64).ok_or("Incomplete contact")?;
    let card = Card::parse(data)?;
    me.signing
        .verifying_key()
        .verify_strict(&record(name, &card)?, &Signature::from_slice(sig)?)?;
    Ok(card)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn protected_profile_round_trip() -> Result<()> {
        let me = Profile::generate();
        let data = me.lock("sample long test password".into())?;
        let restored = Profile::unlock(&data, "sample long test password".into())?;
        assert_eq!(restored.card().fingerprint(), me.card().fingerprint());
        assert!(Profile::unlock(&data, "wrong password".into()).is_err());
        Ok(())
    }

    #[test]
    fn verified_import_and_substitution_checks() -> Result<()> {
        let dir = env::temp_dir().join(format!("contact-{}", rand::random::<u64>()));
        fs::create_dir(&dir)?;
        let me = Profile::generate();
        let pa = Profile::generate();
        let file = dir.join("pa.pub");
        export_card(&pa, &file)?;
        let fp = pa.card().fingerprint();
        assert!(trust(&dir, &me, "Pa", &file, "wrong").is_err());
        assert!(contact(&dir, &me, "Pa").is_err());
        trust(&dir, &me, "Pa", &file, &fp)?;
        assert_eq!(contact(&dir, &me, "Pa")?.fingerprint(), fp);
        assert!(trust(&dir, &me, "Pa", &file, &fp).is_err());
        assert!(contact(&dir, &pa, "Pa").is_err());
        assert!(directory("../escape").is_err());
        fs::rename(dir.join("contact-Pa"), dir.join("contact-CM"))?;
        assert!(contact(&dir, &me, "CM").is_err());
        fs::remove_file(dir.join("contact-CM"))?;
        fs::remove_file(file)?;
        fs::remove_dir(dir)?;
        Ok(())
    }
}
