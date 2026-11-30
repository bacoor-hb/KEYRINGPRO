import BigNumber from 'bignumber.js'
import { getRpcUrlByChain } from 'common/function'

import { bridgeMinUsd, formatUsd } from '../PredictionShared/format'
import { tt } from '../PredictionShared/ui'

// Pure helpers shared by the deposit card and its drawer.

/** One deposit source, identified across remounts (persisted with the send). */
export const optionKey = (option) => `${option.chainId}:${String(option.tokenAddress).toLowerCase()}`

/**
 * The options this app can actually send: the core lists every bridge token the
 * wallet holds on a chain the bridge accepts, but the transfer is signed and
 * broadcast through the app's own RPCs — a chain the app has no RPC for would
 * only fail at signing time.
 */
export const sendableOptions = (options) =>
  (Array.isArray(options) ? options : []).filter((o) => {
    try {
      return !!getRpcUrlByChain(Number(o.chainId))
    } catch (e) {
      return false
    }
  })

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'

/**
 * Polygon's native-coin precompile, which the bridge lists as "MATIC" next to
 * the native POL (0xeeee… → zero): the same coin and balance. Left out of the
 * wallet deposit options and the withdraw destinations so POL shows once (the
 * core drops it too from > 0.4.8; this covers older cores and a Token List
 * provider that reports it as an ERC-20 of its own).
 */
export const isPolygonNativePrecompile = (row) =>
  Number(row?.chainId) === 137 && String(row?.tokenAddress || '').toLowerCase() === '0x0000000000000000000000000000000000001010'

/** The chain's native coin (the bridge's zero address), sent as a plain value transfer. */
export const isNativeOption = (option) => String(option?.tokenAddress || '').toLowerCase() === ZERO_ADDRESS

/**
 * USD per unit of the option's token — its Token List price (`priceUsd`); null
 * when it has none. Every token is priced the same way, a USD stablecoin
 * included: no token is assumed to be worth $1.
 */
export const usdRateOf = (option) => {
  const price = Number(option?.priceUsd)
  return price > 0 ? BigNumber(price) : null
}

/** `amount` of the option's token in USD (units × price); null when it has no price. */
export const depositUsdValue = (amount, option) => {
  const want = BigNumber(amount)
  const rate = usdRateOf(option)
  return want.isFinite() && rate ? want.multipliedBy(rate) : null
}

/**
 * Below the bridge minimum the deposit is not credited. The minimum is in USD,
 * so the amount is compared by its USD value (priced from the Token List).
 * `option` is the deposit option ({ minUsd, priceUsd }); `minUsd` is the
 * bridge's own; the app's (+ the buffer, `bridgeMinUsd`) is what is enforced.
 * `usd` overrides the value (a bridge quote's, for a token the list has no
 * price for). No price and no `usd` → null: nothing to compare yet.
 */
export const checkDepositMinimum = (amount, option, language, usd = null) => {
  const min = bridgeMinUsd(option?.minUsd)
  if (!BigNumber(amount).isFinite() || !(min > 0)) return null
  const value = usd != null ? BigNumber(usd) : depositUsdValue(amount, option)
  if (!value || !value.isFinite()) return null
  return value.lt(min) ? tt('predictionDepositBelowMin', language, { min: formatUsd(min) }) : null
}

/** A token amount in USD for the "$" line: cut to cents; '' when it can't be priced or isn't a number. */
export const tokenToUsdText = (amount, option) => {
  const value = amount === '' ? null : depositUsdValue(amount, option)
  return value ? value.decimalPlaces(2, BigNumber.ROUND_DOWN).toFixed() : ''
}

/** Decimals a converted amount keeps: the token's, at most 8. */
const convertedDp = (option) => Math.min(Number.isInteger(option?.decimals) ? option.decimals : 18, 8)

/**
 * A dollar amount typed on the "$" line in the token's units, rounded UP in the
 * last place (≤ 8 decimals) so the token amount is worth AT LEAST the dollars
 * typed: "$3" of USDC at $0.99955 is 3.001351, never cut short (cut short it is worth $2.99999…,
 * which the minimum check would call "below $3"). '' when the token can't be
 * priced or the dollars aren't a number.
 */
export const usdToTokenText = (usd, option) => {
  const rate = usdRateOf(option)
  const dollars = BigNumber(usd)
  if (!rate || usd === '' || !dollars.isFinite()) return ''
  return dollars.dividedBy(rate).decimalPlaces(convertedDp(option), BigNumber.ROUND_UP).toFixed()
}

