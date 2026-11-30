import { useQueries, useQuery } from 'react-query'
import { useSelector } from 'react-redux'
import { decodeFunctionData } from 'viem'
import BaseAPI from 'controller/API/BaseAPI'
import { REACT_QUERY_KEY } from 'common/constants/reactQuery'
import { lowerCase } from 'common/function'
import { getKeyringOneEnv, getKeyringOneEnvOfDomain, useKeyringOneEnv } from 'common/keyringOneEnv'
import { hostOf } from 'common/keyringOneConnect'
import { queryClient } from 'common/queryClient'
import { getKeyringOneDeviceStatus } from 'common/keyringOneDevice'
import { KEYRING_ONE_ORDER_SIDE, KEYRING_ONE_WITHDRAW_SELECTOR } from 'common/constants/keyringOne'
import { getKeyringOneOrders, getKeyringOnePools, getKeyringOneTokenPrice } from 'src/Services/KeyringOneService'
import { getKeyringOneConnectedAddresses, readKeyringOneCache, saveKeyringOneOrders, saveKeyringOneStatus } from 'common/keyringOneCache'
import { hasPassword as hasVaultPassword, isUnlocked } from 'common/secureVault'

const STATUS_STALE_TIME_MS = 60 * 1000

/**
 * Status query of an account, shared by the hook and the refresh on app open. The environment
 * is part of the key: switching developer mode asks the other backend.
 * @param {string} env
 * @param {string} address
 * @returns {{ queryKey: Array, queryFn: Function }}
 */
const statusQuery = (env, address) => ({
  queryKey: [REACT_QUERY_KEY.getKeyringOneNotificationStatus, env, lowerCase(address)],
  queryFn: async () => {
    const status = await getKeyringOneDeviceStatus(address)
    saveKeyringOneStatus(env, address, status)
    return status
  }
})

/**
 * Is this device registered for the KEYRING ONE trade notifications of `address`?
 * Registers it on the way when the address is registered on another device
 * (see common/keyringOneDevice). `{ registered, connected }`: `connected` (this device or
 * another one) drives the "Limit order" row on Home; connected but not registered →
 * the list screen offers "Reconnect". Unlinked on the KEYRING ONE web → `connected: false`.
 * @param {string} address
 * @param {object} [options]
 * @param {boolean} [options.enabled=true]
 * @param {boolean} [options.refetchOnMount=false] - check again on every mount
 */
export const useKeyringOneNotificationStatus = (address, { enabled = true, refetchOnMount = false } = {}) => {
  const { name: env, apiUrl } = useKeyringOneEnv()
  const { queryKey, queryFn } = statusQuery(env, address)
  return useQuery(
    queryKey,
    queryFn,
    {
      enabled: enabled && !!address && !!apiUrl,
      staleTime: STATUS_STALE_TIME_MS,
      retry: 1,
      refetchOnMount: refetchOnMount ? 'always' : true,
      // Last known status after a restart; dated 0 so it is refetched at once.
      initialData: () => {
        const cached = readKeyringOneCache(env, address)
        // An entry without `connected`: registered implies connected.
        return cached ? { registered: !!cached.registered, connected: !!(cached.connected || cached.registered) } : undefined
      },
      initialDataUpdatedAt: 0
    }
  )
}

const ORDERS_STALE_TIME_MS = 30 * 1000

/**
 * Orders query of an account, shared by the hook and the refresh on app open. Every fetch
 * saves the list (shown at once after a restart).
 * @param {string} env
 * @param {string} address
 * @returns {{ queryKey: Array, queryFn: Function }}
 */
const ordersQuery = (env, address) => ({
  queryKey: [REACT_QUERY_KEY.getKeyringOneOrders, env, lowerCase(address)],
  queryFn: async () => {
    const orders = await getKeyringOneOrders(address)
    saveKeyringOneOrders(env, address, orders)
    return orders
  }
})

/**
 * Placed + filled limit orders of `address` on every KEYRING ONE chain, newest first.
 * @param {string} address
 * @param {object} [options]
 * @param {boolean} [options.enabled=true]
 * @param {boolean} [options.refetchOnMount=false] - fetch again on mount even when the
 *   cached list is fresh (the list screen: always the latest orders, cached ones shown meanwhile)
 */
