// Display formatting for the prediction-market (Polymarket) chat cards.
//
// Pure functions, no React: every rule here is unit-tested
// (__tests__/format.test.js). Amounts, shares and prices are CUT to the shown
// precision, never rounded up — as the app's MyNumber does (ROUND_DOWN): a
// balance never reads more than is there, and agrees with what Max fills in.
// Cash is shown in full (formatCash). BigNumber, so a float's tail
// (1.005 → 1.00499…) never decides a digit.
import BigNumber from 'bignumber.js'
import moment from 'moment'

const isNum = (value) => typeof value === 'number' && Number.isFinite(value)

/** |value| cut (toward zero) to `digits` decimals, as a BigNumber. */
const cut = (value, digits) => BigNumber(Math.abs(value)).decimalPlaces(digits, BigNumber.ROUND_DOWN)

// "1234567.891" → "1,234,567.89". Hand-rolled rather than Intl: the grouping
// must not depend on the device locale or on Hermes' Intl build.
const groupThousands = (digits) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')

/**
 * A chance in percent, as polymarket.com shows it: whole percents, with the
 * ends that would otherwise round to a misleading 0% / 100% shown as "<1%" /
 * ">99%". `typeof`, not `Number(...)`: a missing chance must read as "—", never
 * as 0%.
 */
export const formatChance = (percent) => {
  if (!isNum(percent)) return '—'
  if (percent <= 0) return '0%'
  if (percent >= 100) return '100%'
  if (percent < 1) return '<1%'
  if (percent > 99) return '>99%'
  return `${Math.round(percent)}%`
}

/** Dollars with cents (cut) and thousands separators: 4090.639 → "$4,090.63", -12.3 → "-$12.30". */
export const formatUsd = (value) => {
  if (!isNum(value)) return '—'
  const [whole, cents] = cut(value, 2).toFixed(2).split('.')
  const zero = whole === '0' && cents === '00'
  return `${value < 0 && !zero ? '-' : ''}$${groupThousands(whole)}.${cents}`
}

/** Added to the bridge's `minCheckoutUsd` (deposit AND withdraw), to absorb price drift ($1 ≈ $0.9996). */
/**
 * A token amount for display, cut (never rounded up): 4 decimals from 1 up, and
 * below 1 enough to keep 4 significant digits (≤ 8 decimals) — so a native
 * coin's small balance reads 0.00003729 ETH, not 0 ETH. "1,234.5678", "0.02679".
 */
export const formatTokenUnits = (value) => {
  const bn = BigNumber(value)
  if (!bn.isFinite()) return '—'
  const abs = bn.abs()
  const dp = abs.gte(1) || abs.isZero() ? 4 : Math.min(8, Math.max(4, -Math.floor(Math.log10(abs.toNumber())) + 3))
  return bn.decimalPlaces(dp, BigNumber.ROUND_DOWN).toFormat()
}

export const BRIDGE_MIN_BUFFER_USD = 1

/**
 * The minimum the app enforces and shows for a bridge asset: its `minCheckoutUsd`
 * + {@link BRIDGE_MIN_BUFFER_USD}. No minimum listed (0 / missing) stays 0.
 */
export const bridgeMinUsd = (minUsd) => (minUsd > 0 ? minUsd + BRIDGE_MIN_BUFFER_USD : 0)

/**
 * Cash (pUSD, 6 decimals) in full — every digit held, never cut or rounded:
 * 4.715 → "$4.715", 12.345678 → "$12.345678", 25 → "$25.00". At least cents.
 */
export const formatCash = (value) => {
  if (!isNum(value)) return '—'
  const [whole, frac = ''] = cut(value, 6).toFixed().split('.')
  return `${value < 0 ? '-' : ''}$${groupThousands(whole)}.${frac.padEnd(2, '0')}`
}

/** Profit / loss with an explicit sign: 12.3 → "+$12.30", -12.3 → "-$12.30", 0 → "$0.00". */
export const formatSignedUsd = (value) => {
  if (!isNum(value)) return '—'
  return value > 0 ? `+${formatUsd(value)}` : formatUsd(value)
}

/** Volumes and liquidity, where cents are noise (cut): 1493878 → "$1.4M", 15400 → "$15.4K", 950.4 → "$950". */
export const formatUsdCompact = (value) => {
  if (!isNum(value)) return '—'
  const abs = Math.abs(value)
  const sign = value < 0 ? '-' : ''
  const scaled = (n, unit) => `${sign}$${cut(n, 1).toFixed()}${unit}`
  if (abs >= 1e9) return scaled(abs / 1e9, 'B')
  if (abs >= 1e6) return scaled(abs / 1e6, 'M')
  if (abs >= 1e3) return scaled(abs / 1e3, 'K')
  return `${sign}$${cut(abs, 0).toFixed()}`
}

/** A percent change with its sign: 12.34 → "+12.3%", -5 → "-5%". */
export const formatSignedPercent = (value) => {
  if (!isNum(value)) return '—'
  const rounded = Math.round(value * 10) / 10
  return `${rounded > 0 ? '+' : ''}${rounded}%`
}

