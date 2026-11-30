import { getAddress, isAddress } from 'viem'
import BaseAPI from 'controller/API/BaseAPI'
import ReduxService from 'common/redux'
import { getKeyringOneEnv } from 'common/keyringOneEnv'
import {
  KEYRING_ONE_API_ORDER_STATUS,
  KEYRING_ONE_DEVICE_STATUS,
  KEYRING_ONE_ORDER_SIDE,
  KEYRING_ONE_ORDER_STATUS
} from 'common/constants/keyringOne'
import { getKeyringOneQuoteSymbols, getKeyringOneQuoteTokens } from 'common/keyringOneQuote'
import { formatOrderAmounts, getOrderAmounts } from './orderMath'

// KEYRING ONE API used by the app, on the backend of the current environment
// (production, or the test backend in developer mode — see common/keyringOneEnv).

const REQUEST_TIMEOUT_MS = 15000
const ORDER_PAGE_SIZE = 50
const POOL_PAGE_SIZE = 1000
// Safety stop for paging (= 2000 orders per chain).
const MAX_PAGES = 40
const POOLS_TTL_MS = 10 * 60 * 1000

const lower = (value) => String(value || '').toLowerCase()

// Repeated keys for list values (`status=FILL&status=PLACE`), as the API expects.
const toQueryString = (query = {}) => Object.entries(query)
  .flatMap(([key, value]) => (Array.isArray(value) ? value : [value])
    .filter((item) => item !== undefined && item !== null && item !== '')
    .map((item) => `${encodeURIComponent(key)}=${encodeURIComponent(String(item))}`))
  .join('&')

/**
 * @param {string} path
 * @param {object} [options]
 * @param {string} [options.apiUrl] - backend to call; defaults to the current environment
 * @returns {Promise<{ status: number, body: object|null }>}
 */
const request = async (path, { method = 'GET', query, body, apiUrl = getKeyringOneEnv().apiUrl } = {}) => {
  if (!apiUrl) throw new Error('KEYRING ONE API URL is not configured')

  const search = query ? toQueryString(query) : ''
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const res = await fetch(`${apiUrl}${path}${search ? `?${search}` : ''}`, {
      method,
      headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal
    })
    const json = await res.json().catch(() => null)
    return { status: res.status, body: json }
  } finally {
    clearTimeout(timer)
  }
}

const isSuccess = ({ status, body }) => status >= 200 && status < 300 && (!body?.statusCode || (body.statusCode >= 200 && body.statusCode < 300))

const DEVICE_STATUSES = Object.values(KEYRING_ONE_DEVICE_STATUS)

/**
 * Registration of `address` for KEYRING ONE trade notifications, seen from this device
 * (`GET /firebase/validate` → `data`, the status string).
 * @param {string} address
 * @param {string} token - this device's FCM token
 * @returns {Promise<string>} a KEYRING_ONE_DEVICE_STATUS value; throws on network / server
 *   error or an unknown answer (never guessed as registered)
 */
export const getKeyringOneNotificationStatus = async (address, token) => {
  const res = await request('/firebase/validate', { query: { address: lower(address), token } })
  const status = res.body?.data
  if (!isSuccess(res) || !DEVICE_STATUSES.includes(status)) {
    throw new Error(`KEYRING ONE status check failed (${res.status})`)
  }
  return status
}

/**
 * Nonce for a connect message of `address` (`GET /auth/sign`, the web's login nonce).
 * @param {string} address
 * @returns {Promise<string>} throws when the backend gives none
 */
export const getKeyringOneNonce = async (address) => {
  const res = await request('/auth/sign', { query: { address: getAddress(address) } })
  const nonce = res.body?.data?.nonce
  if (!isSuccess(res) || !nonce) throw new Error(`KEYRING ONE nonce failed (${res.status})`)
  return nonce
}

/**
 * Register this device for the trade notifications of the address in `message`.
 * `POST /firebase/subscribe` — the backend recovers the address from the signature.
 * Also sends `lang`: the app language (`localeRedux`, app locale key such as `en`, `vn`, `jp`,
 * `cn2`) at the time of the call — the language of the notifications sent to this device.
 * @param {object} params
 * @param {string} params.message - decoded SIWE connect message, exactly as signed
 * @param {string} params.signature - personal_sign signature of `message`
 * @param {string} params.token - FCM token of this device
 * @returns {Promise<{ success: boolean, message?: string }>}
 */
export const registerKeyringOneDevice = async ({ message, signature, token }) => {
  try {
    const res = await request('/firebase/subscribe', {
      method: 'POST',
      body: { message, signature, token, lang: ReduxService.getReduxDataByKey('localeRedux') }
    })
    return { success: isSuccess(res), message: res.body?.message }
  } catch (e) {
    return { success: false, message: e?.message }
  }
}

