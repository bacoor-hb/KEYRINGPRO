// What a CLOSED market shows in the trade drawer: who won, and how the user's
// shares in it ended. Read straight from Polymarket's public APIs (no key) —
// the core's PolymarketService has no read for either yet:
// - Gamma `/markets/keyset` leaves closed markets out unless `closed=true`
//   (so the core's getMarketTradeInfo answers null for them);
// - Data API `/v2/positions` keeps a position after it is sold out or redeemed
//   (AutoRedeemer included) under `status=CLOSED`, with its realized P&L.

// POLYMARKET_API in the core (not exported from its bundle).
const GAMMA = 'https://gamma-api.polymarket.com'
const DATA = 'https://data-api.polymarket.com'
const REQUEST_TIMEOUT_MS = 10000
/** Positions of one market: one per outcome, a few more for a negRisk conversion. */
const POSITIONS_LIMIT = 50

const getJson = async (url) => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return await response.json()
  } finally {
    clearTimeout(timer)
  }
}

const query = (params) =>
  Object.entries(params).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')

const toNumber = (value) => {
  const n = typeof value === 'number' ? value : Number.parseFloat(value)
  return Number.isFinite(n) ? n : 0
}

const parseList = (value) => {
  if (Array.isArray(value)) return value
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed : []
  } catch (e) {
    return []
  }
}

/**
 * The winning outcome of a Gamma market row, or null while it is not resolved:
 * a resolved market prices its winner at exactly 1 and every other outcome at 0.
 */
export const winnerIndexOf = (row) => {
  const prices = parseList(row?.outcomePrices).map(toNumber)
  if (prices.length < 2) return null
  const winner = prices.findIndex((p) => p === 1)
  const settled = winner !== -1 && prices.every((p, i) => i === winner || p === 0)
  if (!settled) return null
  // Closed with final prices but not marked resolved: still being settled (UMA).
  const status = String(row?.umaResolutionStatus || '').toLowerCase()
  return status && status !== 'resolved' ? null : winner
}

/**
 * A closed market by condition id, as the drawer needs it: its names, its
 * outcomes and, once resolved, the winner (`winnerIndex`, null until then).
 * Null when Gamma has no closed market with that id.
 */
export const readClosedMarket = async (conditionId) => {
  if (!/^0x[0-9a-fA-F]{64}$/.test(String(conditionId || ''))) return null
  const body = await getJson(`${GAMMA}/markets/keyset?${query({ condition_ids: conditionId, closed: 'true', limit: '1' })}`)
  const row = body?.markets?.[0]
  if (!row) return null
  return {
    conditionId,
    open: false,
    question: String(row.question || '').trim(),
    label: String(row.groupItemTitle || '').trim(),
    eventTitle: String(row.events?.[0]?.title || '').trim(),
    outcomeLabels: parseList(row.outcomes).map(String),
    winnerIndex: winnerIndexOf(row)
  }
}

/**
 * How the user's shares in one market stand, from its `/v2/positions` rows
 * (open and closed): per outcome, the shares bought, their average price
 * (fees included), the cost and the total P&L — realized (sold / redeemed) plus
 * unrealized (still held). Null when the user never held any.
 */
export const summarizeMarketPositions = (rows) => {
  const byToken = new Map()
  for (const row of Array.isArray(rows) ? rows : []) {
    const key = String(row?.token_id || `${row?.outcome_index}`)
    // A token in both lists (a read straddling a redemption): the open row is the newer.
    if (byToken.has(key) && byToken.get(key).status === 'OPEN') continue
    byToken.set(key, row)
  }
  const outcomes = [...byToken.values()]
    .map((row) => {
      const shares = toNumber(row.total_size) || toNumber(row.current_size)
      const avgPrice = toNumber(row.avg_price)
      const value = toNumber(row.current_value)
      return {
        outcome: String(row.outcome || ''),
        outcomeIndex: toNumber(row.outcome_index),
        shares,
        avgPrice,
        cost: shares * avgPrice,
        value,
        pnl: toNumber(row.realized_pnl) + toNumber(row.unrealized_pnl),
        claimable: row.redeemable === true && value > 0
      }
    })
    .filter((o) => o.shares > 0)
    .sort((a, b) => a.outcomeIndex - b.outcomeIndex)
  if (outcomes.length === 0) return null
  const cost = outcomes.reduce((sum, o) => sum + o.cost, 0)
  const pnl = outcomes.reduce((sum, o) => sum + o.pnl, 0)
  return {
    outcomes,
    cost,
    pnl,
    pnlPercent: cost > 0 ? (pnl / cost) * 100 : null,
    claimable: outcomes.some((o) => o.claimable)
  }
}

/** The user's result in one market (summarizeMarketPositions) — `wallet` is the Polymarket account wallet. */
export const readMarketPositions = async (wallet, conditionId) => {
  const read = (status) =>
    getJson(`${DATA}/v2/positions?${query({ user: wallet, condition: conditionId, status, limit: String(POSITIONS_LIMIT) })}`)
  const [open, closed] = await Promise.all([read('OPEN'), read('CLOSED')])
  return summarizeMarketPositions([...(open?.data || []), ...(closed?.data || [])])
}
