import { PolymarketService, moneylineMarket } from 'keyring-agent-core'

let service = null
const polymarket = () => {
  if (!service) service = new PolymarketService()
  return service
}

/**
 * What the trade drawer needs for a market (the core's tradeMarketProps), or
 * null when it cannot be traded: closed, or without a token per outcome.
 * `allowClosed`: a closed market too — the drawer then shows its result.
 */
export const tradeMarketOf = (m, { allowClosed = false } = {}) => {
  if ((!m?.open && !allowClosed) || !Array.isArray(m?.clobTokenIds) || !Array.isArray(m?.outcomes)) return null
  if (m.clobTokenIds.length !== m.outcomes.length || m.clobTokenIds.length < 2) return null
  return {
    question: m.question,
    conditionId: m.conditionId,
    negRisk: m.negRisk,
    protocol: m.protocol,
    fee: m.fee,
    outcomes: m.outcomes.map((o, i) => ({ label: o.label, shortLabel: o.shortLabel, tokenId: m.clobTokenIds[i] }))
  }
}

/**
 * The market behind a `binary` list card, read when one of its outcomes is
 * tapped: the list payload carries the odds only, not the tokens. Picked as the
 * core picks the card's outcomes (eventHeadline): a game's moneyline, else the
 * event's one market. Resolves to `{ trade, marketLabel }`, or null when the
 * event is gone or that market has no token per outcome. A market that has
 * CLOSED since the card was shown (a game played, an event resolved) is still
 * returned: the drawer re-reads it, finds it closed and shows its result and
 * the user's P&L instead of the order form. Throws when the read fails.
 */
export async function readBinaryTrade (slug) {
  const event = await polymarket().getEventBySlug(slug)
  if (!event || !Array.isArray(event.markets)) return null
  const market = moneylineMarket(event) || (event.markets.length === 1 ? event.markets[0] : null)
  const trade = tradeMarketOf(market, { allowClosed: true })
  if (!trade) return null
  // Labelled as the market detail labels it: a single market is the event's question.
  return { trade, marketLabel: event.markets.length === 1 ? event.title : market.label }
}
