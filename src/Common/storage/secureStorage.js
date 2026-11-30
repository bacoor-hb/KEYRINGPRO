import 'react-native-get-random-values'
import { AppState } from 'react-native'
import Config from 'react-native-config'
import { MMKV } from 'react-native-mmkv'
import * as Keychain from 'react-native-keychain'
import { Buffer } from 'buffer'
import Keys from 'react-native-keys'

let secureStorage
let openingPromise = null
let probeCounter = 0
// Set once the build-time key opened a copy of the store but decoded no real
// data. Neither the store nor that key change during a run, so it is not tried again.
let buildTimeKeyRejected = false
// Set once the file reader passed its self-check. The reader and the store
// folder don't change during a run, so a passed check is not run again.
let storeFileReaderVerified = false

/** Why `initSecureStorage` could not open the store. */
export const SECURE_STORAGE_OPEN_ERROR = {
  // The keychain has no storage key, the store holds data, and the build-time key does not open it.
  KEY_MISSING: 'KEY_MISSING',
  // The keychain could not be read (or written) right now.
  KEYCHAIN_UNAVAILABLE: 'KEYCHAIN_UNAVAILABLE',
  // Any other failure while locating or opening the store.
  OPEN_FAILED: 'OPEN_FAILED'
}

const KEYCHAIN_STATUS = {
  FOUND: 'found',
  MISSING: 'missing',
  ERROR: 'error'
}

const STORE_STATE = {
  ABSENT: 'absent',
  EMPTY: 'empty',
  HAS_DATA: 'hasData'
}

const PROBE_RESULT = {
  ACCEPTED: 'accepted', // the key opened the copy and it holds real data
  REJECTED: 'rejected', // the copy opened but the key decoded no real data
  FAILED: 'failed' // the copy could not be made or opened (may pass later)
}

const KEYCHAIN_READ_ATTEMPTS = 3
const KEYCHAIN_RETRY_DELAY_MS = 500
const BUILD_TIME_KEY_NAME = 'SECURE_STORAGE_DEFAULT_ENCRYPTION_KEY'
const PROBE_ID_PREFIX = 'secure-storage-probe-'
const OPEN_RETRY_MIN_DELAY_MS = 500
const OPEN_RETRY_MAX_DELAY_MS = 5000

// MMKV file layout (react-native-mmkv 3.x / MMKV core):
// - data file: bytes 0-3 = payload size (uint32 LE, never encrypted).
// - `.crc` meta file: MMKVMetaInfo, payload size (uint32 LE) at byte 28.
// Both are written together and reset to 0 by `clearAll()`.
const DATA_SIZE_OFFSET = 0
const META_SIZE_OFFSET = 28

