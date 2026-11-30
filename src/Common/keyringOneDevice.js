// This device and KEYRING ONE trade notifications.
//
// - "Connect KEYRING ONE trading" (web request): register this device's push token with
//   the signed connect message, then refresh the account's registration status (Home row).
//   Runs between signing and answering the web — the web checks the status as soon as
//   it gets the signature, so registration must be done by then.
// - Status of an account on this device. `TOKEN_INACTIVE` (address registered on another
//   device, e.g. a new phone with an imported account, or this device's token turned off)
//   registers this device: the app builds the same connect message the web would, signs it
//   with the account's key and subscribes. Only for accounts it can sign for without the
//   user (key on this device, wallet unlocked). Other accounts (NFC card) are offered
//   "Reconnect" on the Limit order screen (reconnectKeyringOneDevice, card scan).
// - Developer mode switched: only the backend of the current environment notifies this
//   device (see "Environment switch" below).
// - Account deleted from this device: turn this device's token off for the address.
// - App language changed: the backend of the current environment sends the notifications in
//   the new language (see "Language" below).

import messaging from '@react-native-firebase/messaging'
import { getAddress } from 'viem'
import AllChainServices from 'controller/AllChainServices'
import storeRedux from 'controller/Redux/store/configureStore'
import { queryClient } from './queryClient'
import { REACT_QUERY_KEY } from './constants/reactQuery'
import { KEYRING_ONE_DEVICE_STATUS } from './constants/keyringOne'
import { ACCOUNT_TYPE } from './constants/account'
import { STANDARD_CHAIN } from './constants/app'
import { isDevMode, subscribeDevMode } from './devMode'
import { getDataFromAsyncStorage, removeDataFromAsyncStorage, storeDataToAsyncStorage } from './storage/asyncStorage'
import { getKeyringOneEnv, getKeyringOneWebHost } from './keyringOneEnv'
import { removeKeyringOneAccountCache } from './keyringOneCache'
import { buildKeyringOneConnectMessage } from './keyringOneConnect'
import { hasPassword as hasVaultPassword, isUnlocked } from './secureVault'
import { getPrivateKeyByAddress, isAccountFromKeyCard, remove0xFromPrivateKey } from './wallet'
import { getKeyringOneNonce, getKeyringOneNotificationStatus, registerKeyringOneDevice, setKeyringOneDeviceActive, updateKeyringOneDeviceLang } from 'src/Services/KeyringOneService'

// getToken() can hang (FCM unreachable) — never let it block the flow.
const PUSH_TOKEN_TIMEOUT = 8000

/** FCM token of this device, or null (none / FCM unreachable within 8 s). */
export const getKeyringOnePushToken = async () => {
  try {
    return await Promise.race([
      messaging().getToken(),
      new Promise((resolve) => setTimeout(() => resolve(null), PUSH_TOKEN_TIMEOUT))
    ])
  } catch (_e) {
    return null
  }
}

/**
 * @param {object} params
 * @param {string} params.message - decoded SIWE connect message, exactly as signed
 * @param {string} params.signature - its personal_sign signature
 * @returns {Promise<boolean>} registered
 */
export const subscribeKeyringOneNotifications = async ({ message, signature }) => {
  try {
    const token = await getKeyringOnePushToken()
    if (!token) return false
    const result = await registerKeyringOneDevice({ message, signature, token })
    return !!result?.success
  } catch (_e) {
    return false
  } finally {
    queryClient.invalidateQueries(REACT_QUERY_KEY.getKeyringOneNotificationStatus)
  }
}

// ─── Environment switch ──────────────────────────────────────────────────────
// Only the backend of the current environment sends trade notifications to this device.
// Switching developer mode turns this device's token off on the other backend and on on
// the current one, for every account that can register (HOT / COLD), one call per account
// and backend (`PUT /firebase/active`). No signature: registrations are kept, so switching
// back and forth loses nothing (NFC card accounts included). The current backend also gets the
// app language (`/firebase/updateLang`), which may have changed while it was off.
// A switch that could not reach a backend stays pending and runs again at the next app
// start (on the first status check).

const ENV_SYNC_PENDING_KEY = 'KEYRING_ONE_ENV_SYNC_PENDING'

let envSyncQueue = Promise.resolve()
let pendingResume = null

const getRegistrableAddresses = () => {
  const accounts = storeRedux.getState()?.accountListRedux || []
  return [...new Set(accounts
    .filter((account) => (
      account?.chain === STANDARD_CHAIN.Evm &&
      !!account?.address &&
      (account.accountType === ACCOUNT_TYPE.HOT || account.accountType === ACCOUNT_TYPE.COLD)
    ))
    .map((account) => String(account.address).toLowerCase()))]
}