/**
 * The amount of the option's token worth `usd` dollars — a USD pre-fill (the
 * trade drawer's shortfall) in the token's own units, converted at its price
 * (rounded UP, so it is never short, ≤ 8 decimals); '' when it has no price.
 */
export const amountForUsd = (usd, option) => {
  const want = BigNumber(usd)
  const rate = usdRateOf(option)
  if (!want.isFinite() || want.lte(0) || !rate) return ''
  return want.dividedBy(rate).decimalPlaces(convertedDp(option), BigNumber.ROUND_UP).toFixed()
}

const sameSymbol = (row, symbol) => row.symbol.toUpperCase() === String(symbol || '').toUpperCase()

/**
 * The order of a list of bridge tokens: the native coin first, then by symbol
 * A→Z — one rule for every token (no stablecoin tier).
 */
const tokenOrder = (a, b) => Number(isNativeOption(b)) - Number(isNativeOption(a)) || a.symbol.localeCompare(b.symbol)

/** Unique symbols of `rows`, in `tokenOrder`. */
export const symbolsOf = (rows) => {
  const seen = new Map()
  rows.forEach((r) => {
    const key = r.symbol.toUpperCase()
    if (!seen.has(key) || isNativeOption(r)) seen.set(key, r)
  })
  return [...seen.values()].sort(tokenOrder).map((r) => r.symbol)
}

/** The chains of `rows`, once each and in the rows' order: [{ chainId, chainName, rows }]. */
export const chainsOf = (rows) => {
  const chains = new Map()
  rows.forEach((r) => {
    const id = Number(r.chainId)
    if (!chains.has(id)) chains.set(id, { chainId: id, chainName: r.chainName, rows: [] })
    chains.get(id).rows.push(r)
  })
  return [...chains.values()]
}

/** The tokens on `chainId`, one per symbol, in `tokenOrder`. */
export const tokensOnChain = (rows, chainId) => {
  const onChain = rows.filter((r) => Number(r.chainId) === Number(chainId))
  return symbolsOf(onChain).map((symbol) => onChain.find((r) => sameSymbol(r, symbol)))
}

/**
 * Every token on `chainId`, contracts sharing a symbol included, in `tokenOrder`
 * (ties keep the rows' order) — the withdraw picker and the wallet's holdings.
 */
export const everyTokenOnChain = (rows, chainId) =>
  rows
    .map((r, index) => ({ r, index }))
    .filter(({ r }) => Number(r.chainId) === Number(chainId))
    .sort((a, b) => tokenOrder(a.r, b.r) || a.index - b.index)
    .map((x) => x.r)

/**
 * The wallet's tokens by what they are worth, as Swap / the Token List order them:
 * largest USD value (`depositUsdValue` of the balance) first. A token without a
 * price comes after every priced one; ties keep the rows' order.
 */
export const byUsdValue = (rows) =>
  rows
    .map((r, index) => {
      const usd = depositUsdValue(r.balance, r)
      return { r, index, usd: usd ? usd.toNumber() : null }
    })
    .sort((a, b) => (a.usd === null || b.usd === null ? (a.usd === null) - (b.usd === null) : b.usd - a.usd) || a.index - b.index)
    .map((x) => x.r)

/** The source a picker starts on: the first token (`tokenOrder`) on its first chain. */
export const firstSource = (rows) => {
  const symbol = symbolsOf(rows)[0]
  return rows.find((r) => sameSymbol(r, symbol)) || null
}

/**
 * The source after switching to `chainId`: the same token when that chain has
 * it, otherwise the chain's first token (`tokenOrder`).
 */
export const sourceForChain = (rows, chainId, symbol) => {
  const tokens = tokensOnChain(rows, chainId)
  return tokens.find((r) => sameSymbol(r, symbol)) || tokens[0] || null
}

/** The token a deposit defaults to. */
export const PREFERRED_SYMBOL = 'USDC'

/**
 * The source a deposit picker starts on: the chat's active chain first, USDC
 * first — USDC on that chain, else the chain's first token (native, then
 * A→Z); a chain with nothing to deposit gives way to USDC on the first chain
 * that has it, then to `firstSource`.
 */
export const preferredSource = (rows, activeChainId) => {
  if (activeChainId != null && rows.some((r) => Number(r.chainId) === Number(activeChainId))) {
    return sourceForChain(rows, activeChainId, PREFERRED_SYMBOL)
  }
  return rows.find((r) => sameSymbol(r, PREFERRED_SYMBOL)) || firstSource(rows)
}
