import { parseAbiItem } from 'viem'
import ViemWeb3 from 'src/Web3/ViemWeb3'

// The bridge's `/status` gives no usable hash of a withdrawal's payout (its `txHash`
// exists on no chain — see bridgeStatus `pickWithdrawal`). The payout is an ERC-20
// Transfer to the recipient on the destination chain, so it is found there: the
// earliest one from shortly before the send whose amount is near the quote.

const TRANSFER = parseAbiItem('event Transfer(address indexed from, address indexed to, uint256 value)')
const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'
const NATIVE_PLACEHOLDER = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee'
// `sentAt` is taken once the relayer confirmed the pUSD send; the solver can pay
// out before that (seen: 13 s after the Polygon tx was mined).
const BEFORE_SENT_MS = 2 * 60 * 1000
// Blocks per eth_getLogs (paid RPCs cap the range), and how many ranges at most.
const RANGE = 5000n
const MAX_RANGES = 10
// Blocks sampled to measure the chain's block time (Base ≈ 0.2 s, Ethereum 12 s).
const SAMPLE = 1000n

/**
 * The payout among Transfer logs (block order): the first whose amount is within
 * 0.5×–1.5× of the quoted output — dust sent to the wallet (address poisoning,
 * 10 or 30 units) and unrelated large transfers are skipped. No quote → none
 * (any transfer could be taken for it).
 */
export const pickDeliveryLog = (logs, expectedBaseUnit) => {
  let expected
  try {
    expected = BigInt(expectedBaseUnit)
  } catch (e) {
    return null
  }
  if (!(expected > 0n) || !Array.isArray(logs)) return null
  const low = expected / 2n
  const high = expected + expected / 2n
  return logs.find((log) => {
    const value = log?.args?.value
    return typeof value === 'bigint' && value >= low && value <= high
  }) || null
}

/**
 * The destination-chain hash of a delivered withdrawal, or null (native coin —
 * a value transfer leaves no log —, no RPC for the chain, nothing matching).
 * `{ chainId, tokenAddress, recipient, sentAt, expectedBaseUnit }`.
 */
export const findDeliveryTx = async ({ chainId, tokenAddress, recipient, sentAt, expectedBaseUnit }) => {
  const token = String(tokenAddress || '').toLowerCase()
  const id = Number(chainId)
  if (!token || token === ZERO_ADDRESS || token === NATIVE_PLACEHOLDER) return null
  if (!recipient || !sentAt || !Number.isFinite(id)) return null
  // The app's RPC list for the chain (paid Quicknode first, then backups), with fallback.
  if (!ViemWeb3.getListRpc(id).length) return null
  const client = ViemWeb3.getPublicClient(id)
  const latest = await client.getBlock()
  const sample = await client.getBlock({ blockNumber: latest.number > SAMPLE ? latest.number - SAMPLE : 0n })
  const spanBlocks = Number(latest.number - sample.number)
  const blockTime = spanBlocks > 0 ? Number(latest.timestamp - sample.timestamp) / spanBlocks : 0
  const startSec = (sentAt - BEFORE_SENT_MS) / 1000
  const back = blockTime > 0 ? Math.ceil(Math.max(0, Number(latest.timestamp) - startSec) / blockTime * 1.1) : Number(RANGE)
  let from = latest.number > BigInt(back) ? latest.number - BigInt(back) : 0n

  for (let i = 0; i < MAX_RANGES && from <= latest.number; i++) {
    const to = from + RANGE - 1n < latest.number ? from + RANGE - 1n : latest.number
    const logs = await client.getLogs({ address: tokenAddress, event: TRANSFER, args: { to: recipient }, fromBlock: from, toBlock: to })
    const hit = pickDeliveryLog(logs, expectedBaseUnit)
    if (hit) return hit.transactionHash
    from = to + 1n
  }
  return null
}