export const useKeyringOneOrders = (address, { enabled = true, refetchOnMount = false } = {}) => {
  const { name: env, apiUrl } = useKeyringOneEnv()
  const { queryKey, queryFn } = ordersQuery(env, address)
  return useQuery(
    queryKey,
    queryFn,
    {
      enabled: enabled && !!address && !!apiUrl,
      staleTime: ORDERS_STALE_TIME_MS,
      retry: 1,
      refetchOnMount: refetchOnMount ? 'always' : true,
      // Last known orders after a restart; dated 0 so they are refetched at once.
      initialData: () => readKeyringOneCache(env, address)?.orders,
      initialDataUpdatedAt: 0
    }
  )
}

/**
 * Is `address` still connected to KEYRING ONE? A fresh status (reused when checked in the last
 * minute; saved, so an unlinked account loses its Home row), or the saved one when the check fails.
 * @param {string} env
 * @param {string} address
 * @returns {Promise<boolean>}
 */
const isStillConnected = async (env, address) => {
  const { queryKey, queryFn } = statusQuery(env, address)
  try {
    let status
    if (hasVaultPassword() && !isUnlocked()) {
      // Locked: this device cannot register itself now (no key). Not kept in the query, so
      // Home checks (and registers) again after unlock.
      status = await queryFn()
    } else {
      status = await queryClient.fetchQuery(queryKey, queryFn, { staleTime: STATUS_STALE_TIME_MS, retry: 1 })
    }
    return !!status?.connected
  } catch (_e) {
    const saved = readKeyringOneCache(env, address)
    return !!(saved?.connected || saved?.registered)
  }
}

/**
 * Orders of one account, when it is still connected (unlinked on the KEYRING ONE web → nothing).
 * @param {string} env
 * @param {string} address
 * @returns {Promise<void>}
 */
const refreshAccountOrders = async (env, address) => {
  const connected = await isStillConnected(env, address)
  if (!connected) {
    return
  }
  const { queryKey, queryFn } = ordersQuery(env, address)
  await queryClient.fetchQuery(queryKey, queryFn, { staleTime: ORDERS_STALE_TIME_MS, retry: 1 })
}

/**
 * Check the status, then fetch the orders, of every account connected to KEYRING ONE (app
 * opened, or back from the background), so the Home count and filled badge are current
 * (no drawer opens).
 * A status / list fetched recently is reused (60 s / 30 s). Never rejects.
 * @returns {Promise<void>}
 */
export const refreshKeyringOneConnectedOrders = async () => {
  const { name: env, apiUrl } = getKeyringOneEnv()
  if (!apiUrl) {
    return
  }
  const addresses = getKeyringOneConnectedAddresses(env)
  const refreshes = addresses.map((address) => refreshAccountOrders(env, address))
  await Promise.allSettled(refreshes)
}

// After a KEYRING ONE transaction is signed, the list is loaded every 3 s (at most 10 times)
// until it shows the change: the backend records it once the tx is mined.
const ORDER_TX_RELOAD_INTERVAL_MS = 3 * 1000
const ORDER_TX_RELOAD_MAX_TIMES = 10
const ERC20_APPROVE_SELECTOR = '0x095ea7b3'
const KEYRING_ONE_WITHDRAW_ABI = [{
  name: 'withdraw',
  type: 'function',
  inputs: [
    { name: 'orderId', type: 'uint232' },
    { name: 'to', type: 'address' }
  ]
}]

/**
 * Is this transaction a KEYRING ONE order withdraw (`withdraw(uint232,address)`)?
 * @param {string} data - calldata
 * @returns {boolean}
 */
export const isKeyringOneWithdrawTx = (data) => lowerCase(data || '').startsWith(KEYRING_ONE_WITHDRAW_SELECTOR)

/**
 * Can this transaction change the KEYRING ONE orders (place, cancel, withdraw…)? A withdraw
 * (from any site), or a contract call from the KEYRING ONE web of the current environment —
 * not a token approval.
 * @param {string} peerUrl - URL the WalletConnect dApp declares (`session.peer.metadata.url`)
 * @param {string} data - calldata
 * @returns {boolean}
 */
export const isKeyringOneOrderTx = (peerUrl, data) => {
  if (isKeyringOneWithdrawTx(data)) {
    return true
  }
  const calldata = lowerCase(data || '')
  const isContractCall = calldata.length > 2 && !calldata.startsWith(ERC20_APPROVE_SELECTOR)
  const webEnv = getKeyringOneEnvOfDomain(hostOf(peerUrl))
  return isContractCall && webEnv === getKeyringOneEnv().name
}

