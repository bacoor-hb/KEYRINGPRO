// Chains served by the Moralis and Alchemy balance/history APIs: the built-in
// constants, plus extra chains from the admin settings (setting/others) so a chain
// a provider adds after a release can be switched on without an app update:
//   keyring_SUPPORTED_CHAINS_BY_SERVICE_MORALIS → JSON `{ "<chainId>": "<moralis chain>" }`
//   keyring_SUPPORTED_CHAINS_BY_SERVICE_ALCHEMY → JSON `{ "<chainId>": "<alchemy network>" }`
// The built-in map always wins: the setting only ADDS chains missing from it.
// A missing, malformed or empty setting leaves the built-in map as it is.

import ReduxService from 'common/redux'
import { SUPPORTED_CHAINS_BY_SERVICE_ALCHEMY, SUPPORTED_CHAINS_BY_SERVICE_MORALIS } from 'common/constants/chain'

export const MORALIS_CHAINS_SETTING_KEY = 'keyring_SUPPORTED_CHAINS_BY_SERVICE_MORALIS'
export const ALCHEMY_CHAINS_SETTING_KEY = 'keyring_SUPPORTED_CHAINS_BY_SERVICE_ALCHEMY'

// Last parsed result per setting key, reused while the raw value is unchanged.
const cache = {}

/**
 * Raw value of an admin setting, or null when the store cannot be read.
 * @param {string} key
 * @returns {string|object|null}
 */
const readRawSetting = (key) => {
  try {
    return ReduxService.getSettingOther(key, null)
  } catch (_error) {
    return null
  }
}

/**
 * Parse a `{ chainId: slug }` setting, keeping only valid entries.
 * @param {string|object|null} raw
 * @returns {Object<number, string>|null} null when nothing valid is left
 */
const parseChainMap = (raw) => {
  if (!raw) {
    return null
  }

  let value = raw
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw)
    } catch (_error) {
      return null
    }
  }

  const isPlainObject = value && typeof value === 'object' && !Array.isArray(value)
  if (!isPlainObject) {
    return null
  }

  const chains = {}
  Object.entries(value).forEach(([chainId, slug]) => {
    const id = Number(chainId)
    const isValidId = Number.isInteger(id) && id > 0
    const isValidSlug = typeof slug === 'string' && slug.trim() !== ''
    if (isValidId && isValidSlug) {
      chains[id] = slug.trim()
    }
  })

  if (Object.keys(chains).length === 0) {
    return null
  }
  return chains
}

/**
 * Built-in chain map plus the chains only the admin setting lists.
 * @param {string} key setting key
 * @param {Object<number, string>} builtIn built-in map (wins on conflicts)
 * @returns {Object<number, string>}
 */
const getChainMap = (key, builtIn) => {
  const raw = readRawSetting(key)
  const cached = cache[key]
  let parsed
  if (cached && cached.raw === raw) {
    parsed = cached.parsed
  } else {
    parsed = parseChainMap(raw)
    cache[key] = { raw, parsed }
  }

  if (!parsed) {
    return builtIn
  }
  return { ...parsed, ...builtIn }
}

/**
 * Chains the Moralis API serves: `{ [chainId]: moralisChain }` (e.g. `{ 1: 'eth' }`).
 * @returns {Object<number, string>}
 */
export const getMoralisChains = () => getChainMap(MORALIS_CHAINS_SETTING_KEY, SUPPORTED_CHAINS_BY_SERVICE_MORALIS)

/**
 * Chains the Alchemy Portfolio API serves: `{ [chainId]: alchemyNetwork }` (e.g. `{ 1: 'eth-mainnet' }`).
 * @returns {Object<number, string>}
 */
export const getAlchemyChains = () => getChainMap(ALCHEMY_CHAINS_SETTING_KEY, SUPPORTED_CHAINS_BY_SERVICE_ALCHEMY)
