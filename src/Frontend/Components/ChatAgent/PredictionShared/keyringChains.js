import { useEffect } from 'react'

import BaseAPI from 'controller/API/BaseAPI'
import ReduxService from 'common/redux'
import { queryClient } from 'common/queryClient'
import { REACT_QUERY_KEY } from 'common/constants/reactQuery'

// The chains the Polymarket deposit / withdraw lists may show: only those on the
// Keyring chain API (`keyring/chains_v6`), with the icon it gives. The bridge's
// `/supported-assets` also lists ids of its own that are not EVM chains (Relay's
// `548123634` Robinhood Lighter, `1337` Hypercore…): those are not on the API,
// so they are left out. The app's local chain list (`blockchainListRedux`) is
// not used here: it is the built-in chains plus whatever the user added.

const STALE_MS = 60 * 60 * 1000 // 1 h, as the bridge's own asset list

const queryKey = [REACT_QUERY_KEY.getKeyringChains]

/** `{ [chainId]: { name, icon } }` of the API chains that carry an icon. */
const readKeyringChains = async () => {
  const data = await BaseAPI.getBlockChainList()
  const chains = {}
  Object.entries(data || {}).forEach(([key, chain]) => {
    const chainId = Number(chain?.chainId ?? key)
    if (Number.isFinite(chainId) && chain?.icon) chains[chainId] = { name: chain.name, icon: chain.icon }
  })
  return chains
}

const queryOptions = { staleTime: STALE_MS }

/** The Keyring API chains (cached 1 h); throws when the API can't be read. */
export const fetchKeyringChains = () => queryClient.fetchQuery(queryKey, readKeyringChains, queryOptions)

/**
 * The app's local chains with an icon (`blockchainListRedux`): only for when
 * the API can't be read, so the lists still open without the bridge's non-EVM
 * ids (those are never in it either).
 */
const localChains = () => {
  const chains = {}
  Object.entries(ReduxService.getReduxDataByKey?.('blockchainListRedux') || {}).forEach(([key, chain]) => {
    const chainId = Number(chain?.chainId ?? key)
    if (Number.isFinite(chainId) && chain?.icon) chains[chainId] = { name: chain.name, icon: chain.icon }
  })
  return chains
}

/** The chains to list: the Keyring API's, or the app's local ones when the API fails. */
export const readBridgeChains = () => fetchKeyringChains().catch(() => localChains())

/**
 * Warms the cache from a card, so its drawer opens without waiting on the API.
 * Goes through the shared client (no provider needed: chat cards also render outside one).
 */
export const usePrefetchKeyringChains = () => {
  useEffect(() => {
    queryClient.prefetchQuery(queryKey, readKeyringChains, queryOptions)
  }, [])
}

/**
 * The `rows` ({ chainId, … }) on a Keyring API chain, each with that chain's
 * API icon as `chainIcon`. The network list and the token's chain badge show
 * the app's own chain icon (Redux) first, as the rest of the app does, and
 * `chainIcon` only for a chain the app's list doesn't have.
 */
export const keyringChainRows = (rows, chains) =>
  (Array.isArray(rows) ? rows : []).flatMap((r) => {
    const chain = chains?.[Number(r?.chainId)]
    return chain ? [{ ...r, chainIcon: chain.icon }] : []
  })