/**
 * Turn the trade notifications of `address` on this device on or off on one backend
 * (`PUT /firebase/active`, JSON body `{ token, address, active }`). Only changes a token
 * already registered there (registering needs a signature, see registerKeyringOneDevice).
 * Turned off, the backend sends nothing and validate answers `TOKEN_INACTIVE`;
 * `/firebase/subscribe` turns it back on.
 * @param {object} params
 * @param {string} params.address
 * @param {string} params.token - FCM token of this device
 * @param {boolean} params.active
 * @param {string} [params.apiUrl] - backend to call; defaults to the current environment
 * @returns {Promise<boolean|null>} true = applied, false = refused (e.g. this token is not
 *   registered for the address there), null = backend not reached (network, timeout, 5xx);
 *   never throws
 */
export const setKeyringOneDeviceActive = async ({ address, token, active, apiUrl }) => {
  try {
    const res = await request('/firebase/active', {
      method: 'PUT',
      body: { token, address: lower(address), active: !!active },
      apiUrl
    })
    if (res.status >= 500) return null
    return isSuccess(res)
  } catch (_e) {
    return null
  }
}

/**
 * Language of the trade notifications of `address` on this device, on one backend
 * (`PUT /firebase/updateLang`, JSON body `{ token, address, lang }`). Like
 * setKeyringOneDeviceActive it only changes a token already registered there (never creates one).
 * @param {object} params
 * @param {string} params.address
 * @param {string} params.token - FCM token of this device
 * @param {string} params.lang - app locale key (`localeRedux`, e.g. `en`, `vn`, `cn2`)
 * @param {string} [params.apiUrl] - backend to call; defaults to the current environment
 * @returns {Promise<boolean|null>} true = applied, false = refused (e.g. not registered there),
 *   null = backend not reached; never throws
 */
export const updateKeyringOneDeviceLang = async ({ address, token, lang, apiUrl }) => {
  try {
    const res = await request('/firebase/updateLang', {
      method: 'PUT',
      body: { token, address: lower(address), lang },
      apiUrl
    })
    if (res.status >= 500) return null
    return isSuccess(res)
  } catch (_e) {
    return null
  }
}

// ─── Pools ───────────────────────────────────────────────────────────────────

// `quote` = { tokens, symbols } (common/keyringOneQuote), read once per pool fetch.
const isQuoteToken = (token, chainId, quote) => (
  lower(token.address) === quote.tokens[chainId] ||
  quote.symbols.includes(String(token.symbol || '').toUpperCase())
)

const toPool = (item, quote) => {
  const chainId = Number(item?.chainId)
  if (item?.version !== 'v4' || !item?.poolId || !isAddress(item?.hookAddress || '')) return null
  if (!chainId) return null
  if (!isAddress(item?.token0?.address || '') || !isAddress(item?.token1?.address || '')) return null

  const toToken = (token) => ({ address: getAddress(token.address), symbol: token.symbol, decimals: Number(token.decimals) })
  // On chain, token0 is the lower address (orders' zeroForOne and slot0 prices refer to it),
  // whatever order the API lists them in.
  const [token0, token1] = [toToken(item.token0), toToken(item.token1)]
    .sort((a, b) => (BigInt(a.address) < BigInt(b.address) ? -1 : 1))
  return {
    chainId,
    poolId: lower(item.poolId),
    tickSpacing: Number(item.tickSpacing),
    token0,
    token1,
    // The stablecoin is the quote side, whichever of token0 / token1 it is.
    baseIsToken0: !(isQuoteToken(token0, chainId, quote) && !isQuoteToken(token1, chainId, quote))
  }
}

const poolKey = (chainId, poolId) => `${Number(chainId)}:${lower(poolId)}`

const poolsCache = { apiUrl: null, at: 0, promise: null }

/**
 * Trading pools of the current environment (`GET /pool`), cached for 10 min.
 * Their tokens (symbol, decimals) and tick spacing turn an order into amounts.
 * @returns {Promise<object[]>}
 */
export const getKeyringOnePools = () => {
  const { apiUrl } = getKeyringOneEnv()
  if (poolsCache.promise && poolsCache.apiUrl === apiUrl && Date.now() - poolsCache.at < POOLS_TTL_MS) return poolsCache.promise

  const promise = (async () => {
    const items = []
    for (let page = 1; page <= MAX_PAGES; page++) {
      const res = await request('/pool', { query: { limit: POOL_PAGE_SIZE, page } })
      if (!isSuccess(res)) throw new Error(`KEYRING ONE pools failed (${res.status})`)
      items.push(...(res.body?.data?.items || []))
      if (page >= Number(res.body?.data?.totalPages || 0)) break
    }
    const quote = { tokens: getKeyringOneQuoteTokens(), symbols: getKeyringOneQuoteSymbols() }
    return items.map((item) => toPool(item, quote)).filter(Boolean)
  })()

  Object.assign(poolsCache, { apiUrl, at: Date.now(), promise })
  promise.catch(() => {
    if (poolsCache.promise === promise) poolsCache.promise = null
  })
  return promise
}

