import { useEffect, useMemo } from 'react'
import { useSelector } from 'react-redux'
import BigNumber from 'bignumber.js'

import ReduxService from 'common/redux'
import { filterTokenToShow } from 'frontend/Screen/TokenList/page'
import { refreshAccountTokens } from 'src/Services/TokenListV2'

import { isPolygonNativePrecompile, sendableOptions } from './depositOptions'

// "From this wallet" read the way the Token List reads balances: the wallet's
// tokens come from TokenListV2 (`accountTokenListRedux`), filtered as the Token
// List filters them (`filterTokenToShow`: no hidden token, no dust under
// $0.01) — so the drawer never offers a token the Token List doesn't show.

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'
// pUSD on Polygon is the account's cash itself — not something to deposit.
const PUSD_KEY = '137:0xc011a7e12a19f7b1f670d46f03b03f3342e82dfb'
const lower = (value) => String(value || '').toLowerCase()
// The Token List names the native coin 'native'; the bridge assets, the zero address.
const tokenKey = (chainId, address) => `${Number(chainId)}:${lower(address) === 'native' ? ZERO_ADDRESS : lower(address)}`

/**
 * The bridge assets the app deposits from the wallet: EVERY token the bridge
 * accepts on an EVM chain — the native coin (zero address) and every ERC-20 it
 * lists, all alike. Whatever Polymarket supports, the wallet can send.
 */
const walletAssets = (assets) =>
  (Array.isArray(assets) ? assets : []).filter((a) => a && tokenKey(a.chainId, a.tokenAddress) !== PUSD_KEY && !isPolygonNativePrecompile(a))

/** The token's USD value, for ordering: the Token List's, else balance × its price; 0 without one. */
const usdOf = (option, token) => {
  const value = Number(token?.valueUSD)
  if (Number.isFinite(value) && value > 0) return value
  return option.priceUsd ? (Number(option.balance) || 0) * option.priceUsd : 0
}

/**
 * A token entry's USD price: the Token List's `priceUSD`, else its `valueUSD` per
 * unit held; null when it has neither — the same for every token (none is
 * assumed to be worth $1).
 */
const priceOf = (token, units) => {
  const price = Number(token?.priceUSD)
  if (Number.isFinite(price) && price > 0) return price
  const value = Number(token?.valueUSD)
  const held = Number(units)
  return Number.isFinite(value) && value > 0 && held > 0 ? value / held : null
}

/** A token entry's balance in token units, exact (from the raw balance when it has one). */
const unitsOf = (token, decimals) => {
  const raw = BigNumber(token?.balance)
  if (raw.isFinite() && Number.isInteger(decimals)) return raw.shiftedBy(-decimals).toFixed()
  const formatted = BigNumber(token?.balanceFormatted)
  return formatted.isFinite() ? formatted.toFixed() : '0'
}

/**
 * The deposit options (`{ chainId, chainHex, chainName, tokenAddress, symbol,
 * decimals, balance, minUsd, priceUsd }`, largest USD value first)
 * among `tokens` — an account's TokenListV2 tokens — for the bridge's `assets`.
 * `priceUsd` (the Token List's price, null when it has none) prices every
 * token's amount against the bridge minimum, which is in USD.
 */
export const walletOptionsFromTokens = (tokens, assets) => {
  const shown = new Map()
  ;(Array.isArray(tokens) ? tokens : []).forEach((t) => {
    if (t && filterTokenToShow(t)) shown.set(tokenKey(t.chainId, t.contractAddress), t)
  })
  const seen = new Set()
  const options = walletAssets(assets).flatMap((a) => {
    const key = tokenKey(a.chainId, a.tokenAddress)
    const token = shown.get(key)
    if (!token || seen.has(key)) return []
    seen.add(key)
    const chainId = Number(a.chainId)
    const decimals = Number.isInteger(Number(token.decimals)) ? Number(token.decimals) : Number(a.decimals)
    const balance = unitsOf(token, decimals)
    const price = priceOf(token, balance)
    const option = {
      chainId,
      chainHex: `0x${chainId.toString(16)}`,
      chainName: a.chainName,
      tokenAddress: lower(a.tokenAddress),
      symbol: a.symbol,
      decimals,
      balance,
      minUsd: a.minUsd,
      priceUsd: price,
      // The Keyring API's chain icon, when the asset carries it (keyringChainRows).
      chainIcon: a.chainIcon
    }
    return [{ option, usd: usdOf(option, token) }]
  })
  const sorted = options.sort((x, y) => y.usd - x.usd).map((x) => x.option)
  return sendableOptions(sorted)
}

/** The account's TokenListV2 entry, once it has synced at least once (else null: unknown, not empty). */
const syncedEntry = (entry) => (entry?.lastSyncedAt ? entry : null)

/**
 * `owner`'s deposit options from the Redux token list, read outside React; null
 * when the account has never synced (the caller reads the chain instead).
 */
export const readWalletOptions = (owner, assets) => {
  const entry = syncedEntry(ReduxService.getAccountTokenList?.()?.[lower(owner)])
  return entry ? walletOptionsFromTokens(entry.tokens, assets) : null
}

/**
 * Re-read the wallet's balances on the bridge's chains the user has active, as
 * the Token List refreshes them (TokenListV2) — the list follows through Redux.
 */
export const refreshWalletBalances = (owner, assets) => {
  if (!owner || ReduxService.isTokenLoading?.(owner)) return
  const active = new Set((ReduxService.getActiveEvmChainIds?.() || []).map(Number))
  const chainIds = [...new Set(walletAssets(assets).map((a) => Number(a.chainId)))].filter((id) => active.has(id))
  if (chainIds.length === 0) return
  refreshAccountTokens(owner, { chainIds }).catch(() => {})
}

/**
 * The live deposit options of `owner`: from the Redux token list (updating as
 * it does), or `fallback` (the chain read) until the account has synced once.
 * With `refresh`, the bridge chains' balances are re-read on mount.
 */
export default function useWalletDepositOptions (owner, assets, fallback, { refresh = false } = {}) {
  const entry = useSelector((s) => syncedEntry(s.accountTokenListRedux?.[lower(owner)]))

  useEffect(() => {
    if (refresh) refreshWalletBalances(owner, assets)
    // Once per open: the assets of a drawer never change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner, refresh])

  return useMemo(
    () => (entry ? walletOptionsFromTokens(entry.tokens, assets) : sendableOptions(fallback)),
    [entry, assets, fallback]
  )
}
