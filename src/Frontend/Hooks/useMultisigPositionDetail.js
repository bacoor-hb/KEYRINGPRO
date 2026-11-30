import { useMemo } from 'react'
import { useQuery } from 'react-query'
import { stringify } from 'query-string'
import BigNumber from 'bignumber.js'
import BaseAPI from 'controller/API/BaseAPI'
import { STATUS_RANGE } from 'common/constants/app'
import { buildPositionKey, useLiquidityPositionData, writeLiquidityPositionData } from 'frontend/Hooks/useLiquidityData'
import { getMultisigBaseUrl, MULTISIG_LP_PROTOCOL } from 'frontend/Hooks/useMultisigLiquidity'

// Detail-drawer data for one multisig position: the liquidity chart, then the range info.
// Both are saved per position in liquidityDataRedux (slices `lpChart` / `lpInfo`), so
// reopening a position paints its last data immediately — same as the legacy detail.

const CONST_MAX_TICK = 887272
const CONST_MIN_TICK = -887272

const getMultisigLpChart = async ({ queryKey }) => {
  const [, chainId, tokenId, protocol] = queryKey
  const baseUrl = getMultisigBaseUrl()
  if (!baseUrl) return null

  const res = await BaseAPI.getData(`${baseUrl}/uniswap/positions/lp-chart?${stringify({ chainId, tokenId, protocol })}`, null, true)
  // null (not []) on failure so the hook falls back to the saved chart and the writer
  // skips it — a bad response never replaces a good saved chart.
  if (res?.statusCode !== 200 || !Array.isArray(res?.data)) return null

  // Oldest → newest, so the first point is the chart's start value.
  return [...res.data].sort((a, b) => new Date(a?.createdAt) - new Date(b?.createdAt))
}

export const useGetMultisigLpChart = (item) => {
  const { chainId, tokenId, owner } = item || {}
  const protocol = item?.protocol || MULTISIG_LP_PROTOCOL
  const owners = useMemo(() => [owner], [owner])
  const positionKey = buildPositionKey(chainId, tokenId)
  const persisted = useLiquidityPositionData(owners, positionKey, 'lpChart')
  const isQueryEnabled = !!chainId && !!tokenId

  const { data, isLoading, isFetched } = useQuery(['getMultisigLpChart', chainId, tokenId, protocol], getMultisigLpChart, {
    enabled: isQueryEnabled,
    keepPreviousData: true,
    onSuccess: (value) => writeLiquidityPositionData(owners, positionKey, 'lpChart', value)
  })

  const source = data ?? persisted
  const values = useMemo(() => (source || [])
    .map((point) => Number(point?.fiatAmountLiquidity))
    .filter((value) => Number.isFinite(value))
    .map((value) => Number(value.toFixed(4))), [source])

  return {
    isLoading: isQueryEnabled && isLoading && source == null,
    // True once the first request has finished (either way) — gates the info request.
    // Also true when there's nothing to request, so the info request never waits forever.
    isFetched: !isQueryEnabled || isFetched,
    data: values
  }
}

// Same derivation as the legacy useGetPositionLiquidityInfo, except tickSpacing: a V4
// position's `id` is a pool key, not a pool contract, so it can't be read on-chain the
// legacy way. It's taken from the response instead, and without it the full-range
// check is skipped (the position is then reported as in / out of range).
const formatPositionInfo = (data) => {
  const token0OriginalPercentage = data?.token0OriginalPercentage ? BigNumber(data.token0OriginalPercentage.toString()) : null
  const token0Percentage = BigNumber(data?.token0Percentage?.toString())
  const token1Percentage = BigNumber(data?.token1Percentage?.toString())
  const tickLower = BigNumber(data?.tickLower?.toString())
  const tickUpper = BigNumber(data?.tickUpper?.toString())
  const tickSpacing = Number(data?.tickSpacing)

  let rangeStatus = data?.rangeStatus
  if (!rangeStatus) {
    const isFullRange = tickSpacing > 0 &&
      tickLower.eq(Math.ceil(CONST_MIN_TICK / tickSpacing) * tickSpacing) &&
      tickUpper.eq(Math.floor(CONST_MAX_TICK / tickSpacing) * tickSpacing)
    if (isFullRange) {
      rangeStatus = STATUS_RANGE.FULL_RANGE
    } else if (token0Percentage.eq(0) || token1Percentage.eq(0)) {
      rangeStatus = STATUS_RANGE.OUT_RANGE
    } else {
      rangeStatus = STATUS_RANGE.IN_RANGE
    }
  }

  const clampPercent = (value) => Math.min(Math.max(value, 0), 100)
  const currentTick = data?.tick?.currentTick
  const percentMinTick = clampPercent((data?.tick?.minTick - currentTick) * 100 / data?.tick?.minTick)
  const percentMaxTick = clampPercent((currentTick - data?.tick?.maxTick) * 100 / data?.tick?.maxTick)

  return {
    ...data,
    rangeStatus,
    percentMinTick,
    percentMaxTick,
    token0Percentage: token0Percentage.decimalPlaces(2).toNumber(),
    token1Percentage: BigNumber(100).minus(token0Percentage.decimalPlaces(2)).toNumber(),
    token0OriginalPercentage: token0OriginalPercentage ? token0OriginalPercentage.decimalPlaces(2).toNumber() : null
  }
}

const getMultisigPositionInfo = async ({ queryKey }) => {
  const [, chainId, tokenId, protocol] = queryKey
  const baseUrl = getMultisigBaseUrl()
  if (!baseUrl) return null

  const res = await BaseAPI.getData(`${baseUrl}/uniswap/positions/tick-detail?${stringify({ chainId, tokenId, protocol })}`, null, true)
  // On failure → null, and the drawer simply shows no range section. null also keeps
  // any saved info in place on a failed request.
  if (res?.statusCode !== 200 || !res?.data) return null
  return formatPositionInfo(res.data)
}

export const useGetMultisigPositionInfo = (item, options = {}) => {
  const { enabled = true } = options
  const { chainId, owner, tokenId } = item || {}
  const protocol = item?.protocol || MULTISIG_LP_PROTOCOL
  const owners = useMemo(() => [owner], [owner])
  const positionKey = buildPositionKey(chainId, tokenId)
  const persisted = useLiquidityPositionData(owners, positionKey, 'lpInfo')
  // owner isn't sent to the endpoint, but the result is saved under it.
  const canQuery = !!chainId && !!owner && !!tokenId
  const isQueryEnabled = enabled && canQuery

  const { data, isLoading, isFetched } = useQuery(['getMultisigPositionInfo', chainId, tokenId, protocol], getMultisigPositionInfo, {
    enabled: isQueryEnabled,
    keepPreviousData: true,
    onSuccess: (value) => writeLiquidityPositionData(owners, positionKey, 'lpInfo', value)
  })

  const source = data ?? persisted

  return {
    isLoading: isQueryEnabled && isLoading && source == null,
    // Nothing more is coming: info is in hand, the request finished, or it can't be made.
    // Lets the drawer hold one loader across chart → info instead of flashing between them.
    isSettled: source != null || isFetched || !canQuery,
    data: source || {}
  }
}