// ─── Token price ─────────────────────────────────────────────────────────────

const toTokenPrice = (item) => {
  const priceUsd = Number(item?.price)
  if (!Number.isFinite(priceUsd) || priceUsd <= 0) return null
  // No 24h change from the API counts as 0, as on the token detail screen.
  return { priceUsd, change24hPct: Number(item?.price_change_percentage_24h) || 0 }
}

const findTokenByAddress = async (chainId, address) => {
  if (!isAddress(address || '')) return null
  const res = await BaseAPI.getData(`keyrings/tokens/all/${Number(chainId)}?addresses=${lower(address)}`)
  return (res?.items || []).find((item) => lower(item?.address || item?.contractAddress) === lower(address)) || null
}

// Same symbol (any case), most traded first: the API answers a substring match in no useful order.
const findTokenBySymbol = async (chainId, symbol) => {
  const wanted = String(symbol || '').trim().toUpperCase()
  if (!wanted) return null
  const res = await BaseAPI.getData(`token-list/all?chainId=${Number(chainId)}&key=${encodeURIComponent(wanted)}`)
  return Object.values(res?.result || {})
    .filter((item) => String(item?.symbol || '').toUpperCase() === wanted && toTokenPrice(item))
    .sort((a, b) => (Number(b?.total_volume) || 0) - (Number(a?.total_volume) || 0))[0] || null
}

/**
 * USD price and 24h change of a token, as the token list and the token detail screen show them
 * (Keyring token API `price`, `price_change_percentage_24h`).
 * Test pools hold test tokens the API does not price: a token not priced by its address is
 * looked up by its symbol on the same chain.
 * @param {object} params
 * @param {number} params.chainId
 * @param {string} [params.address]
 * @param {string} [params.symbol]
 * @returns {Promise<{ priceUsd: number, change24hPct: number }|null>} null when not priced
 */
export const getKeyringOneTokenPrice = async ({ chainId, address, symbol }) => {
  if (!Number(chainId)) return null
  const byAddress = toTokenPrice(await findTokenByAddress(chainId, address))
  if (byAddress) return byAddress
  return toTokenPrice(await findTokenBySymbol(chainId, symbol))
}

// ─── Token icons ─────────────────────────────────────────────────────────────

const iconCache = new Map()

// `{ [lowercase address]: iconUrl }` from the Keyring token API, one request per chain.
// A failure only costs the icons (default token icon), never the list.
const getTokenIcons = (chainId, addresses) => {
  const list = [...new Set(addresses.map(lower))].sort()
  const key = `${chainId}:${list.join(',')}`
  if (!iconCache.has(key)) {
    const promise = BaseAPI.getData(`keyrings/tokens/all/${Number(chainId)}?addresses=${list.join(',')}`)
      .then((res) => {
        const icons = {}
        ;(res?.items || []).forEach((item) => {
          const address = lower(item?.address || item?.contractAddress)
          if (address && item?.icon_image) icons[address] = item.icon_image
        })
        return icons
      })
      .catch(() => {
        iconCache.delete(key)
        return {}
      })
    iconCache.set(key, promise)
  }
  return iconCache.get(key)
}

// ─── Orders ──────────────────────────────────────────────────────────────────

const toOrderStatus = (apiStatus) => {
  if (apiStatus === KEYRING_ONE_API_ORDER_STATUS.PLACE) return KEYRING_ONE_ORDER_STATUS.PLACED
  // A withdrawal only follows a full fill.
  if (apiStatus === KEYRING_ONE_API_ORDER_STATUS.FILL || apiStatus === KEYRING_ONE_API_ORDER_STATUS.WITHDRAW) return KEYRING_ONE_ORDER_STATUS.FILLED
  return null
}

/**
 * `/limit-orders` item → order shape of the app:
 * `{ id, status, withdrawn, side, chainId, poolId, createdAt, limitPriceUsd, sellToken, buyToken }`,
 * tokens `{ address, symbol, amount, icon }` (amounts as display strings, see orderMath).
 * @returns {object|null} null when the item cannot be read
 */
