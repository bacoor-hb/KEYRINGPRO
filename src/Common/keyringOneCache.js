// Last known KEYRING ONE status and orders of each account, kept in keyringOneCacheRedux
// (persisted to AsyncStorage, rehydrated before the first render). After a restart the
// Home "Limit order" row and its count show at once from here while the live queries
// refresh them. Keyed by environment + address: developer mode never mixes the backends.
//
// Shape: { [`${env}:${lowercase address}`]: {
//   registered: boolean,           // notified on this device
//   connected?: boolean,           // connected to KEYRING ONE (this device or another one)
//   orders?: object[],
//   reconnectRejected?: true       // "Reconnect" drawer rejected: not asked again
// } }
// Delete account and Reset app drop the entry, so the drawer is asked again after an import.

import storeRedux from 'controller/Redux/store/configureStore'
import StorageReduxAction from 'controller/Redux/actions/storageAction'

const cacheKey = (env, address) => `${env}:${String(address || '').toLowerCase()}`

const getRoot = () => storeRedux.getState()?.keyringOneCacheRedux || {}

/**
 * @param {string} env - KEYRING ONE environment name
 * @param {string} address
 * @returns {{ registered: boolean, connected?: boolean, orders?: object[], reconnectRejected?: true }|undefined}
 */
export const readKeyringOneCache = (env, address) => (
  address ? getRoot()[cacheKey(env, address)] : undefined
)

const writeEntry = (env, address, entry) => {
  if (!address) return
  const root = getRoot()
  const key = cacheKey(env, address)
  // Skip unchanged entries: every refetch would otherwise rewrite AsyncStorage.
  if (JSON.stringify(root[key]) === JSON.stringify(entry)) return
  storeRedux.dispatch(StorageReduxAction.setKeyringOneCache({ ...root, [key]: entry }))
}

/**
 * Save the registration status; not connected → the cached orders are dropped too.
 * The "Reconnect" rejection is kept.
 * @param {string} env
 * @param {string} address
 * @param {{ registered: boolean, connected: boolean }} status
 */
export const saveKeyringOneStatus = (env, address, { registered, connected }) => {
  const { orders, reconnectRejected } = readKeyringOneCache(env, address) || {}
  writeEntry(env, address, {
    registered: !!registered,
    connected: !!connected,
    ...(connected && orders ? { orders } : {}),
    ...(reconnectRejected ? { reconnectRejected } : {})
  })
}

/** The user rejected the "Reconnect" drawer for this account: do not ask again. */
export const saveKeyringOneReconnectRejected = (env, address) => {
  writeEntry(env, address, { ...readKeyringOneCache(env, address), reconnectRejected: true })
}

/** Forget an address in every environment (account deleted from this device). */
export const removeKeyringOneAccountCache = (address) => {
  if (!address) return
  const suffix = `:${String(address).toLowerCase()}`
  const root = getRoot()
  const keys = Object.keys(root).filter((key) => key.endsWith(suffix))
  if (!keys.length) return
  const next = { ...root }
  keys.forEach((key) => delete next[key])
  storeRedux.dispatch(StorageReduxAction.setKeyringOneCache(next))
}

/**
 * Addresses connected to KEYRING ONE in `env`, as last checked on this device.
 * @param {string} env
 * @returns {string[]} lowercase addresses
 */
export const getKeyringOneConnectedAddresses = (env) => {
  const prefix = `${env}:`
  const root = getRoot()
  const keys = Object.keys(root).filter((key) => key.startsWith(prefix))
  // An entry without `connected`: registered implies connected.
  const connectedKeys = keys.filter((key) => root[key]?.connected || root[key]?.registered)
  return connectedKeys.map((key) => key.slice(prefix.length))
}

/** Save the latest orders of the account. */
export const saveKeyringOneOrders = (env, address, orders) => {
  writeEntry(env, address, { ...readKeyringOneCache(env, address), orders })
}
