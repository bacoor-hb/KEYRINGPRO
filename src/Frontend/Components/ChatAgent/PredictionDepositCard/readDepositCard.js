import { PolymarketService, evmDepositAssets, findWalletDepositOptions } from 'keyring-agent-core'

import { sendableOptions } from './depositOptions'
import { readWalletOptions } from './walletOptions'
import { keyringChainRows, readBridgeChains } from '../PredictionShared/keyringChains'

let service = null
const polymarket = () => {
  if (!service) service = new PolymarketService()
  return service
}

/**
 * What the deposit drawer needs, read on the device — the same reads the
 * open-prediction-deposit tool makes for its card: the account's EVM bridge
 * deposit address, the bridge-supported tokens `owner` holds on the bridge's chains (those
 * the app can send — from the Token List's balances, see walletOptions), and
 * every EVM asset the bridge accepts — on the Keyring API's chains only. For opening the
 * drawer straight from another one (the trade drawer's "Deposit"), with no
 * chat turn in between.
 *
 * `wallet` is the Polymarket account wallet (already set up), `owner` the
 * signer. Throws when a read fails.
 */
export async function readDepositCard ({ wallet, owner, prefillAmount = null }) {
  const [assets, addresses, chains] = await Promise.all([
    polymarket().getBridgeAssets(),
    polymarket().getDepositAddresses(wallet),
    readBridgeChains()
  ])
  // Only the chains on the Keyring chain API (the bridge also lists non-EVM ids of its own).
  const evmAssets = keyringChainRows(evmDepositAssets(assets), chains)
  // The wallet as the Token List shows it; read on chain only when it has never synced.
  const options = readWalletOptions(owner, evmAssets) ?? sendableOptions(await findWalletDepositOptions(owner, assets))
  return {
    wallet,
    owner,
    depositAddress: addresses.evm,
    options: keyringChainRows(options, chains),
    assets: evmAssets,
    prefillAmount
  }
}