// true when every call reached its backend (a token not registered there counts as done).
const applyCurrentEnvironment = async () => {
  const token = await getKeyringOnePushToken()
  if (!token) return false
  const devMode = isDevMode()
  const { apiUrl: currentUrl } = getKeyringOneEnv(devMode)
  const { apiUrl: otherUrl } = getKeyringOneEnv(!devMode)
  const turnOffOther = !!otherUrl && otherUrl !== currentUrl
  const addresses = getRegistrableAddresses()
  const results = await Promise.all(addresses.flatMap((address) => [
    ...(turnOffOther ? [setKeyringOneDeviceActive({ address, token, active: false, apiUrl: otherUrl })] : []),
    ...(currentUrl ? [setKeyringOneDeviceActive({ address, token, active: true, apiUrl: currentUrl })] : [])
  ]))
  // Best effort, not retried: does not keep the switch pending.
  if (currentUrl) await updateLanguage(addresses, token, currentUrl)
  return !results.includes(null)
}

const runEnvSync = async () => {
  try {
    await storeDataToAsyncStorage(ENV_SYNC_PENDING_KEY, true)
    if (await applyCurrentEnvironment()) await removeDataFromAsyncStorage(ENV_SYNC_PENDING_KEY)
  } catch (_e) {
    // Stays pending: retried at the next start.
  }
}

// One switch at a time; each applies the environment current when it runs.
const queueEnvSync = () => {
  // A switch in this run already applies the current environment: the pending flag it
  // writes must not trigger the start-up retry as well.
  if (!pendingResume) pendingResume = Promise.resolve()
  envSyncQueue = envSyncQueue.then(runEnvSync)
  return envSyncQueue
}

// Status checks wait for a running switch: until it ends, the current backend can still
// answer TOKEN_INACTIVE for this device and start a needless automatic registration.
const waitForEnvSync = async () => {
  if (!pendingResume) {
    pendingResume = getDataFromAsyncStorage(ENV_SYNC_PENDING_KEY, false)
      .then((pending) => { if (pending) queueEnvSync() })
      .catch(() => {})
  }
  await pendingResume
  await envSyncQueue
}

/**
 * Apply each developer mode switch to this device's trade notifications (see above).
 * Call once at start-up, after loadDevMode() has resolved.
 * @returns {Function} unsubscribe
 */
export const listenKeyringOneEnvSwitch = () => {
  let devMode = isDevMode()
  return subscribeDevMode(() => {
    if (isDevMode() === devMode) return
    devMode = isDevMode()
    queueEnvSync()
  })
}

// ─── Language ────────────────────────────────────────────────────────────────
// `/firebase/subscribe` sends the app language. A language change later is sent to the backend
// of the current environment only, one call per HOT / COLD account; the other backend gets it
// when developer mode switches to it (applyCurrentEnvironment). Best effort: a call that fails
// is not retried (the next language change or subscribe sends it again).

const getAppLanguage = () => storeRedux.getState()?.localeRedux

const updateLanguage = (addresses, token, apiUrl, lang = getAppLanguage()) => (
  lang ? Promise.all(addresses.map((address) => updateKeyringOneDeviceLang({ address, token, lang, apiUrl }))) : null
)

/**
 * App language changed (Settings): send it to the backend of the current environment for
 * every account that can register. Never throws.
 * @param {string} lang - new app locale key (as stored in `localeRedux`)
 */
export const updateKeyringOneLanguage = async (lang) => {
  try {
    const token = await getKeyringOnePushToken()
    if (!token || !lang) return
    // After a running environment switch, so the call goes to the backend now current.
    await envSyncQueue
    const { apiUrl } = getKeyringOneEnv()
    if (apiUrl) await updateLanguage(getRegistrableAddresses(), token, apiUrl, lang)
  } catch (_e) {
    // Best effort.
  }
}

// ─── Status and automatic registration ──────────────────────────────────────

// Key of an account that can sign without the user, or '' (NFC card, wallet locked, no key).
// Never prompts for unlock.
const getSilentSigningKey = (address) => {
  if (isAccountFromKeyCard(address)) return ''
  if (hasVaultPassword() && !isUnlocked()) return ''
  return getPrivateKeyByAddress(address) || ''
}

// One automatic registration attempt per environment + address + token per app run,
// so a refused registration does not sign again on every status refetch.
const autoRegisterAttempts = new Set()

const registerThisDevice = async (address, token, privateKey) => {
  const domain = getKeyringOneWebHost()
  if (!domain) return false
  const checksumAddress = getAddress(address)
  const nonce = await getKeyringOneNonce(checksumAddress)
  const message = buildKeyringOneConnectMessage({ domain, address: checksumAddress, nonce })
  const signature = await AllChainServices.signPersionalMessage(remove0xFromPrivateKey(privateKey), message)
  if (!signature) return false
  const result = await registerKeyringOneDevice({ message, signature, token })
  return !!result?.success
}

