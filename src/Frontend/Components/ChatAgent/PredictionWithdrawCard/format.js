// Pure helpers of the withdraw card and drawer (unit-tested in
// PredictionShared/__tests__/withdraw.test.js).
import BigNumber from 'bignumber.js'

import { formatUsd } from '../PredictionShared/format'

export const POLYGONSCAN_TX = 'https://polygonscan.com/tx/'

/** One destination, identified across remounts (persisted with the withdrawal). */
export const destinationKey = (destination) =>
  `${destination?.chainId}:${String(destination?.tokenAddress || '').toLowerCase()}`

/** 0x1234…abcd */
export const formatAddress = (address) => {
  const text = String(address || '')
  return /^0x[0-9a-fA-F]{40}$/.test(text) ? `${text.slice(0, 6)}…${text.slice(-4)}` : text
}

/**
 * True when `amount` (pUSD as typed, ≈ USD) is below the destination's bridge
 * minimum (`minUsd`, its `minCheckoutUsd` — the same floor as a deposit):
 * the bridge would not deliver it. No minimum listed (0 / missing) → false.
 */
export const isBelowWithdrawMinimum = (amount, minUsd) => {
  const want = Number.parseFloat(amount)
  return Number.isFinite(want) && want > 0 && minUsd > 0 && want < minUsd
}

/** The quoted token amount (`estOutputBaseUnit` at the destination's `decimals`) as a decimal string, or null. */
export const quotedTokenAmount = (baseUnit, decimals) => {
  const units = BigNumber(baseUnit)
  if (!units.isFinite() || !Number.isInteger(decimals)) return null
  return units.shiftedBy(-decimals).toFixed()
}

/** A token amount, cut (never rounded up) to 6 decimals: "0.005412725765" → "0.005412", "75.066993" → "75.066993". */
export const formatTokenAmount = (value) => {
  const bn = BigNumber(value)
  return bn.isFinite() ? bn.decimalPlaces(6, BigNumber.ROUND_DOWN).toFormat() : '—'
}

/**
 * What the quote says arrives, the same for every token: its amount and USD
 * value ("≈ 9.97 USDC ($9.97)", "≈ 0.005412 ETH ($9.89)"); only the USD when
 * the quote has no token amount.
 */
export const receiveText = (destination, quote) => {
  if (!destination || !quote) return ''
  const amount = quotedTokenAmount(quote.estOutputBaseUnit, destination.decimals)
  if (amount === null) return `≈ ${formatUsd(quote.estOutputUsd)} ${destination.symbol}`
  return `≈ ${formatTokenAmount(amount)} ${destination.symbol} (${formatUsd(quote.estOutputUsd)})`
}

/**
 * What `bridgeStatus.useBridgeTransfer` needs to follow a sent withdrawal: its
 * destination chain and the pUSD base units sent (the core's `amountBaseUnit`;
 * a card saved before it was kept → the typed amount × 1e6). null without a chain.
 */
export const withdrawalTracking = (sent) => {
  const toChainId = sent?.destination?.chainId
  if (toChainId == null || toChainId === '') return null
  const typed = BigNumber(sent?.amount)
  const amountBaseUnit = sent?.amountBaseUnit
    ? String(sent.amountBaseUnit)
    : typed.isFinite() && typed.gt(0) ? typed.shiftedBy(6).integerValue(BigNumber.ROUND_DOWN).toFixed() : null
  return { toChainId: String(toChainId), amountBaseUnit }
}

/** The bridge's estimated time, in whole minutes — never "0 min". */
export const minutesOf = (ms) => Math.max(1, Math.ceil((Number(ms) || 0) / 60000))
