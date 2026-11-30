import { useQuery } from 'react-query'
import { REACT_QUERY_KEY } from 'common/constants/reactQuery'
import { lowerCase } from 'common/function'
import { queryClient } from 'common/queryClient'
import { getKeyringOneEnv, useKeyringOneEnv } from 'common/keyringOneEnv'
import { getKeyringOneOrder } from 'src/Services/KeyringOneService'
import { prefetchKeyringOneTokenPrice } from 'frontend/Hooks/useKeyringOneTrading'

const ORDER_STALE_TIME_MS = 30 * 1000
// Longest wait for the order before its drawer opens anyway (with the loader).
export const KEYRING_ONE_ORDER_PREFETCH_TIMEOUT_MS = 5000

// One query for the drawer and its prefetch: same key, same fetch.
const orderQuery = ({ env, orderId, address, hint }) => ({
  queryKey: [REACT_QUERY_KEY.getKeyringOneOrder, env, orderId, lowerCase(address), hint?.chainId],
  queryFn: () => getKeyringOneOrder({ orderId, address, hint })
})

/**
 * One KEYRING ONE limit order, by id (trade push).
 * @param {object} params
 * @param {string} params.orderId
 * @param {string} params.address - order owner (push `data.address`)
 * @param {object} [params.hint] - extra push fields (status, chainId)
 */
const useKeyringOneOrder = ({ orderId, address, hint }) => {
  const { name: env, apiUrl } = useKeyringOneEnv()
  const { queryKey, queryFn } = orderQuery({ env, orderId, address, hint })
  return useQuery(queryKey, queryFn, {
    enabled: !!orderId && !!address && !!apiUrl,
    staleTime: ORDER_STALE_TIME_MS,
    retry: 1,
    // A failed prefetch shows its error at once instead of fetching again (loader → error
    // would resize the drawer). Each new open prefetches again.
    retryOnMount: false
  })
}

/**
 * Load the order, then its token price, into the react-query cache before its drawer opens,
 * so the drawer shows the order (or "not found" / the error) and the price at once: no
 * loader, no change of size.
 * Resolves when both are loaded or failed, or after KEYRING_ONE_ORDER_PREFETCH_TIMEOUT_MS
 * (the drawer then opens with what is ready). Never rejects.
 * @param {{ orderId: string, address: string, hint?: object }} order
 * @returns {Promise<?object>} the loaded order; null when not found, failed or not loaded in time
 */
export const prefetchKeyringOneOrder = ({ orderId, address, hint }) => {
  const { name: env, apiUrl } = getKeyringOneEnv()
  if (!orderId || !address || !apiUrl) return Promise.resolve(null)
  const { queryKey, queryFn } = orderQuery({ env, orderId, address, hint })

  const load = async () => {
    try {
      const order = await queryClient.fetchQuery(queryKey, queryFn, { staleTime: ORDER_STALE_TIME_MS, retry: 1 })
      // A withdrawn order opens no drawer: no price needed.
      if (order && !order.withdrawn) {
        await prefetchKeyringOneTokenPrice(order)
      }
      return order || null
    } catch (_e) {
      return null
    }
  }

  let timer
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(null), KEYRING_ONE_ORDER_PREFETCH_TIMEOUT_MS)
  })
  return Promise.race([load(), timeout]).finally(() => clearTimeout(timer))
}

export default useKeyringOneOrder
