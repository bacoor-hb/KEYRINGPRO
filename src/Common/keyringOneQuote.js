// Quote token (USD stablecoin) of the KEYRING ONE trading pairs: the built-in lists
// (constants/keyringOne) merged with the API settings, so a chain KEYRING ONE adds after a
// release is priced the right way round without an app update.
//   keyring_KEYRING_ONE_QUOTE_TOKENS  → JSON `{ "<chainId>": "<token address>" }`
//                                       (a chain listed there replaces the built-in address)
//   keyring_KEYRING_ONE_QUOTE_SYMBOLS → JSON `["USDC", ...]` (added to the built-in symbols)
// A missing or malformed setting leaves the built-in lists as they are.

import { isAddress } from 'viem'
import ReduxService from './redux'
import { KEYRING_ONE_QUOTE_SYMBOLS, KEYRING_ONE_QUOTE_TOKENS } from './constants/keyringOne'

export const KEYRING_ONE_QUOTE_TOKENS_SETTING = 'keyring_KEYRING_ONE_QUOTE_TOKENS'
export const KEYRING_ONE_QUOTE_SYMBOLS_SETTING = 'keyring_KEYRING_ONE_QUOTE_SYMBOLS'

const readSetting = (key) => {
  try {
    const value = ReduxService.getSettingOther(key, null)
    if (!value) return null
    return typeof value === 'object' ? value : JSON.parse(value)
  } catch (_e) {
    return null
  }
}

/** `{ [chainId]: lowercase quote token address }` */
export const getKeyringOneQuoteTokens = () => {
  const tokens = { ...KEYRING_ONE_QUOTE_TOKENS }
  const remote = readSetting(KEYRING_ONE_QUOTE_TOKENS_SETTING)
  if (!remote || Array.isArray(remote) || typeof remote !== 'object') return tokens
  Object.entries(remote).forEach(([chainId, address]) => {
    const id = Number(chainId)
    if (id && typeof address === 'string' && isAddress(address, { strict: false })) {
      tokens[id] = address.toLowerCase()
    }
  })
  return tokens
}

/** Uppercase quote symbols (fallback when neither pool token is the chain's quote address). */
export const getKeyringOneQuoteSymbols = () => {
  const remote = readSetting(KEYRING_ONE_QUOTE_SYMBOLS_SETTING)
  const extra = Array.isArray(remote)
    ? remote.filter((symbol) => typeof symbol === 'string' && symbol.trim()).map((symbol) => symbol.trim().toUpperCase())
    : []
  return [...new Set([...KEYRING_ONE_QUOTE_SYMBOLS, ...extra])]
}
