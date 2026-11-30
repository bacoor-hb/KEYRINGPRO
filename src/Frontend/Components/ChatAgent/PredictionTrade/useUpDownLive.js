import { useEffect, useState } from 'react'
import { AppState } from 'react-native'
import { watchCryptoPrice } from 'keyring-agent-core'

import { readUpDownPrices } from './trading'

/** While the price to beat is not known yet, it is re-read this often. */
const OPEN_RETRY_MS = 10000
/** Once the window is over, the final price is re-read this often… */
const CLOSE_POLL_MS = 5000
/** …for at most this long; after that the card keeps saying the market ended. */
const CLOSE_POLL_MAX_MS = 10 * 60 * 1000

export const UP_DOWN_PHASE = { LIVE: 'live', RESOLVING: 'resolving', RESOLVED: 'resolved' }

const timeOf = (iso) => {
  const t = typeof iso === 'string' ? Date.parse(iso) : NaN
  return Number.isFinite(t) ? t : null
}

/**
 * The live state of an "Up or Down" window (`upDown`, carried by the trade drawer), as
 * polymarket.com's card shows it:
 * - LIVE — the price to beat, the current Chainlink price (pushed every second
 *   by the core's shared socket, while the app is in the foreground) and the
 *   time left;
 * - RESOLVING — the window is over, its final price not known yet;
 * - RESOLVED — the final price is in: `winner` is Up when it is at least the
 *   price to beat.
 * Null `upDown` → null, and nothing runs.
 */
export default function useUpDownLive (upDown) {
  const endsAt = timeOf(upDown?.endTime)
  const feed = upDown?.priceFeed || null
  const key = upDown ? `${upDown.priceFeed}|${upDown.startTime}|${upDown.endTime}` : ''

  const [now, setNow] = useState(() => Date.now())
  const [prices, setPrices] = useState({ openPrice: null, closePrice: null, completed: false })
  const [current, setCurrent] = useState(null)
  const [active, setActive] = useState(AppState.currentState === 'active')

  const ended = endsAt !== null && now >= endsAt
  const resolved = prices.completed && prices.openPrice !== null && prices.closePrice !== null

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setActive(state === 'active'))
    return () => subscription.remove()
  }, [])

  // A new window (the card moved to the live one): start over.
  useEffect(() => {
    setPrices({ openPrice: null, closePrice: null, completed: false })
    setCurrent(null)
    setNow(Date.now())
  }, [key])

  // The clock — the countdown, and the moment the window ends.
  useEffect(() => {
    if (!key || resolved || !active) return undefined
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [key, resolved, active])

  // The current price, while the window runs.
  useEffect(() => {
    if (!feed || ended || !active) return undefined
    return watchCryptoPrice(feed, (tick) => setCurrent(tick.value))
  }, [feed, ended, active])

  // The prices: the price to beat until known; after the end, the final one until known.
  useEffect(() => {
    // Not gated on the price already known: on a new window that state is still
    // the old window's here. A read is cheap (cached by the core) and stops itself.
    if (!key || resolved || !active) return undefined
    let alive = true
    let timer = null
    const startedAt = Date.now()
    const read = async () => {
      try {
        const next = await readUpDownPrices(upDown)
        if (!alive) return
        setPrices((prev) => ({
          openPrice: next.openPrice ?? prev.openPrice,
          closePrice: next.closePrice,
          completed: next.completed
        }))
        if (ended ? next.completed : next.openPrice !== null) return
      } catch (e) {
        // Read again on the next round; what is shown stays.
      }
      if (!alive || (ended && Date.now() - startedAt > CLOSE_POLL_MAX_MS)) return
      timer = setTimeout(read, ended ? CLOSE_POLL_MS : OPEN_RETRY_MS)
    }
    read()
    return () => {
      alive = false
      if (timer) clearTimeout(timer)
    }
  }, [key, ended, resolved, active]) // eslint-disable-line react-hooks/exhaustive-deps -- upDown is keyed by `key`

  if (!upDown) return null
  const phase = resolved ? UP_DOWN_PHASE.RESOLVED : ended ? UP_DOWN_PHASE.RESOLVING : UP_DOWN_PHASE.LIVE
  return {
    phase,
    priceToBeat: prices.openPrice,
    currentPrice: current,
    finalPrice: prices.closePrice,
    winner: resolved ? (prices.closePrice >= prices.openPrice ? 'Up' : 'Down') : null,
    secondsLeft: endsAt === null ? null : Math.max(0, Math.floor((endsAt - now) / 1000))
  }
}