/**
 * Is this device registered for the trade notifications of `address`? Registers it
 * when the address is already registered on another device (see top of file).
 * @param {string} address
 * @returns {Promise<{ registered: boolean, connected: boolean }>} `registered` = notified on
 *   this device; `connected` = connected to KEYRING ONE, on this device or another one
 *   (`TOKEN_INACTIVE` not registered here yet: the "Reconnect" drawer). Throws when the
 *   status cannot be read.
 */
export const getKeyringOneDeviceStatus = async (address) => {
  const token = await getKeyringOnePushToken()
  if (!token) throw new Error('No push token')
  await waitForEnvSync()

  const status = await getKeyringOneNotificationStatus(address, token)
  if (status === KEYRING_ONE_DEVICE_STATUS.TOKEN_ACTIVE) return { registered: true, connected: true }
  if (status !== KEYRING_ONE_DEVICE_STATUS.TOKEN_INACTIVE) return { registered: false, connected: false }

  // Connected, but not on this device → register this one too when it can sign silently.
  const notRegistered = { registered: false, connected: true }
  const attemptKey = `${getKeyringOneEnv().name}:${String(address).toLowerCase()}:${token}`
  if (autoRegisterAttempts.has(attemptKey)) return notRegistered

  const privateKey = getSilentSigningKey(address)
  if (!privateKey) return notRegistered

  autoRegisterAttempts.add(attemptKey)
  try {
    return (await registerThisDevice(address, token, privateKey)) ? { registered: true, connected: true } : notRegistered
  } catch (_e) {
    return notRegistered
  }
}

/**
 * "Reconnect" (Limit order screen): register this device for `address` with a key the user
 * just provided (NFC card scan, or the key on this device). Same message as the automatic
 * registration. Refreshes the account's status. Never throws.
 * @param {string} address
 * @param {string} privateKey
 * @returns {Promise<boolean>} registered
 */
export const reconnectKeyringOneDevice = async (address, privateKey) => {
  try {
    const token = await getKeyringOnePushToken()
    if (!token || !privateKey) return false
    await waitForEnvSync()
    return await registerThisDevice(address, token, privateKey)
  } catch (_e) {
    return false
  } finally {
    queryClient.invalidateQueries(REACT_QUERY_KEY.getKeyringOneNotificationStatus)
  }
}

/**
 * Limit order screen, account whose key is on this device: register this device again
 * without asking (no drawer, no message), as the automatic registration does. Unlike that one
 * it is not limited to one attempt per run: each visit of the screen tries again.
 * Refreshes the account's status. Never throws, never prompts for unlock.
 * @param {string} address
 * @returns {Promise<boolean>} registered
 */
export const reconnectKeyringOneDeviceSilently = async (address) => {
  const privateKey = getSilentSigningKey(address)
  if (!privateKey) return false
  return reconnectKeyringOneDevice(address, privateKey)
}

const ACCOUNT_QUERY_KEYS = [REACT_QUERY_KEY.getKeyringOneNotificationStatus, REACT_QUERY_KEY.getKeyringOneOrders]

/**
 * Account deleted from this device → stop its trade notifications here: turn this device's
 * token off for the address on both KEYRING ONE backends (developer mode may have
 * registered it on the test one), then forget the account's cached status and orders.
 * Never throws.
 * @param {string} address
 */
export const unsubscribeKeyringOneAccount = async (address) => {
  if (!address) return
  const lowerAddress = String(address).toLowerCase()
  try {
    const token = await getKeyringOnePushToken()
    // After a running environment switch, which could turn it back on.
    await envSyncQueue
    if (token) {
      const apiUrls = [...new Set([getKeyringOneEnv(false).apiUrl, getKeyringOneEnv(true).apiUrl].filter(Boolean))]
      await Promise.all(apiUrls.map((apiUrl) => setKeyringOneDeviceActive({ address, token, active: false, apiUrl })))
    }
  } catch (_e) {
    // Best effort: the account is deleted either way.
  } finally {
    // Imported again in this run → the automatic registration may try again.
    autoRegisterAttempts.forEach((key) => { if (key.includes(`:${lowerAddress}:`)) autoRegisterAttempts.delete(key) })
    removeKeyringOneAccountCache(address)
    queryClient.removeQueries({
      predicate: (query) => ACCOUNT_QUERY_KEYS.includes(query.queryKey?.[0]) && query.queryKey?.[2] === lowerAddress
    })
  }
}