/**
 * Order id of a KEYRING ONE withdraw transaction.
 * @param {string} data - calldata of `withdraw(uint232 orderId, address to)`
 * @returns {?string} null when it cannot be read
 */
const getWithdrawOrderId = (data) => {
  try {
    const { args } = decodeFunctionData({ abi: KEYRING_ONE_WITHDRAW_ABI, data })
    return String(args[0])
  } catch (_e) {
    return null
  }
}

/**
 * Chain, id and status of each order, to tell whether a list changed.
 * @param {object[]} orders
 * @returns {string}
 */
const getOrdersSignature = (orders) => {
  const keys = orders.map((order) => `${Number(order.chainId)}:${order.id}:${order.status}`)
  keys.sort()
  return keys.join(',')
}

/**
 * When to stop reloading after a KEYRING ONE transaction: a withdraw once its order has left
 * the list, any other transaction once the list differs from the one before it was signed.
 * @param {number} chainId - chain of the transaction
 * @param {string} data - calldata
 * @param {object[]|undefined} ordersBefore - list when the transaction was signed
 * @returns {?Function} `(orders) => boolean`, or null when it cannot tell (no early stop)
 */
const getOrderTxDoneCheck = (chainId, data, ordersBefore) => {
  if (isKeyringOneWithdrawTx(data)) {
    const orderId = getWithdrawOrderId(data)
    if (!orderId) {
      return null
    }
    const isWithdrawnOrder = (order) => order.id === orderId && Number(order.chainId) === Number(chainId)
    return (orders) => !orders.some(isWithdrawnOrder)
  }
  if (!Array.isArray(ordersBefore)) {
    return null
  }
  const signatureBefore = getOrdersSignature(ordersBefore)
  return (orders) => getOrdersSignature(orders) !== signatureBefore
}

/**
 * Wait `ms` milliseconds.
 * @param {number} ms
 * @returns {Promise<void>}
 */
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * After `address` signed a KEYRING ONE transaction (no push comes for a place / cancel /
 * withdraw): load its order list every 3 s, at most 10 times, until it shows the change, so
 * the Home count and filled badge follow. Only for an account connected to KEYRING ONE.
 * Fire-and-forget: never rejects.
 * @param {string} address - signer
 * @param {number} chainId - chain of the transaction
 * @param {string} data - calldata
 * @returns {Promise<void>}
 */
export const reloadKeyringOneOrdersAfterTx = async (address, chainId, data) => {
  const { name: env, apiUrl } = getKeyringOneEnv()
  const saved = readKeyringOneCache(env, address)
  const isConnected = !!(saved?.connected || saved?.registered)
  if (!apiUrl || !isConnected) {
    return
  }
  const { queryKey, queryFn } = ordersQuery(env, address)
  const ordersBefore = queryClient.getQueryData(queryKey) || saved?.orders
  const isDone = getOrderTxDoneCheck(chainId, data, ordersBefore)

  for (let time = 1; time <= ORDER_TX_RELOAD_MAX_TIMES; time++) {
    await wait(ORDER_TX_RELOAD_INTERVAL_MS)
    try {
      const orders = await queryClient.fetchQuery(queryKey, queryFn, { staleTime: 0, retry: false })
      if (isDone?.(orders)) {
        return
      }
    } catch (_e) {
      // Not loaded (e.g. offline): tried again on the next round.
    }
  }
}

/**
 * Chains KEYRING ONE trades on (chains of its pools, `GET /pool`), in the current environment.
 * A chain added on KEYRING ONE shows up here once the backend has its pools.
 * @returns {import('react-query').UseQueryResult<number[]>}
 */
export const useKeyringOneChainIds = () => {
  const { name: env, apiUrl } = useKeyringOneEnv()
  return useQuery(
    [REACT_QUERY_KEY.getKeyringOneChainIds, env],
    async () => [...new Set((await getKeyringOnePools()).map((pool) => Number(pool.chainId)))],
    {
      enabled: !!apiUrl,
      // Same lifetime as the service's pool cache.
      staleTime: 10 * 60 * 1000,
      retry: 1
    }
  )
}

const CHAIN_INFO_STALE_TIME_MS = 24 * 60 * 60 * 1000

