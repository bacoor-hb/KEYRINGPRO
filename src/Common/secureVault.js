import { Buffer } from 'buffer'
import { getDataFromSecureStorage, readDataFromSecureStorage, SECURE_READ_STATUS, storeDataToSecureStorage } from './storage/secureStorage'
import { KEYSTORE } from './constants/redux'
import { NAME_SCREEN } from './constants/navigation'
import { NavigationActions } from 'src/navigation/NavigationService'
import { randomBytes, derivePbkdf2, encryptAesGcm, decryptAesGcm, SALT_LENGTH } from './cryptoVault'

const VERIFY_PLAINTEXT = 'keyring-vault-verify-v1'
const ENTRY_VERSION = 1

// RAM-only. Never persisted.
let vaultEncryptionKey = null

const derive = (password, salt) => derivePbkdf2(password, salt)

/**
 * Overwrite a key buffer with zeros, so its bytes do not stay in RAM until GC.
 * @param {Buffer|null} key
 */
const wipeKey = (key) => {
  if (key && typeof key.fill === 'function') {
    key.fill(0)
  }
}

/**
 * Set the in-RAM vault key, wiping the one it replaces.
 * @param {Buffer|null} key
 */
const setVaultKey = (key) => {
  if (vaultEncryptionKey && vaultEncryptionKey !== key) {
    wipeKey(vaultEncryptionKey)
  }
  vaultEncryptionKey = key
}

const encryptWithKey = (plaintext, key) => {
  const { iv, tag, ciphertext } = encryptAesGcm(plaintext, key)
  return {
    v: ENTRY_VERSION,
    enc: true,
    cipher: ciphertext.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64')
  }
}

const decryptWithKey = (entry, key) => {
  return decryptAesGcm({
    iv: Buffer.from(entry.iv, 'base64'),
    tag: Buffer.from(entry.tag, 'base64'),
    ciphertext: Buffer.from(entry.cipher, 'base64')
  }, key)
}

export const isEncryptedEntry = (entry) => {
  return entry !== null && typeof entry === 'object' && entry.enc === true
}

export const hasPassword = () => {
  const salt = getDataFromSecureStorage(KEYSTORE.VAULT_SALT, '')
  const verify = getDataFromSecureStorage(KEYSTORE.VAULT_VERIFY, null)
  return !!(salt && verify)
}

export const isUnlocked = () => !!vaultEncryptionKey

/**
 * Lock the vault: wipe the in-RAM key and drop it.
 */
export const clearVault = () => {
  setVaultKey(null)
}

// Full wipe for the reset/factory-reset flow: drop the RAM key and remove the
// vault marker entries. Does NOT touch LIST_PRIVATE_KEY_BY_ADDRESS — the caller
// is expected to nuke secure storage entirely right after.
export const wipeVault = () => {
  clearVault()
  storeDataToSecureStorage(KEYSTORE.VAULT_SALT, '')
  storeDataToSecureStorage(KEYSTORE.VAULT_VERIFY, null)
}

export const requestUnlock = () => {
  try {
    NavigationActions.navigate(NAME_SCREEN.unlock)
  } catch (error) {
    // ignore
  }
}

// One-shot resolver for the re-auth flow. The unlock screen calls
// resolveReauth(true|false) to settle the in-flight promise.
let reauthResolver = null

// Force a password re-prompt before a sensitive UI reveal (export PK/SRP, etc.)
// even when the vault is already unlocked. Returns true on verified, false on
// cancel. Resolves immediately when no vault password is set.
// Pass { keepOnSuccess: true } when the caller will navigate away itself
// (e.g. wallet reset) — UnlockScreen then skips goBack so the underlying
// screen never flashes before the caller's navigation runs.
export const requestReauth = (options = {}) => {
  if (!hasPassword()) return Promise.resolve(true)
  // Settle any stale resolver from a previously abandoned flow before starting.
  if (reauthResolver) {
    reauthResolver(false)
    reauthResolver = null
  }
  return new Promise((resolve) => {
    reauthResolver = resolve
    try {
      NavigationActions.navigate(NAME_SCREEN.unlock, {
        reauthMode: true,
        keepOnSuccess: !!options.keepOnSuccess
      })
    } catch (error) {
      reauthResolver = null
      resolve(false)
    }
  })
}

export const resolveReauth = (success) => {
  if (reauthResolver) {
    reauthResolver(!!success)
    reauthResolver = null
  }
}

// Walk LIST_PRIVATE_KEY_BY_ADDRESS, encrypt any plaintext entries with the cached key.
const migratePlaintextEntries = () => {
  try {
    const list = getDataFromSecureStorage(KEYSTORE.LIST_PRIVATE_KEY_BY_ADDRESS, {})
    let changed = false
    for (const addr of Object.keys(list)) {
      const entry = list[addr]
      if (typeof entry === 'string' && entry) {
        list[addr] = encryptWithKey(entry, vaultEncryptionKey)
        changed = true
      }
    }
    if (changed) {
      storeDataToSecureStorage(KEYSTORE.LIST_PRIVATE_KEY_BY_ADDRESS, list)
    }
  } catch (error) {
    // best-effort
  }
}

// A first-time password is written only when the vault markers and the key map
// can be read: a store that can't be read may still hold a vault and entries
// encrypted under it. Setting the password again over a readable vault is
// allowed (e.g. Welcome: password set, then the create-account sheet closed).
const canSetFirstPassword = () => (
  [KEYSTORE.VAULT_SALT, KEYSTORE.VAULT_VERIFY, KEYSTORE.LIST_PRIVATE_KEY_BY_ADDRESS]
    .every((key) => readDataFromSecureStorage(key).status !== SECURE_READ_STATUS.ERROR)
)