/**
 * A share price (0–1 USD) in cents (cut to a tenth), as polymarket.com prices
 * outcomes: 0.43 → "43¢", 0.435 → "43.5¢", 0.4359 → "43.5¢", 0.004 → "0.4¢".
 */
export const formatCents = (price) => {
  if (!isNum(price)) return '—'
  return `${price < 0 ? '-' : ''}${cut(BigNumber(price).times(100).toNumber(), 1).toFixed()}¢`
}

/** Share counts (cut to 2 decimals): 1234.5 → "1,234.5", 12.345 → "12.34", 7283891.3687 → "7,283,891.36". */
export const formatShares = (value) => {
  if (!isNum(value)) return '—'
  const [whole, frac] = cut(value, 2).toFixed().split('.')
  return `${value < 0 ? '-' : ''}${frac ? `${groupThousands(whole)}.${frac}` : groupThousands(whole)}`
}

/**
 * The 24 h move of an option's chance, in percentage points, with an arrow:
 * 3 → "▲ 3%", -1.25 → "▼ 1.3%". Null for no move or no data — nothing is shown.
 */
export const formatChangePoints = (points) => {
  if (!isNum(points)) return null
  const rounded = Math.round(Math.abs(points) * 10) / 10
  if (rounded === 0) return null
  return `${points > 0 ? '▲' : '▼'} ${rounded}%`
}

/**
 * A local date as MM/DD/YYYY. Within a week the time matters (a game's kick-off,
 * a deadline tonight), so it is added as HH:mm; further out the day is enough.
 * @param {string} iso - ISO date
 * @param {number} [now] - reference time (ms)
 * @returns {string|null} null for a missing / invalid date
 */
export const formatDate = (iso, now = Date.now()) => {
  if (typeof iso !== 'string' || !iso) {
    return null
  }
  const time = Date.parse(iso)
  if (!Number.isFinite(time)) {
    return null
  }
  const soon = Math.abs(time - now) < 7 * 24 * 3600 * 1000
  const format = soon ? 'MM/DD/YYYY HH:mm' : 'MM/DD/YYYY'
  return moment(time).format(format)
}

/** Whether an ISO date is already past. */
export const isPast = (iso, now = Date.now()) => {
  const time = typeof iso === 'string' ? Date.parse(iso) : NaN
  return Number.isFinite(time) && time < now
}

/** "Yes" / "No" outcomes are translated; teams, candidates and rungs are names and stay as given. */
export const outcomeKey = (label) => {
  const normalized = typeof label === 'string' ? label.trim().toLowerCase() : ''
  if (normalized === 'yes') return 'predictionYes'
  if (normalized === 'no') return 'predictionNo'
  return null
}

/** The activity-type label key for an entry; a BUY/SELL trade is labelled by its side. */
export const activityKey = (type, side) => {
  switch (type) {
    case 'TRADE':
      return side === 'SELL' ? 'predictionActivitySold' : 'predictionActivityBought'
    case 'REDEEM':
      return 'predictionActivityClaimed'
    case 'SPLIT':
      return 'predictionActivitySplit'
    case 'MERGE':
      return 'predictionActivityMerged'
    case 'CONVERSION':
      return 'predictionActivityConverted'
    case 'REWARD':
      return 'predictionActivityReward'
    default:
      return null
  }
}

/** Only links to polymarket.com, polygonscan.com and the bridge provider's support are opened from these cards. */
export const isSafeLink = (url) =>
  typeof url === 'string' &&
  (/^https:\/\/(www\.)?(polymarket\.com|polygonscan\.com)\//.test(url) ||
    // The bridge provider's support, where the docs send failed / stuck transfers.
    /^https:\/\/intercom\.help\/funxyz\//.test(url))

/**
 * A filled order as Polymarket's portfolio shows it: what the CLOB matched
 * (`usd` = pUSD spent / received, `shares`), each ROUNDED to the nearest cent /
 * share hundredth, and the fill's average price `usd / shares` in exact decimals
 * rounded to 0.1¢. Not cut down: a real fill of $0.999999 for 1.131215 shares
 * (avg 0.88399994…) is "$1.00 at 88.4¢" — cut, it read "$0.99" and "88.3¢". The taker fee is
 * paid on top and is not in `usd` — as polymarket.com's "Avg" and "Traded".
 */
export const filledFigures = (usd, shares) => {
  const amount = BigNumber(usd)
  const size = BigNumber(shares)
  return {
    usd: amount.isFinite() ? amount.decimalPlaces(2, BigNumber.ROUND_HALF_UP).toNumber() : null,
    shares: size.isFinite() ? size.decimalPlaces(2, BigNumber.ROUND_HALF_UP).toNumber() : null,
    avg: amount.isFinite() && size.gt(0) ? amount.div(size).decimalPlaces(3, BigNumber.ROUND_HALF_UP).toNumber() : null
  }
}

/**
 * `value` rounded to `dp` decimals, half up — as polymarket.com shows a ticket's
 * avg price, shares and "To win" (19.615 → 19.62, not cut to 19.61). Null when
 * it is not a number.
 */
export const roundTo = (value, dp) => {
  const bn = BigNumber(value)
  return bn.isFinite() ? bn.decimalPlaces(dp, BigNumber.ROUND_HALF_UP).toNumber() : null
}
