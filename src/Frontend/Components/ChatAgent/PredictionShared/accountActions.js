import {
  PolymarketService,
  REDEEM,
  WITHDRAW,
  fetchOnboardingSnapshot,
  quoteWithdrawal,
  redeemPredictionPositions,
  withdrawFromPolymarket
} from 'keyring-agent-core'
import { resolvePrivateKey } from 'frontend/Hooks/useSendTx'
import { getPolymarketBuilderCredentials } from 'frontend/Services/keyringAgent'
import {
  SetupUnavailableError,
  createSignerBridge,
  loadCredentials,
  saveCredentials
} from '../PredictionSetupCard/setupAccount'

// The account actions run on the device besides trading: claiming a resolved
// market's winnings and withdrawing cash. Like an order, each is ONE signing
// pass — the signer bridge reads the key at the first signature (a keycard is
// scanned once) and drops it when the call ends.

let service = null
const polymarket = () => {
  if (!service) service = new PolymarketService()
  return service
}

/**
 * Run `action` with the signer's bridge, the builder credentials and the saved
 * CLOB credentials (fresh ones are saved as they come back).
 */
const withSigner = async ({ signer, nfcProxy }, action) => {
  const builder = getPolymarketBuilderCredentials()
  if (!builder) throw new SetupUnavailableError()
  const credentials = await loadCredentials(signer)
  const bridge = createSignerBridge(signer, () => resolvePrivateKey(signer, nfcProxy))
  try {
    return await action({
      signer: bridge,
      builder,
      credentials,
      onCredentials: (fresh) => saveCredentials(signer, fresh)
    })
  } finally {
    bridge.release()
  }
}

/** The account wallet `signer` owns, or null (a profile wallet cannot be signed for). */
export const ownedAccountWallet = async (signer) => {
  const { account } = await fetchOnboardingSnapshot(signer, polymarket())
  return account.kind !== 'profile' && account.deployed ? account.address : null
}

/** pUSD cash of an account wallet. */
export const readCash = (wallet) => polymarket().getCash(wallet)

// ---- claim ------------------------------------------------------------------

/** Redeem a resolved market's holding for pUSD. Resolves `{ transactionHash }`. */
export const claimWinnings = ({ signer, wallet, conditionId, nfcProxy }) =>
  withSigner({ signer, nfcProxy }, (auth) => redeemPredictionPositions({ ...auth, wallet, conditionId }))

/** The chatAgent.* key explaining a failed claim. */
export const claimErrorKey = (error) => {
  if (error instanceof SetupUnavailableError) return 'predictionSetupUnavailable'
  switch (error?.code) {
    case REDEEM.ERROR.NOTHING_TO_CLAIM:
      return 'predictionClaimNothing'
    case REDEEM.ERROR.CANCELLED:
      return 'predictionSetupCancelled'
    default:
      return 'txFailedDesc'
  }
}

// ---- withdraw ---------------------------------------------------------------

/**
 * The bridge minimum (`minCheckoutUsd`, USD) of every asset, keyed
 * `chainId:tokenAddress` (lowercased) — the same floor applies to a withdrawal
 * as to a deposit. For destinations from a core that does not carry `minUsd`.
 */
export const readBridgeMinimums = () =>
  Promise.resolve()
    .then(() => polymarket().getBridgeAssets())
    .then((assets) => {
      const out = {}
      ;(assets || []).forEach((a) => {
        if (a?.minUsd > 0) out[`${a.chainId}:${String(a.address || '').toLowerCase()}`] = a.minUsd
      })
      return out
    })

/** Live quote of a withdrawal (`quoteWithdrawal`): what arrives and what the route costs. */
export const quoteWithdraw = ({ amount, destination, recipient }) =>
  quoteWithdrawal({ amount, destination, recipient }, polymarket())

/** Withdraw `amount` pUSD to `recipient` as `destination`. Resolves `{ bridgeAddress, transactionHash }`. */
export const withdrawCash = ({ signer, wallet, amount, destination, recipient, nfcProxy }) =>
  withSigner({ signer, nfcProxy }, (auth) =>
    withdrawFromPolymarket({ ...auth, wallet, amount, destination, recipient, service: polymarket() }))

// The core's code for an amount below the destination's bridge minimum (named
// here too, so a core build without it never matches an error with no code).
const WITHDRAW_BELOW_MINIMUM = WITHDRAW.ERROR.BELOW_MINIMUM || 'below_minimum'

/** The chatAgent.* key explaining a failed withdrawal. */
export const withdrawErrorKey = (error) => {
  if (error instanceof SetupUnavailableError) return 'predictionSetupUnavailable'
  switch (error?.code) {
    case WITHDRAW.ERROR.INVALID_AMOUNT:
      return 'enterAmount'
    case WITHDRAW_BELOW_MINIMUM:
      return 'predictionWithdrawBelowMin'
    case WITHDRAW.ERROR.INSUFFICIENT_BALANCE:
      return 'insufficientBalance'
    case WITHDRAW.ERROR.CANCELLED:
      return 'predictionSetupCancelled'
    default:
      return 'txFailedDesc'
  }
}
