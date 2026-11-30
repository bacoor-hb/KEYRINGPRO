import {
  ORDER_INPUT_ERROR,
  POSITION_DUST_SHARES,
  PolymarketService,
  TRADE_ERROR,
  fetchOnboardingSnapshot,
  placePredictionOrder
} from 'keyring-agent-core'
import { resolvePrivateKey } from 'frontend/Hooks/useSendTx'
import { getPolymarketBuilderCredentials } from 'frontend/Services/keyringAgent'
import {
  SetupUnavailableError,
  createSignerBridge,
  loadCredentials,
  saveCredentials
} from '../PredictionSetupCard/setupAccount'
import { readClosedMarket } from './marketResult'

// The trade drawer's non-visual half: is the account ready to trade, what it
// holds, and placing the order. One NFC tap per order — the signer bridge reads
// the key at the first signature the order needs (ClobAuth too, on a device
// without saved credentials) and drops it when the call ends.

/** Positions read to find what a SELL can sell. */
const POSITIONS_LIMIT = 100

let service = null
const polymarket = () => {
  if (!service) service = new PolymarketService()
  return service
}

/**
 * Where `signer` stands: its Polymarket account wallet and whether it can trade
 * (deployed and approved). Trading credentials are not required — the order
 * creates them in the same tap when this device has none.
 */
export const readTradingAccount = async (signer) => {
  const { account, approvals } = await fetchOnboardingSnapshot(signer, polymarket())
  return {
    wallet: account.address,
    kind: account.kind,
    deployed: account.deployed === true,
    approved: approvals?.isFullyApproved === true,
    ready: account.kind !== 'profile' && account.deployed && approvals?.isFullyApproved === true
  }
}

/**
 * A market's position system, taker fee and status by condition id — for a
 * drawer opened from a position, whose market carries only its token. Null
 * when unknown (the drawer then quotes fee-free on v1).
 *
 * The core reads open markets only (Gamma leaves closed ones out), so a market
 * it does not find is looked up again among the closed ones: `{ open: false,
 * winnerIndex, … }` (readClosedMarket) — the drawer then shows its result.
 */
export const readMarketTradeInfo = async (conditionId) => {
  if (!conditionId) return null
  try {
    const info = await polymarket().getMarketTradeInfo(conditionId)
    if (info) return info
  } catch (e) {
    return null
  }
  try {
    const closed = await readClosedMarket(conditionId)
    // Gamma's closed row is not read for its version: v1 here is assumed, not known.
    return closed ? { ...closed, protocol: 'v1', protocolAssumed: true, fee: null, outcomes: null } : null
  } catch (e) {
    return null
  }
}

/** Shares of each of `tokenIds` from the Data API's positions — read fresh, past the core's 10 s cache. */
const sharesFromPositions = async (wallet, tokenIds) => {
  const positions = await polymarket().getPositions(wallet, POSITIONS_LIMIT, { fresh: true })
  const held = {}
  for (const id of tokenIds) held[id] = 0
  for (const p of positions) {
    if (p.asset in held && !p.redeemable) held[p.asset] += p.shares
  }
  return held
}

/** Shares of each v1 outcome token, on-chain (ConditionalTokens); dust — what the core's positions read filters out — counts as none. */
const sharesOnChain = async (wallet, tokenIds) => {
  const balances = await polymarket().getShares(wallet, tokenIds)
  const held = {}
  for (const id of tokenIds) held[id] = balances[id] >= POSITION_DUST_SHARES ? balances[id] : 0
  return held
}

/**
 * The protocol `readHoldings` may rely on: 'v1' / 'v2' when read from the market
 * (the agent's card or Gamma), null when unknown or only assumed (a failed read,
 * a closed market) — an assumed v1 must not send a v2 market's shares on-chain.
 */
export const holdingsProtocol = (tradeInfo) => {
  if (!tradeInfo || tradeInfo.protocolAssumed) return null
  return tradeInfo.protocol === 'v2' ? 'v2' : 'v1'
}