// MMKV stores ids containing any of these characters under a hashed file name.
const MMKV_SPECIAL_ID_CHARS = /[\\/:*?"<>|]/
const PRINTABLE_ASCII = /^[\x20-\x7E]+$/

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// Loaded on first use: only the recovery paths read the store files, and a
// normal launch (key found in the keychain) never needs it.
const loadFs = () => require('@dr.pogodin/react-native-fs')

export const generateRandomEncryptionKey = (length = 16) => {
  const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*'
  const charactersLength = characters.length

  // Kept at `length` ASCII chars (= `length` bytes) to fit MMKV's AES-128 key
  // cap of 16 bytes, while a 70-char alphabet packs ~98 bits into 16 chars.
  //
  // Uses cryptographically secure random values (crypto.getRandomValues) with
  // rejection sampling: a raw byte is 0-255, so `byte % 70` would make the first
  // 46 chars slightly more likely (256 % 70 = 46) — modulo bias. We discard any
  // byte >= 210 (the largest multiple of 70 under 256) so every char is uniform.
  const maxUnbiased = Math.floor(256 / charactersLength) * charactersLength

  let result = ''
  while (result.length < length) {
    const randomBytes = new Uint8Array(length)
    crypto.getRandomValues(randomBytes)
    for (let i = 0; i < randomBytes.length && result.length < length; i++) {
      if (randomBytes[i] < maxUnbiased) {
        result += characters.charAt(randomBytes[i] % charactersLength)
      }
    }
  }
  return result
}

const getBuildTimeKey = () => {
  try {
    return Keys.secureFor(BUILD_TIME_KEY_NAME) || ''
  } catch (e) {
    return ''
  }
}

/**
 * One keychain read, as three states. `getInternetCredentials` resolves `false`
 * only when no item exists; any other failure throws.
 * @returns {Promise<{ status: string, key?: string }>}
 */
const readKeychainOnce = async () => {
  try {
    const credentials = await Keychain.getInternetCredentials(Config.SECURE_STORAGE_ID)
    if (credentials === false) {
      return { status: KEYCHAIN_STATUS.MISSING }
    }
    const key = credentials?.password
    if (typeof key === 'string' && key.length > 0) {
      return { status: KEYCHAIN_STATUS.FOUND, key }
    }
    return { status: KEYCHAIN_STATUS.ERROR }
  } catch (e) {
    return { status: KEYCHAIN_STATUS.ERROR }
  }
}

/**
 * Read the storage key from the keychain, retrying read errors a few times
 * (the keychain can be briefly unavailable right after launch).
 * @returns {Promise<{ status: string, key?: string }>}
 */
const readStorageKeyFromKeychain = async () => {
  let result = await readKeychainOnce()
  for (let attempt = 1; attempt < KEYCHAIN_READ_ATTEMPTS && result.status === KEYCHAIN_STATUS.ERROR; attempt++) {
    await delay(KEYCHAIN_RETRY_DELAY_MS)
    result = await readKeychainOnce()
  }
  return result
}

/**
 * Save a new storage key and read it back. Only called when the store holds no
 * data, since `setInternetCredentials` replaces any existing item.
 * @returns {Promise<boolean>} true when the key was saved and reads back unchanged
 */
const saveStorageKeyToKeychain = async (key) => {
  try {
    const saved = await Keychain.setInternetCredentials(Config.SECURE_STORAGE_ID, Config.SECURE_STORAGE_KEYCHAIN_ALIAS, key, {})
    if (!saved) {
      return false
    }
    const readBack = await readKeychainOnce()
    return readBack.status === KEYCHAIN_STATUS.FOUND && readBack.key === key
  } catch (e) {
    return false
  }
}

/**
 * After a save that could not be confirmed: remove the storage key item (the
 * save may still have written it), then read the keychain again. Only called
 * when the store holds no data.
 * @returns {Promise<boolean>} true when the keychain now reports no item
 */
const removeUnconfirmedStorageKey = async () => {
  try {
    await Keychain.resetInternetCredentials({ server: Config.SECURE_STORAGE_ID })
  } catch (e) {
    // the read below decides
  }
  return (await readKeychainOnce()).status === KEYCHAIN_STATUS.MISSING
}

// Store files in the MMKV root folder (react-native-mmkv: `Documents/mmkv` on
// iOS when no AppGroup is set, `filesDir/mmkv` on Android).
const getStoreFilePaths = () => {
  const id = Config.SECURE_STORAGE_ID
  if (!id || MMKV_SPECIAL_ID_CHARS.test(id) || id.startsWith(PROBE_ID_PREFIX)) {
    throw new Error('Unsupported secure storage id')
  }
  const dir = `${loadFs().DocumentDirectoryPath}/mmkv`
  return { id, dir, dataPath: `${dir}/${id}`, crcPath: `${dir}/${id}.crc` }
}

const readUint32LE = async (path, position) => {
  const bytes = Buffer.from(await loadFs().read(path, 4, position, 'base64'), 'base64')
  if (bytes.length < 4) {
    throw new Error('Short read')
  }
  return bytes.readUInt32LE(0)
}

/**
 * Whether the store file exists and holds any data, read from the unencrypted
 * size fields (no key needed). Any read failure counts as "has data".
 * @returns {Promise<string>} a STORE_STATE value
 */
const getStoreState = async () => {
  const RNFS = loadFs()
  const { dataPath, crcPath } = getStoreFilePaths()
  if (!(await RNFS.exists(dataPath))) {
    return STORE_STATE.ABSENT
  }
  try {
    if ((await readUint32LE(dataPath, DATA_SIZE_OFFSET)) > 0) {
      return STORE_STATE.HAS_DATA
    }
    if ((await RNFS.exists(crcPath)) && (await readUint32LE(crcPath, META_SIZE_OFFSET)) > 0) {
      return STORE_STATE.HAS_DATA
    }
    return STORE_STATE.EMPTY
  } catch (e) {
    return STORE_STATE.HAS_DATA
  }
}

/**
 * True when an opened instance decrypted to real data: at least one key, every
 * key plain ASCII, and at least one value that is valid JSON (every value is
 * written by `storeDataToSecureStorage` as JSON). A wrong key decodes to an
 * empty store.
 */
const isReadableStore = (storage) => {
  const keys = storage.getAllKeys()
  if (!Array.isArray(keys) || keys.length === 0) {
    return false
  }
  if (!keys.every((key) => typeof key === 'string' && PRINTABLE_ASCII.test(key))) {
    return false
  }
  return keys.some((key) => {
    try {
      const raw = storage.getString(key)
      if (typeof raw !== 'string' || raw.length === 0) {
        return false
      }
      JSON.parse(raw)
      return true
    } catch (e) {
      return false
    }
  })
}

// Delete probe copies left behind by an interrupted run. Only names with the
// probe prefix are touched; the store id itself can never carry that prefix.
const removeStaleProbeFiles = async (dir) => {
  const RNFS = loadFs()
  try {
    const items = await RNFS.readDir(dir)
    await Promise.all(
      items
        .filter((item) => item.name.startsWith(PROBE_ID_PREFIX))
        .map((item) => RNFS.unlink(item.path).catch(() => {}))
    )
  } catch (e) {
    // best effort
  }
}

/**
 * Self-check before trusting "no data", with MMKV as the reference: MMKV writes
 * a throwaway store, then the file reader must find it where
 * `getStoreFilePaths` looks and read the exact size MMKV reports (`size`) from
 * both size fields. This checks the folder, file naming, size offsets and file
 * reads on this device.
 * @returns {Promise<boolean>} false on any mismatch or error
 */
const verifyStoreFileReader = async () => {
  const RNFS = loadFs()
  const { dir } = getStoreFilePaths()
  await removeStaleProbeFiles(dir)
  probeCounter += 1
  const checkId = `${PROBE_ID_PREFIX}check-${Date.now()}-${probeCounter}`
  const checkDataPath = `${dir}/${checkId}`
  const checkCrcPath = `${checkDataPath}.crc`
  try {
    const check = new MMKV({ id: checkId, encryptionKey: generateRandomEncryptionKey() })
    check.set('check', JSON.stringify(checkId))
    const expectedSize = check.size
    if (!(expectedSize > 0) || !(await RNFS.exists(checkDataPath))) {
      return false
    }
    return (
      (await readUint32LE(checkDataPath, DATA_SIZE_OFFSET)) === expectedSize &&
      (await readUint32LE(checkCrcPath, META_SIZE_OFFSET)) === expectedSize
    )
  } catch (e) {
    return false
  } finally {
    await RNFS.unlink(checkDataPath).catch(() => {})
    await RNFS.unlink(checkCrcPath).catch(() => {})
  }
}

// Each self-check leaves an MMKV instance in memory for the rest of the run, so
// a passed check is reused. A failed one runs again on the next attempt.
const isStoreFileReaderTrusted = async () => {
  if (!storeFileReaderVerified) {
    storeFileReaderVerified = await verifyStoreFileReader()
  }
  return storeFileReaderVerified
}

/**
 * Check whether `encryptionKey` opens the store, using a copy of its files.
 *
 * MMKV keeps one instance per id for the life of the process and ignores the
 * key passed on later opens, so a key is never tried on the real store: a
 * wrong guess would stick until the app restarts. The copy gets a new id on
 * every probe for the same reason.
 *
 * The copy sits next to the store and is opened without `path`, so MMKV maps
 * the id to its file exactly as it does for the store on both platforms (with
 * a custom `path`, Android names the file after a hash of path + id).
 * @returns {Promise<string>} a PROBE_RESULT value
 */
const probeKeyOnStoreCopy = async (encryptionKey) => {
  const RNFS = loadFs()
  const { dir, dataPath, crcPath } = getStoreFilePaths()
  await removeStaleProbeFiles(dir)
  probeCounter += 1
  const probeId = `${PROBE_ID_PREFIX}${Date.now()}-${probeCounter}`
  const probeDataPath = `${dir}/${probeId}`
  const probeCrcPath = `${probeDataPath}.crc`
  try {
    await RNFS.copyFile(dataPath, probeDataPath)
    if (await RNFS.exists(crcPath)) {
      await RNFS.copyFile(crcPath, probeCrcPath)
    }
    const probe = new MMKV({ id: probeId, encryptionKey })
    return isReadableStore(probe) ? PROBE_RESULT.ACCEPTED : PROBE_RESULT.REJECTED
  } catch (e) {
    return PROBE_RESULT.FAILED
  } finally {
    await RNFS.unlink(probeDataPath).catch(() => {})
    await RNFS.unlink(probeCrcPath).catch(() => {})
  }
}

const openWithKey = (encryptionKey) => {
  secureStorage = new MMKV({
    id: Config.SECURE_STORAGE_ID,
    encryptionKey
  })
  return { ok: true }
}

const failWith = (reason) => ({ ok: false, reason })

/**
 * Pick the key for the store and open it.
 *
 * - Keychain has the key → open with it.
 * - No key (missing or unreadable) and the store file is absent or empty (and
 *   the file reader passed its self-check): generate a key, save it, read it
 *   back, open. If the save can't be confirmed, remove the item it may have
 *   written; when the keychain had no item and now reports none again, use the
 *   build-time key; otherwise fail.
 * - No key and the store holds data: use the build-time key only if it opens a
 *   copy of the store; otherwise fail. Once the key is rejected on a copy it is
 *   not tried again in this run (a failed copy is tried again).
 *
 * A key is never generated or saved while the store holds data.
 */
const openSecureStorage = async () => {
  try {
    const keychain = await readStorageKeyFromKeychain()
    if (keychain.status === KEYCHAIN_STATUS.FOUND) {
      return openWithKey(keychain.key)
    }

    const buildTimeKey = getBuildTimeKey()
    const storeState = await getStoreState()
    // "No data" leads to a keychain write, so it counts only once the file
    // reader has been checked against MMKV; otherwise take the has-data path.
    const storeHasNoData = storeState !== STORE_STATE.HAS_DATA && (await isStoreFileReaderTrusted())

    if (storeHasNoData) {
      const newKey = generateRandomEncryptionKey()
      if (await saveStorageKeyToKeychain(newKey)) {
        return openWithKey(newKey)
      }
      // Devices whose keychain cannot store items run on the build-time key:
      // only when the keychain had no item before the save and has none after
      // removing what the save may have written. An item left behind would
      // hand a different key to a later launch.
      if (
        keychain.status === KEYCHAIN_STATUS.MISSING &&
        buildTimeKey &&
        (await removeUnconfirmedStorageKey())
      ) {
        return openWithKey(buildTimeKey)
      }
      return failWith(SECURE_STORAGE_OPEN_ERROR.KEYCHAIN_UNAVAILABLE)
    }

    if (buildTimeKey && !buildTimeKeyRejected) {
      const probeResult = await probeKeyOnStoreCopy(buildTimeKey)
      if (probeResult === PROBE_RESULT.ACCEPTED) {
        return openWithKey(buildTimeKey)
      }
      buildTimeKeyRejected = probeResult === PROBE_RESULT.REJECTED
    }
    return failWith(
      keychain.status === KEYCHAIN_STATUS.MISSING
        ? SECURE_STORAGE_OPEN_ERROR.KEY_MISSING
        : SECURE_STORAGE_OPEN_ERROR.KEYCHAIN_UNAVAILABLE
    )
  } catch (e) {
    return failWith(SECURE_STORAGE_OPEN_ERROR.OPEN_FAILED)
  }
}

/**
 * Open the secure store once per app run. Safe to call again: resolves at once
 * when already open, and concurrent calls share one attempt. On failure nothing
 * is kept, so the next call starts over.
 * @returns {Promise<{ ok: boolean, reason?: string }>}
 */
export const initSecureStorage = () => {
  if (secureStorage) {
    return Promise.resolve({ ok: true })
  }
  if (!openingPromise) {
    openingPromise = openSecureStorage().finally(() => {
      openingPromise = null
    })
  }
  return openingPromise
}

export const isSecureStorageReady = () => !!secureStorage

/**
 * Resolves after `delayMs` while the app is in the foreground. The wait is
 * paused while the app is in the background and ends as soon as it is active
 * again (e.g. the user unlocked the device and came back).
 */
const waitBeforeOpenRetry = (delayMs) => new Promise((resolve) => {
  let timer = null
  let subscription = null
  const finish = () => {
    clearTimeout(timer)
    if (subscription) {
      subscription.remove()
    }
    resolve()
  }
  subscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      finish()
    } else if (state === 'background') {
      clearTimeout(timer)
    }
  })
  if (AppState.currentState !== 'background') {
    timer = setTimeout(finish, delayMs)
  }
})

