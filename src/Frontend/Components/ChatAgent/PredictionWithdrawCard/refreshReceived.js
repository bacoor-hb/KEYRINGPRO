import { zeroAddress } from 'viem'
import { refreshAccountTokens } from 'src/Services/TokenListV2'

// Bridge addresses already refreshed: the drawer's timeline and the card both follow
// the same withdrawal, and either can see it complete first — one refresh each.
const refreshed = new Set()

/**
 * Re-read the receiving wallet's balances once a withdrawal is delivered, as Send
 * and the deposit do after their tx (useSendTx `refreshBalanceOnSuccess`), so the
 * Home balance and token list show what arrived without a pull-to-refresh.
 *
 * Only the destination chain, only the destination token (+ the native coin — the
 * same key when the token IS native): `refreshAccountTokens` then takes its targeted
 * RPC path, which sees the bridge's payout at once (Moralis indexes it later).
 * Nothing on Polygon changed for the wallet: the pUSD left the Polymarket account.
 *
 * `sent`: the drawer's withdrawal ({ recipient, bridgeAddress, destination: { chainId,
 * tokenAddress } }). A card saved before these fields existed has no chain → no-op.
 */
export const refreshReceived = (sent) => {
  const chainId = Number(sent?.destination?.chainId)
  const recipient = sent?.recipient
  const key = sent?.bridgeAddress
  if (!recipient || !key || !Number.isFinite(chainId) || refreshed.has(key)) return
  refreshed.add(key)
  const token = String(sent.destination.tokenAddress || zeroAddress).toLowerCase()
  setTimeout(() => refreshAccountTokens(recipient, { chainIds: [chainId], tokenAddress: [...new Set([token, zeroAddress])] }), 1500)
}
