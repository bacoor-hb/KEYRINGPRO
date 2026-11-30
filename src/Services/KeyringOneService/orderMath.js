import BigNumber from 'bignumber.js'

// Uniswap v4 tick math for KEYRING ONE limit orders.
// An order is a one-tick-spacing range [tickLower, tickLower + tickSpacing] holding
// `liquidity`: what it sells and what it buys at the limit follow from those numbers
// alone, so a listed order needs no RPC call.

const MIN_TICK = -887272
const MAX_TICK = 887272

const ZERO = BigInt(0)
const ONE = BigInt(1)
const Q32 = ONE << BigInt(32)
const Q96 = ONE << BigInt(96)
const MAX_UINT256 = (ONE << BigInt(256)) - ONE

const SQRT_RATIO_MULTIPLIERS = [
  ['0x2', '0xfff97272373d413259a46990580e213a'],
  ['0x4', '0xfff2e50f5f656932ef12357cf3c7fdcc'],
  ['0x8', '0xffe5caca7e10e4e61c3624eaa0941cd0'],
  ['0x10', '0xffcb9843d60f6159c9db58835c926644'],
  ['0x20', '0xff973b41fa98c081472e6896dfb254c0'],
  ['0x40', '0xff2ea16466c96a3843ec78b326b52861'],
  ['0x80', '0xfe5dee046a99a2a811c461f1969c3053'],
  ['0x100', '0xfcbe86c7900a88aedcffc83b479aa3a4'],
  ['0x200', '0xf987a7253ac413176f2b074cf7815e54'],
  ['0x400', '0xf3392b0822b70005940c7a398e4b70f3'],
  ['0x800', '0xe7159475a2c29b7443b29c7fa6e889d9'],
  ['0x1000', '0xd097f3bdfd2022b8845ad8f792aa5825'],
  ['0x2000', '0xa9f746462d870fdf8a65dc1f90e061e5'],
  ['0x4000', '0x70d869a156d2a1b890bb3df62baf32f7'],
  ['0x8000', '0x31be135f97d08fd981231505542fcfa6'],
  ['0x10000', '0x9aa508b5b7a84e1c677de54f3e99bc9'],
  ['0x20000', '0x5d6af8dedb81196699c329225ee604'],
  ['0x40000', '0x2216e584f5fa1ea926041bedfe98'],
  ['0x80000', '0x48a170391f7dc42444e8fa2']
].map(([bit, multiplier]) => [BigInt(bit), BigInt(multiplier)])

/** sqrt(1.0001^tick) as a Q64.96 number (Uniswap TickMath). */
export const getSqrtRatioAtTick = (tick) => {
  if (!Number.isInteger(tick) || tick < MIN_TICK || tick > MAX_TICK) throw new Error(`tick ${tick} out of range`)
  const absTick = BigInt(Math.abs(tick))

  let ratio = (absTick & ONE) !== ZERO ? BigInt('0xfffcb933bd6fad37aa2d162d1a594001') : ONE << BigInt(128)
  SQRT_RATIO_MULTIPLIERS.forEach(([bit, multiplier]) => {
    if ((absTick & bit) !== ZERO) ratio = (ratio * multiplier) >> BigInt(128)
  })
  if (tick > 0) ratio = MAX_UINT256 / ratio

  return (ratio >> BigInt(32)) + (ratio % Q32 === ZERO ? ZERO : ONE)
}

const sortRatios = (sqrtA, sqrtB) => (sqrtA > sqrtB ? [sqrtB, sqrtA] : [sqrtA, sqrtB])

export const getAmount0Delta = (sqrtA, sqrtB, liquidity, roundUp = false) => {
  const [lower, upper] = sortRatios(sqrtA, sqrtB)
  const numerator1 = liquidity << BigInt(96)
  const numerator2 = upper - lower
  if (roundUp) {
    const inner = (numerator1 * numerator2 + upper - ONE) / upper
    return (inner + lower - ONE) / lower
  }
  return (numerator1 * numerator2) / upper / lower
}

export const getAmount1Delta = (sqrtA, sqrtB, liquidity, roundUp = false) => {
  const [lower, upper] = sortRatios(sqrtA, sqrtB)
  const product = liquidity * (upper - lower)
  return roundUp ? (product + Q96 - ONE) / Q96 : product / Q96
}

const toDecimal = (units, decimals) => new BigNumber(units.toString()).shiftedBy(-Number(decimals || 0))

/**
 * Terms of one limit order, in token units (bigint).
 * @param {object} params
 * @param {number} params.tickLower
 * @param {number} params.tickSpacing
 * @param {boolean} params.zeroForOne - true = sells token0 for token1
 * @param {string|bigint} params.liquidity
 * @returns {{ amountSell: bigint, amountPaid: bigint, minAmountOut: bigint }}
 *   amountPaid = what the wallet paid (v4 rounds the mint cost up), minAmountOut = what
 *   the order buys once fully filled
 */
export const getOrderAmounts = ({ tickLower, tickSpacing, zeroForOne, liquidity }) => {
  const tick = Number(tickLower)
  const L = BigInt(liquidity)
  const sqrtA = getSqrtRatioAtTick(tick)
  const sqrtB = getSqrtRatioAtTick(tick + Number(tickSpacing))

  const full0 = getAmount0Delta(sqrtA, sqrtB, L)
  const full1 = getAmount1Delta(sqrtA, sqrtB, L)
  return zeroForOne
    ? { amountSell: full0, amountPaid: getAmount0Delta(sqrtA, sqrtB, L, true), minAmountOut: full1 }
    : { amountSell: full1, amountPaid: getAmount1Delta(sqrtA, sqrtB, L, true), minAmountOut: full0 }
}

/**
 * Human-readable amounts and price of an order, as the KEYRING ONE web shows them.
 * @param {object} params
 * @param {{ decimals: number }} params.sellToken
 * @param {{ decimals: number }} params.buyToken
 * @param {bigint} params.amountSell
 * @param {bigint} params.amountPaid
 * @param {bigint} params.minAmountOut
 * @param {boolean} params.isSellBase - the order sells the pair's base token
 * @returns {{ sellAmount: string, buyAmount: string, limitPrice: ?string }}
 *   buyAmount = what the order buys at its limit (a filled order receives this amount);
 *   limitPrice = quote per base (the quote token is a USD stablecoin)
 */
export const formatOrderAmounts = ({ sellToken, buyToken, amountSell, amountPaid, minAmountOut, isSellBase }) => {
  const sell = toDecimal(amountSell, sellToken.decimals)
  const out = toDecimal(minAmountOut, buyToken.decimals)

  // Buy per sell at the limit; the web shows it per base token.
  let limitPrice = null
  if (sell.gt(0) && out.gt(0)) {
    const price = out.div(sell)
    limitPrice = (isSellBase ? price : new BigNumber(1).div(price)).toFixed()
  }

  return {
    // The paid amount can sit a few wei under the typed one (0.0999… for 0.1): round, not cut.
    sellAmount: toDecimal(amountPaid, sellToken.decimals).decimalPlaces(6, BigNumber.ROUND_HALF_UP).toFixed(),
    buyAmount: out.decimalPlaces(6, BigNumber.ROUND_DOWN).toFixed(),
    limitPrice
  }
}