/**
 * Cash (pUSD) and the shares held of each of `tokenIds`.
 *
 * A v1 market's shares are read on-chain (ConditionalTokens): right the moment
 * a fill settles. The Data API's positions are an index of the chain and lag
 * behind it (a share just bought still showed as "Held: 0", so it could not be
 * sold yet). A v2 market (its positions live in the PositionManager), or one
 * whose protocol is not known, reads the Data API; so does a v1 market when
 * the on-chain read fails.
 */
export const readHoldings = async (wallet, tokenIds, protocol = null) => {
  const shares = protocol === 'v1'
    ? sharesOnChain(wallet, tokenIds).catch(() => sharesFromPositions(wallet, tokenIds))
    : sharesFromPositions(wallet, tokenIds)
  const [cash, held] = await Promise.all([polymarket().getCash(wallet), shares])
  return { cash, held }
}

/**
 * Sign and place one market order (see `placePredictionOrder`).
 *
 * `privateKey`: the key the x402 payment for this order was just signed with
 * (`onKey` of runX402Gate), reused so a keycard account taps once for the whole
 * action. The bridge still checks it is `signer`'s; omitted, the key is read here.
 */
export const placeTrade = async ({ signer, wallet, order, nfcProxy, privateKey }) => {
  const builder = getPolymarketBuilderCredentials()
  if (!builder) throw new SetupUnavailableError()
  const credentials = await loadCredentials(signer)
  const bridge = createSignerBridge(signer, () => privateKey || resolvePrivateKey(signer, nfcProxy))
  try {
    return await placePredictionOrder({
      signer: bridge,
      builder,
      wallet,
      credentials,
      onCredentials: (fresh) => saveCredentials(signer, fresh),
      order
    })
  } finally {
    bridge.release()
  }
}

const TRADE_ERROR_KEYS = {
  [TRADE_ERROR.REGION_RESTRICTED]: 'predictionRegionRestricted',
  [TRADE_ERROR.MARKET_CLOSED]: 'predictionClosed',
  [TRADE_ERROR.NOT_FILLED]: 'predictionTradeErrNotFilled',
  [TRADE_ERROR.INSUFFICIENT_BALANCE]: 'insufficientBalance',
  [TRADE_ERROR.NOT_ENOUGH_LIQUIDITY]: 'predictionOrderNotEnoughLiquidity',
  [TRADE_ERROR.TRADING_PAUSED]: 'predictionTradeErrPaused',
  [TRADE_ERROR.BELOW_MIN_SIZE]: 'predictionOrderBelowMinSize',
  [TRADE_ERROR.CLOSE_ONLY]: 'predictionTradeErrCloseOnly',
  [TRADE_ERROR.ACCOUNT_BANNED]: 'predictionTradeErrBanned',
  [TRADE_ERROR.CANCELLED]: 'predictionSetupCancelled'
}

/** The chatAgent.* key explaining why an order failed. */
export const tradeErrorKey = (error) => {
  if (error instanceof SetupUnavailableError) return 'predictionSetupUnavailable'
  return TRADE_ERROR_KEYS[error?.code] || 'txFailedDesc'
}

const INPUT_ERROR_KEYS = {
  [ORDER_INPUT_ERROR.NO_LIQUIDITY]: 'predictionOrderNotEnoughLiquidity',
  [ORDER_INPUT_ERROR.NOT_ENOUGH_LIQUIDITY]: 'predictionOrderNotEnoughLiquidity',
  [ORDER_INPUT_ERROR.BELOW_MINIMUM]: 'predictionOrderBelowMinimum',
  [ORDER_INPUT_ERROR.EXCEEDS_HOLDING]: 'insufficientBalance',
  [ORDER_INPUT_ERROR.TOO_SMALL]: 'predictionOrderTooSmall'
}

/** The chatAgent.* key for an order that cannot be placed as entered, or null ("enter an amount" is not an error). */
export const inputErrorKey = (code) => INPUT_ERROR_KEYS[code] || null

/** A crypto "Up or Down" window's price to beat and, once over, final price (the core's getUpDownPrices). */
export const readUpDownPrices = (upDown) => polymarket().getUpDownPrices(upDown)