// First-time password set: generate salt, derive key, persist VAULT_VERIFY, migrate plaintext PKs.
// Refused (false) when the vault state can't be read (see canSetFirstPassword).
export const setPasswordFirstTime = async (password) => {
  if (!password) return false
  if (!canSetFirstPassword()) return false
  const salt = randomBytes(SALT_LENGTH)
  const key = await derive(password, salt)
  const verify = encryptWithKey(VERIFY_PLAINTEXT, key)

  storeDataToSecureStorage(KEYSTORE.VAULT_SALT, salt.toString('base64'))
  storeDataToSecureStorage(KEYSTORE.VAULT_VERIFY, verify)

  setVaultKey(key)

  migratePlaintextEntries()
  return true
}

// Login: derive key, verify against VAULT_VERIFY blob, cache on success.
export const submitPassword = async (password) => {
  if (!password) return false
  const saltB64 = getDataFromSecureStorage(KEYSTORE.VAULT_SALT, '')
  const verify = getDataFromSecureStorage(KEYSTORE.VAULT_VERIFY, null)
  if (!saltB64 || !verify) return false

  const salt = Buffer.from(saltB64, 'base64')
  const key = await derive(password, salt)

  let isValid = false
  try {
    const dec = decryptWithKey(verify, key)
    isValid = dec === VERIFY_PLAINTEXT
  } catch (error) {
    isValid = false
  }

  if (!isValid) {
    wipeKey(key)
    return false
  }

  setVaultKey(key)
  return true
}

// Write each { key, next } in order. When a write fails, the values already
// written are put back to `previous` (newest first) and false is returned.
const writeAllOrRestore = (writes) => {
  for (let i = 0; i < writes.length; i++) {
    if (!storeDataToSecureStorage(writes[i].key, writes[i].next)) {
      for (let j = i - 1; j >= 0; j--) {
        storeDataToSecureStorage(writes[j].key, writes[j].previous)
      }
      return false
    }
  }
  return true
}

// Re-key the vault: verify oldPassword, derive a new key from newPassword,
// re-encrypt every entry in LIST_PRIVATE_KEY_BY_ADDRESS, then rotate
// VAULT_SALT/VAULT_VERIFY and the cached in-memory key.
// - Nothing is written when the key map can't be read or an entry can't be
//   re-encrypted.
// - The key map, salt and verify blob are written in that order; if a write
//   fails, the earlier ones are put back so the stored vault keeps matching the
//   old password, and the in-memory key is left unchanged.
export const changePassword = async (oldPassword, newPassword) => {
  if (!oldPassword || !newPassword) return false
  const saltB64 = getDataFromSecureStorage(KEYSTORE.VAULT_SALT, '')
  const verify = getDataFromSecureStorage(KEYSTORE.VAULT_VERIFY, null)
  if (!saltB64 || !verify) return false

  const oldKey = await derive(oldPassword, Buffer.from(saltB64, 'base64'))
  let newKey = null
  let isCommitted = false
  try {
    try {
      if (decryptWithKey(verify, oldKey) !== VERIFY_PLAINTEXT) {
        return false
      }
    } catch (error) {
      return false
    }

    const newSalt = randomBytes(SALT_LENGTH)
    newKey = await derive(newPassword, newSalt)

    // Read the key map only after the last await: from here to the writes below
    // nothing else can run, so no key saved meanwhile is left out.
    const { status, value } = readDataFromSecureStorage(KEYSTORE.LIST_PRIVATE_KEY_BY_ADDRESS)
    if (status === SECURE_READ_STATUS.ERROR) {
      return false
    }
    const oldList = status === SECURE_READ_STATUS.FOUND ? value : {}
    if (!oldList || typeof oldList !== 'object' || Array.isArray(oldList)) {
      return false
    }

    const newList = {}
    try {
      for (const addr of Object.keys(oldList)) {
        const entry = oldList[addr]
        if (isEncryptedEntry(entry)) {
          newList[addr] = encryptWithKey(decryptWithKey(entry, oldKey), newKey)
        } else if (typeof entry === 'string' && entry) {
          newList[addr] = encryptWithKey(entry, newKey)
        } else {
          newList[addr] = entry
        }
      }
    } catch (error) {
      return false
    }

    const saved = writeAllOrRestore([
      { key: KEYSTORE.LIST_PRIVATE_KEY_BY_ADDRESS, next: newList, previous: oldList },
      { key: KEYSTORE.VAULT_SALT, next: newSalt.toString('base64'), previous: saltB64 },
      { key: KEYSTORE.VAULT_VERIFY, next: encryptWithKey(VERIFY_PLAINTEXT, newKey), previous: verify }
    ])
    if (!saved) {
      return false
    }

    setVaultKey(newKey)
    isCommitted = true
    return true
  } finally {
    // The derived keys are only needed during the re-key; the committed newKey
    // becomes the vault key and is wiped later by clearVault / the next set.
    wipeKey(oldKey)
    if (!isCommitted) {
      wipeKey(newKey)
    }
  }
}

export const encryptPrivateKey = (plainPk) => {
  if (!vaultEncryptionKey) throw new Error('Vault is locked')
  return encryptWithKey(plainPk, vaultEncryptionKey)
}

export const decryptPrivateKey = (entry) => {
  if (!vaultEncryptionKey) throw new Error('Vault is locked')
  return decryptWithKey(entry, vaultEncryptionKey)
}
