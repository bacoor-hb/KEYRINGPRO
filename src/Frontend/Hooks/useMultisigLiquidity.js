import { useQuery } from 'react-query'
import { stringify } from 'query-string'
import BaseAPI from 'controller/API/BaseAPI'
import settings from 'controller/settings'
import { CHAINS_SUPPORT_LIQUIDITY_POOL_UNISWAP, typeLiquidityPool } from 'common/constants/chain'
import { useLiquidityData, writeLiquidityData } from 'frontend/Hooks/useLiquidityData'

// Multisig liquidity flow. A registered address that the multisig backend knows as a
// multisig contract skips the legacy pool backend entirely (no add-member / remove-member)
// and reads its positions from the multisig backend instead. The legacy flow is untouched
// for every other address.
//
// Saved under the registered address in liquidityDataRedux, next to the legacy slices:
//   multisig       → the exists-check result; its presence is what marks the address as multisig
//   multisigPools  → the normalized positions (see normalizeMultisigPosition)

export const QUERY_KEY = 'getMultisigPositions'

// Positions from this backend are Uniswap V4. Used whenever a position doesn't state its own.
export const MULTISIG_LP_PROTOCOL = 'v4'

export const getMultisigBaseUrl = () => settings().server.apiMultisigPool

// Ask the backend whether `address` is a known multisig contract (on any chain — the
// endpoint takes no chainId). Returns null when it isn't a multisig, or when the request
// fails — either way the caller falls back to the legacy flow.
export const checkMultisigContract = async (address) => {
  const baseUrl = getMultisigBaseUrl()
  if (!baseUrl || !address) return null

  // BaseAPI resolves to null on network errors / timeouts, and to the JSON body for any
  // status on a custom link, so a 404 ("not found") lands here as data: null.
  const res = await BaseAPI.getData(`${baseUrl}/multisig-contract/exists/${address}`, null, true)
  if (res?.statusCode !== 200 || !res?.data) return null

  // One entry per chain the contract is deployed on: [{ chainId, contractAddress }, ...].
  // An empty list means not a multisig. (A single object is accepted too.)
  const deployments = (Array.isArray(res.data) ? res.data : [res.data])
    .filter((item) => item?.contractAddress)
  if (deployments.length === 0) return null

  return {
    contractAddress: deployments[0].contractAddress,
    chainIds: deployments.map((item) => toNumber(item.chainId)).filter((chainId) => chainId != null)
  }
}

const toNumber = (value) => {
  if (value == null || value === '') return undefined
  const number = Number(value)
  return Number.isFinite(number) ? number : undefined
}

// Map a multisig-backend position onto the field names the legacy pool list reads
// (PoolList / Overview / useLiquidityTotalUSD), so those components render it unchanged.
//
// The multisig backend doesn't return `_id` or `type`:
//   - _id: chainId + tokenId (unique per position NFT; also the key Hide/Show stores)
//
// Every other field (fiatAmountYesterdayProfit, isCollected, earning, …) comes straight
// from `/uniswap/positions/app-keyring` — never derived. Per the pool-list spec, a missing
// `positionAprLast24h` or `unclaimedToken{0,1}Last24hProfit` shows '-'. Do NOT fall back
// to `totalUnclaimedToken*Last24hProfit`: it isn't a 24h figure (e.g. it reports profit
// for out-of-range positions whose unclaimed fees haven't moved).
export const normalizeMultisigPosition = (raw) => {
  const chainId = Number(raw?.chainId)

  return {
    ...raw,
    _id: raw?._id || `${chainId}_${raw?.tokenId}`,
    chainId,
    type: raw?.type || typeLiquidityPool.uniswap,
    protocol: raw?.protocol || MULTISIG_LP_PROTOCOL
  }
}

const getMultisigPositions = async ({ queryKey }) => {
  const addresses = queryKey[1]
  const baseUrl = getMultisigBaseUrl()
  if (!baseUrl) throw new Error('Multisig pool API is not configured')

  const res = await BaseAPI.getData(`${baseUrl}/uniswap/positions/app-keyring?${stringify({ owner: addresses[0] })}`, null, true)

  // Same rule as the legacy list: anything but a clean 200 throws, so react-query keeps its
  // last good result and the Redux copy still backs the render.
  if (res?.statusCode !== 200) throw new Error('Failed to load multisig positions')

  const pools = (res?.data ?? [])
    .filter((lq) => !lq?.deleted)
    .filter((lq) => !(lq?.token0Price === 0 && lq?.token1Price === 0 && lq?.fiatAmountLiquidity === 0))
    .filter((lq) => CHAINS_SUPPORT_LIQUIDITY_POOL_UNISWAP.includes(Number(lq?.chainId)))
    .map(normalizeMultisigPosition)

  writeLiquidityData(addresses, 'multisigPools', pools)
  return pools
}

// Whether the registered address went through the multisig flow.
export const useIsMultisigLiquidity = (addresses) => !!useLiquidityData(addresses, 'multisig')

// Same return shape as useGetListPoolLiquidity, so callers can swap one for the other.
const useGetMultisigPositions = (addresses, options = {}) => {
  const { enabled = true } = options
  const persisted = useLiquidityData(addresses, 'multisigPools')
  const isQueryEnabled = enabled && addresses?.length > 0

  const { data, isLoading, isFetching, refetch } = useQuery(
    [QUERY_KEY, addresses],
    getMultisigPositions,
    {
      enabled: isQueryEnabled,
      keepPreviousData: false
    }
  )

  const source = data ?? persisted

  return {
    isLoading: isQueryEnabled && isLoading && source == null,
    isFetching,
    refetch,
    data: source?.length > 0 ? source : []
  }
}

export default useGetMultisigPositions
