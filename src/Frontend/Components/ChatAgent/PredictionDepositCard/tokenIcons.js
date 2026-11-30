import { useEffect, useMemo, useState } from 'react'
import Config from 'react-native-config'
import ReduxService from 'common/redux'

// Token logos for the deposit drawer. Polymarket's bridge lists tokens without
// any image (`/supported-assets` carries chain, symbol, name, address, decimals
// and the minimum only), so the logos come from where the rest of the app gets
// them: the Keyring token API the Swap token picker reads (`icon_image`), and
// the wallet's own token list.

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'
const lower = (value) => String(value || '').toLowerCase()

// One request per chain per session: `address` takes every token of the chain
// at once (comma-separated). Failed reads are dropped from the cache so a later
// open retries them.
const cache = new Map()

/** `{ [address]: iconUrl }` of a chain's tokens from the Keyring token API (native coin at the zero address). */
export const fetchChainTokenIcons = (chainId, addresses) => {
  const key = `${chainId}:${[...new Set(addresses.map(lower))].sort().join(',')}`
  if (cache.has(key)) return cache.get(key)
  const base = String(Config.KEYRING_API || '').replace(/\/+$/, '')
  const request = (async () => {
    if (!base) return {}
    const res = await fetch(`${base}/token-list/all?chainId=${encodeURIComponent(chainId)}&address=${addresses.map(lower).join(',')}`)
    const body = await res.json()
    const rows = Object.values(body?.result || {})
    const icons = {}
    rows.forEach((row) => {
      if (!row?.icon_image) return
      // The chain's native coin comes back without an address.
      icons[row.address ? lower(row.address) : ZERO_ADDRESS] = row.icon_image
    })
    return icons
  })()
  request.catch(() => cache.delete(key))
  cache.set(key, request)
  return request
}

/** The wallet's own token logos (Redux), by chain + contract and by symbol. */
const walletIcons = (owner) => {
  const tokens = ReduxService.getAccountTokenList?.()?.[lower(owner)]?.tokens || []
  const byKey = {}
  const bySymbol = {}
  tokens.forEach((tok) => {
    if (!tok?.iconUrl) return
    const address = tok.contractAddress === 'native' ? ZERO_ADDRESS : lower(tok.contractAddress)
    byKey[`${Number(tok.chainId)}:${address}`] = tok.iconUrl
    const symbol = String(tok.symbol || '').toUpperCase()
    if (symbol && !bySymbol[symbol]) bySymbol[symbol] = tok.iconUrl
  })
  return { byKey, bySymbol }
}

/**
 * Logos for `rows` ({ chainId, tokenAddress, symbol }): read once per chain
 * from the Keyring token API, with the wallet's token list as the fallback.
 * Returns `iconFor(symbol, chainId?, tokenAddress?)` → URL or undefined (the
 * caller's default icon).
 */
export default function useDepositTokenIcons (rows, owner) {
  const [api, setApi] = useState({})
  const wallet = useMemo(() => walletIcons(owner), [owner])

  useEffect(() => {
    let current = true
    const byChain = new Map()
    ;(rows || []).forEach((r) => {
      const list = byChain.get(String(r.chainId)) || []
      list.push(r.tokenAddress)
      byChain.set(String(r.chainId), list)
    })
    byChain.forEach((addresses, chainId) => {
      fetchChainTokenIcons(chainId, addresses)
        .then((icons) => {
          if (!current) return
          setApi((prev) => {
            const next = { ...prev }
            Object.entries(icons).forEach(([address, url]) => { next[`${Number(chainId)}:${address}`] = url })
            return next
          })
        })
        .catch(() => {})
    })
    return () => {
      current = false
    }
  }, [rows])

  return useMemo(() => {
    // Any chain's logo for a symbol, for the token list (one row per symbol).
    const apiBySymbol = {}
    ;(rows || []).forEach((r) => {
      const url = api[`${Number(r.chainId)}:${lower(r.tokenAddress)}`]
      const symbol = String(r.symbol || '').toUpperCase()
      if (url && !apiBySymbol[symbol]) apiBySymbol[symbol] = url
    })
    return (symbol, chainId, tokenAddress) => {
      const key = `${Number(chainId)}:${lower(tokenAddress)}`
      const upper = String(symbol || '').toUpperCase()
      return (chainId != null && tokenAddress && (api[key] || wallet.byKey[key])) ||
        apiBySymbol[upper] ||
        wallet.bySymbol[upper] ||
        undefined
    }
  }, [api, wallet, rows])
}