export const toKeyringOneOrder = (item, pool, icons = {}) => {
  try {
    const status = toOrderStatus(item?.status)
    if (!pool || !status) return null

    const zeroForOne = !!item.zeroForOne
    const [sell, buy] = zeroForOne ? [pool.token0, pool.token1] : [pool.token1, pool.token0]
    const isSellBase = zeroForOne === pool.baseIsToken0
    const amounts = getOrderAmounts({ tickLower: item.tickLower, tickSpacing: pool.tickSpacing, zeroForOne, liquidity: item.liquidity })
    const { sellAmount, buyAmount, limitPrice } = formatOrderAmounts({ sellToken: sell, buyToken: buy, ...amounts, isSellBase })

    return {
      id: String(item.orderId),
      status,
      // Filled and already withdrawn on the KEYRING ONE web.
      withdrawn: item.status === KEYRING_ONE_API_ORDER_STATUS.WITHDRAW,
      side: isSellBase ? KEYRING_ONE_ORDER_SIDE.SELL : KEYRING_ONE_ORDER_SIDE.BUY,
      chainId: pool.chainId,
      poolId: pool.poolId,
      // Same time as the KEYRING ONE web shows.
      createdAt: item.createdAt,
      limitPriceUsd: limitPrice,
      sellToken: { address: sell.address, symbol: sell.symbol, amount: sellAmount, icon: icons[lower(sell.address)] },
      buyToken: { address: buy.address, symbol: buy.symbol, amount: buyAmount, icon: icons[lower(buy.address)] }
    }
  } catch (_e) {
    return null
  }
}

/**
 * Every page of `GET /limit-orders` for one owner, all chains (newest first).
 * @param {object} params
 * @param {(items: object[]) => boolean} [params.stopWhen] - stop paging once a page satisfies it
 * @returns {Promise<object[]>} items
 */
const fetchOrderItems = async ({ owner, statuses, stopWhen }) => {
  const items = []
  for (let page = 1; page <= MAX_PAGES; page++) {
    const res = await request('/limit-orders', { query: { owner, status: statuses, limit: ORDER_PAGE_SIZE, page } })
    if (!isSuccess(res)) throw new Error(`KEYRING ONE orders failed (${res.status})`)
    const pageItems = res.body?.data?.items || []
    items.push(...pageItems)
    if (stopWhen?.(pageItems)) break
    if (page >= Number(res.body?.data?.totalPages || 0)) break
  }
  return items
}

// Items → orders, with their pool and token icons. Items whose pool is unknown are left out.
const toOrders = async (items) => {
  const pools = new Map((await getKeyringOnePools()).map((pool) => [poolKey(pool.chainId, pool.poolId), pool]))
  const rows = items
    .map((item) => ({ item, pool: pools.get(poolKey(item.chainId, item.poolId)) }))
    .filter(({ pool }) => !!pool)

  const tokensByChain = new Map()
  rows.forEach(({ pool }) => {
    tokensByChain.set(pool.chainId, [...(tokensByChain.get(pool.chainId) || []), pool.token0.address, pool.token1.address])
  })
  const iconsByChain = new Map(await Promise.all([...tokensByChain.entries()].map(async ([chainId, tokens]) => [chainId, await getTokenIcons(chainId, tokens)])))

  return rows.map(({ item, pool }) => toKeyringOneOrder(item, pool, iconsByChain.get(pool.chainId))).filter(Boolean)
}

const byNewest = (a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0)

/**
 * Placed + filled limit orders of `address` on every KEYRING ONE chain, newest first.
 * One paged request (`owner` + `status` only).
 * @param {string} address
 * @returns {Promise<object[]>}
 */
export const getKeyringOneOrders = async (address) => {
  if (!isAddress(address || '')) return []
  const items = await fetchOrderItems({
    owner: getAddress(address),
    statuses: [KEYRING_ONE_API_ORDER_STATUS.FILL, KEYRING_ONE_API_ORDER_STATUS.PLACE]
  })
  return (await toOrders(items)).sort(byNewest)
}

/**
 * One limit order of `address`, as named by a trade push (`data.orderId`, `data.chainId`).
 * @param {object} params
 * @param {string} params.orderId
 * @param {string} params.address - order owner (push `data.address`)
 * @param {object} [params.hint] - other push fields: `chainId` and `status` pick the right
 *        order when two hooks reuse an order number
 * @returns {Promise<object|null>} order, or null when not found
 */
export const getKeyringOneOrder = async ({ orderId, address, hint = {} }) => {
  if (!orderId || !isAddress(address || '')) return null
  const id = String(orderId)
  const hintChainId = Number(hint.chainId)
  const isMatch = (item) => String(item?.orderId) === id && (!hintChainId || Number(item?.chainId) === hintChainId)

  const items = await fetchOrderItems({
    owner: getAddress(address),
    // A fill may already be withdrawn.
    statuses: [KEYRING_ONE_API_ORDER_STATUS.FILL, KEYRING_ONE_API_ORDER_STATUS.PLACE, KEYRING_ONE_API_ORDER_STATUS.WITHDRAW],
    stopWhen: (pageItems) => pageItems.some(isMatch)
  })
  const orders = await toOrders(items.filter(isMatch))
  return orders.find((order) => order.status === hint.status) || orders[0] || null
}