/**
 * Open the secure store, retrying quietly until it opens: with a growing delay
 * (0.5 s doubling up to 5 s) while the app is in the foreground, and right away
 * when it comes back from the background. Boot waits on this with the splash
 * still up; there is no other way forward while the store can't be opened.
 */
export const openSecureStorageWithRetry = async () => {
  let delayMs = OPEN_RETRY_MIN_DELAY_MS
  while (!(await initSecureStorage()).ok) {
    await waitBeforeOpenRetry(delayMs)
    delayMs = Math.min(delayMs * 2, OPEN_RETRY_MAX_DELAY_MS)
  }
}

export const clearSecureStorage = () => {
  try {
    if (secureStorage) {
      secureStorage.clearAll()
    }
  } catch (e) {
    // error clearing secure storage
  }
}

export const storeDataToSecureStorage = (key, value) => {
  try {
    if (!secureStorage) {
      return false
    }
    secureStorage.set(key, JSON.stringify(value))
    return true
  } catch (e) {
    return false
    // saving error
  }
}

/** Result of `readDataFromSecureStorage`. */
export const SECURE_READ_STATUS = {
  FOUND: 'found',
  MISSING: 'missing',
  // The store is not open, the read threw, or the value is not valid JSON.
  ERROR: 'error'
}

/**
 * Read a value, telling "not stored" apart from "could not be read". Use this
 * before a read-modify-write: on `error` the stored value must not be replaced.
 * @returns {{ status: string, value?: any }}
 */
export const readDataFromSecureStorage = (key) => {
  if (!secureStorage) {
    return { status: SECURE_READ_STATUS.ERROR }
  }
  try {
    const jsonValue = secureStorage.getString(key)
    if (!jsonValue) {
      return { status: SECURE_READ_STATUS.MISSING }
    }
    return { status: SECURE_READ_STATUS.FOUND, value: JSON.parse(jsonValue) }
  } catch (e) {
    return { status: SECURE_READ_STATUS.ERROR }
  }
}

export const getDataFromSecureStorage = (key, defaultData = null) => {
  try {
    if (!secureStorage) {
      return defaultData
    }
    const jsonValue = secureStorage.getString(key)
    if (!jsonValue) {
      return defaultData
    }
    return JSON.parse(jsonValue)
  } catch (e) {
    // error reading value
    return defaultData
  }
}

export const getDataByKeyStore = (keyStoreId) => {
  return Keys.secureFor(keyStoreId)
}
