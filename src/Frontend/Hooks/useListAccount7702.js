import { useCallback, useEffect, useMemo } from 'react'
import { useSelector } from 'react-redux'
import { lowerCase } from 'common/function'
import { STANDARD_CHAIN } from 'common/constants/app'
import { refreshAccount7702, checkAccount7702OnShow, prune7702InactiveChains, get7702CheckChainIds, getAccount7702ChainIds, getUnacknowledged7702ChainIds } from 'src/Services/Account7702'

// EIP-7702 state of ONE account. Mirrors the balance load on the Home row: it
// only checks when `enabled` (the row is expanded / the account is open), via
// checkAccount7702OnShow:
// - the first time the account is shown in this app launch -> full check;
// - afterwards -> no check again (showing it again, background -> foreground)
//   until the app is restarted; only a chain enabled while shown is checked.
// The persisted result (account7702Redux) shows right away until the check
// lands. A DISABLED chain is removed for every account by
// useSync7702ActiveChains (mounted on Home); `chains` is also filtered by the
// active chains here so a disabled chain never shows, even for one render.
// Returns `{ chainIds, chains, is7702, needCaution, unacknowledgedChainIds,
// isLoading, lastSyncedAt, refetch }`, `chains` = `{ [chainId]: delegateAddress }`.
// `needCaution` = delegated on a chain the user hasn't acknowledged ("I understood").
export const useAccount7702 = (address, { enabled = true } = {}) => {
  const key = lowerCase(address || '')
  const entry = useSelector((s) => s.account7702Redux?.[key])
  const activeEvmChainIds = useSelector((s) => s.activeEvmChainIdsRedux)
  const acknowledged = useSelector((s) => s.account7702AcknowledgedRedux?.[key])

  useEffect(() => {
    if (!enabled || !key) return
    checkAccount7702OnShow(key)
    // Not on each per-chain commit of the entry.
  }, [enabled, key, activeEvmChainIds])

  const chains = useMemo(() => filterActive7702Chains(entry?.chains, activeEvmChainIds), [entry?.chains, activeEvmChainIds])
  const refetch = useCallback(() => refreshAccount7702(key), [key])
  const chainIds = useMemo(() => getAccount7702ChainIds({ chains }), [chains])
  const unacknowledgedChainIds = useMemo(() => getUnacknowledged7702ChainIds(chains, acknowledged), [chains, acknowledged])

  return {
    chainIds,
    chains,
    is7702: chainIds.length > 0,
    needCaution: unacknowledgedChainIds.length > 0,
    unacknowledgedChainIds,
    isLoading: !!entry?.isLoading,
    lastSyncedAt: entry?.lastSyncedAt,
    refetch
  }
}

// `chains` ({ [chainId]: delegate }) restricted to the active default chains.
const filterActive7702Chains = (chains, activeEvmChainIds) => {
  const active = get7702CheckChainIds(activeEvmChainIds || [])
  return Object.keys(chains || {}).reduce((next, chainId) => {
    if (active.includes(Number(chainId))) next[chainId] = chains[chainId]
    return next
  }, {})
}

// Removes the 7702 info of every chain the user disabled, for every account
// (prune7702InactiveChains). Mount ONCE (HomeScreen): it runs on mount — which
// also cleans a chain disabled while Home wasn't mounted — and each time
// activeEvmChainIdsRedux changes. Enabling a chain is handled per shown account
// by useAccount7702.
export const useSync7702ActiveChains = () => {
  const activeEvmChainIds = useSelector((s) => s.activeEvmChainIdsRedux)
  useEffect(() => {
    prune7702InactiveChains(activeEvmChainIds || [])
  }, [activeEvmChainIds])
}

// App accounts (EVM) that are 7702-delegated on at least one chain, from the
// last (persisted) check of each account (accounts never opened aren't checked).
// `[{ address, indexAccount, chainIds, chains }]`, `indexAccount` = position in
// accountListRedux. Read-only — it never triggers a check.
const useListAccount7702 = () => {
  const accountListRedux = useSelector((s) => s.accountListRedux)
  const account7702Redux = useSelector((s) => s.account7702Redux)
  const activeEvmChainIds = useSelector((s) => s.activeEvmChainIdsRedux)

  return useMemo(() => (accountListRedux || []).reduce((list, acc, indexAccount) => {
    if (acc?.chain !== STANDARD_CHAIN.Evm) return list
    const address = lowerCase(acc?.address || '')
    const chains = filterActive7702Chains(account7702Redux?.[address]?.chains, activeEvmChainIds)
    const chainIds = getAccount7702ChainIds({ chains })
    if (chainIds.length) list.push({ address, indexAccount, chainIds, chains })
    return list
  }, []), [accountListRedux, account7702Redux, activeEvmChainIds])
}

export default useListAccount7702