// Name / icon from the Keyring chain catalog (the one Network → Other networks lists), or
// null when the chain is not in it. Never throws: "not found" is cached like an answer.
const getCatalogChainInfo = async (chainId) => {
  try {
    const info = await BaseAPI.getBlockChainWithChainId(chainId)
    if (!info?.chainId) return null
    return { name: info.name || '', icon: info.icon || '' }
  } catch (_e) {
    return null
  }
}

/**
 * Display info of KEYRING ONE chains, which the app may not know (a chain neither built in
 * nor added by the user): the app's chain list (`blockchainListRedux`), else the Keyring chain
 * catalog (`chain-search_v6`, asked only for those chains, cached a day), else
 * `Chain {id}` with no icon (the unknown chain icon is shown).
 * @param {number[]} chainIds
 * @returns {Array<{ chainId: number, name: string, icon: ?(string|number) }>} same order
 */
export const useKeyringOneChains = (chainIds = []) => {
  const blockchainListRedux = useSelector((state) => state.blockchainListRedux)
  const unknownIds = chainIds.filter((chainId) => !blockchainListRedux?.[chainId])
  const catalog = useQueries(unknownIds.map((chainId) => ({
    queryKey: [REACT_QUERY_KEY.getKeyringOneChainInfo, chainId],
    queryFn: () => getCatalogChainInfo(chainId),
    staleTime: CHAIN_INFO_STALE_TIME_MS,
    cacheTime: CHAIN_INFO_STALE_TIME_MS
  })))
  const catalogById = new Map(unknownIds.map((chainId, index) => [chainId, catalog[index]?.data]))

  return chainIds.map((chainId) => {
    const info = blockchainListRedux?.[chainId] || catalogById.get(chainId)
    return { chainId, name: info?.name || `Chain ${chainId}`, icon: info?.icon || null }
  })
}

/** Chain badge icon of a KEYRING ONE order (see useKeyringOneChains), or null. */
export const useKeyringOneChainIcon = (chainId) => {
  const id = Number(chainId)
  const [chain] = useKeyringOneChains(id ? [id] : [])
  return chain?.icon || null
}

// A price up to a minute old is reused (cards remount while the list scrolls); each visit of
// the list or drawer after that loads it again.
const TOKEN_PRICE_STALE_TIME_MS = 60 * 1000

// One query for the card and the drawer's prefetch: same key, same fetch. The order's main
// token: what it sells on a sell order, what it buys on a buy order.
const tokenPriceQuery = (order) => {
  const token = order?.side === KEYRING_ONE_ORDER_SIDE.SELL ? order?.sellToken : order?.buyToken
  const chainId = Number(order?.chainId)
  const address = lowerCase(token?.address || '')
  const symbol = String(token?.symbol || '').toUpperCase()
  return {
    queryKey: [REACT_QUERY_KEY.getKeyringOneTokenPrice, chainId, address, symbol],
    queryFn: () => getKeyringOneTokenPrice({ chainId, address, symbol }),
    isValid: !!chainId && !!(address || symbol)
  }
}

/**
 * USD price and 24h change of a KEYRING ONE order's main token, as the token detail screen
 * shows them (see getKeyringOneTokenPrice).
 * @param {object} order - app order shape
 * @returns {?{ priceUsd: number, change24hPct: number }} null until loaded / when not priced
 */
export const useKeyringOneTokenPrice = (order) => {
  const { queryKey, queryFn, isValid } = tokenPriceQuery(order)
  const { data } = useQuery(queryKey, queryFn, {
    enabled: isValid,
    staleTime: TOKEN_PRICE_STALE_TIME_MS,
    retry: 1
  })
  return data || null
}

/**
 * Load the token price of `order` into the react-query cache (before its drawer opens, so the
 * card shows the price at once). Never rejects.
 * @param {object} order - app order shape
 * @returns {Promise<void>}
 */
export const prefetchKeyringOneTokenPrice = (order) => {
  const { queryKey, queryFn, isValid } = tokenPriceQuery(order)
  if (!isValid) return Promise.resolve()
  return queryClient.fetchQuery(queryKey, queryFn, { staleTime: TOKEN_PRICE_STALE_TIME_MS, retry: 1 }).then(() => {}, () => {})
}

/** Load the token prices again (pull-to-refresh of the list). */
export const refetchKeyringOneTokenPrices = () => queryClient.invalidateQueries([REACT_QUERY_KEY.getKeyringOneTokenPrice])
