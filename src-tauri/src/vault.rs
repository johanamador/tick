use std::{fs, path::Path};

#[cfg(windows)]
fn protect(bytes: &[u8], decrypt: bool) -> Result<Vec<u8>, String> {
    use std::{ptr, slice};
    use windows_sys::Win32::{
        Foundation::LocalFree,
        Security::Cryptography::{
            CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
        },
    };
    let input = CRYPT_INTEGER_BLOB {
        cbData: bytes.len() as u32,
        pbData: bytes.as_ptr() as *mut u8,
    };
    let entropy_bytes = b"tick desktop vault v1";
    let entropy = CRYPT_INTEGER_BLOB {
        cbData: entropy_bytes.len() as u32,
        pbData: entropy_bytes.as_ptr() as *mut u8,
    };
    let mut output = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: ptr::null_mut(),
    };
    unsafe {
        let success = if decrypt {
            CryptUnprotectData(
                &input,
                ptr::null_mut(),
                &entropy,
                ptr::null_mut(),
                ptr::null_mut(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output,
            )
        } else {
            CryptProtectData(
                &input,
                ptr::null(),
                &entropy,
                ptr::null_mut(),
                ptr::null_mut(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output,
            )
        };
        if success == 0 {
            return Err("Windows could not unlock the saved credentials.".into());
        }
        let value = slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec();
        LocalFree(output.pbData as *mut _);
        Ok(value)
    }
}

#[cfg(not(windows))]
fn protect(_bytes: &[u8], _decrypt: bool) -> Result<Vec<u8>, String> {
    Err("Secure credential storage is currently supported on Windows only.".into())
}

pub fn read(path: &Path) -> Result<Option<String>, String> {
    if !path.exists() {
        return Ok(None);
    }
    let bytes = fs::read(path).map_err(|_| "Could not read saved credentials.")?;
    let value = protect(&bytes, true)?;
    String::from_utf8(value)
        .map(Some)
        .map_err(|_| "The saved credentials are damaged.".into())
}

pub fn write(path: &Path, value: &str) -> Result<(), String> {
    if value.len() > 131072 {
        return Err("Credential is too large.".into());
    }
    let bytes = protect(value.as_bytes(), false)?;
    let temporary = path.with_extension("tmp");
    fs::write(&temporary, bytes).map_err(|_| "Could not save credentials.")?;
    fs::rename(temporary, path).map_err(|_| "Could not save credentials.".into())
}

pub fn delete(path: &Path) -> Result<(), String> {
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(_) => Err("Could not remove saved credentials.".into()),
    }
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;
    #[test]
    fn credentials_round_trip_and_detect_tampering() {
        let plain = b"session-refresh-token";
        let encrypted = protect(plain, false).unwrap();
        assert_ne!(encrypted, plain);
        assert_eq!(protect(&encrypted, true).unwrap(), plain);
        let mut damaged = encrypted;
        damaged[0] ^= 0xff;
        assert!(protect(&damaged, true).is_err());
    }
}
