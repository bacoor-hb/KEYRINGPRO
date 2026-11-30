import { useCallback, useEffect, useRef, useState } from 'react'
import { BRIDGE_STATUS_POLL_MS, PolymarketService } from 'keyring-agent-core'

// After the in-app transfer confirms, the deposit still has to be picked up by
// Polymarket's bridge, which swaps it to pUSD and credits the account. This
// follows that second half from the bridge's own status endpoint for the
// deposit address, so the card can say "credited" rather than stop at "sent".

// The docs ask for a poll every 10–30 s (https://docs.polymarket.com/trading/bridge/status).
export const BRIDGE_POLL_MS = BRIDGE_STATUS_POLL_MS
// The bridge normally finishes within minutes; past this the card stops
// polling and says it is taking longer, rather than spin forever.
export const BRIDGE_GIVE_UP_MS = 30 * 60 * 1000
// The bridge stamps a transfer when IT sees it, which can trail (or, with a
// skewed device clock, appear to precede) the moment the app saw it confirm.
const CLOCK_SLACK_MS = 10 * 60 * 1000

export const BRIDGE_STATUS = {
  DETECTED: 'DEPOSIT_DETECTED',
  PROCESSING: 'PROCESSING',
  ORIGIN_CONFIRMED: 'ORIGIN_TX_CONFIRMED',
  SUBMITTED: 'SUBMITTED',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED'
}

export const isFinalBridgeStatus = (status) =>
  status === BRIDGE_STATUS.COMPLETED || status === BRIDGE_STATUS.FAILED

/** chatAgent.* keys of each bridge status, worded for a deposit (the default) or a withdrawal. */
export const DEPOSIT_STATUS_KEYS = {
  completed: 'predictionBridgeCompleted',
  failed: 'predictionBridgeFailed',
  detected: 'predictionBridgeDetected',
  processing: 'predictionBridgeProcessing',
  waiting: 'predictionBridgeWaiting',
  slow: 'predictionBridgeSlow'
}
export const WITHDRAW_STATUS_KEYS = {
  completed: 'predictionWithdrawCompleted',
  failed: 'predictionWithdrawBridgeFailed',
  detected: 'predictionWithdrawProcessing',
  processing: 'predictionWithdrawProcessing',
  waiting: 'predictionWithdrawWaiting',
  slow: 'predictionWithdrawSlow'
}

/** The chatAgent.* key describing a transfer's bridge status (or its absence). */
export const bridgeStatusKey = (transfer, timedOut = false, keys = DEPOSIT_STATUS_KEYS) => {
  switch (transfer?.status) {
    case BRIDGE_STATUS.COMPLETED:
      return keys.completed
    case BRIDGE_STATUS.FAILED:
      return keys.failed
    case BRIDGE_STATUS.DETECTED:
      return timedOut ? keys.slow : keys.detected
    case BRIDGE_STATUS.PROCESSING:
    case BRIDGE_STATUS.ORIGIN_CONFIRMED:
    case BRIDGE_STATUS.SUBMITTED:
      return timedOut ? keys.slow : keys.processing
    default:
      return timedOut ? keys.slow : keys.waiting
  }
}

// The bridge names a chain's native coin 0xeeee…, the app (and the core's
// asset list) the zero address: one key for both.
const NATIVE_PLACEHOLDER = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee'
const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'
const sameToken = (address) => {
  const value = String(address || '').toLowerCase()
  return value === NATIVE_PLACEHOLDER ? ZERO_ADDRESS : value
}

/**
 * The bridge transfer that is THIS deposit: same source chain and token, seen
 * no earlier than it was sent (minus clock slack). Transfers come newest first;
 * the oldest match is taken, i.e. the first the bridge saw after the send —
 * a later deposit of the same token must not be mistaken for this one.
 * A null `chainId` / `tokenAddress` matches any. A withdrawal is followed with
 * `pickWithdrawal` instead.
 */
export const pickTransfer = (transfers, { chainId, tokenAddress, sentAt }) => {
  if (!Array.isArray(transfers) || !sentAt) return null
  const chain = chainId == null ? null : String(chainId)
  const token = tokenAddress == null ? null : sameToken(tokenAddress)
  const matches = transfers.filter((t) =>
    t &&
    (chain === null || String(t.fromChainId) === chain) &&
    (token === null || sameToken(t.fromTokenAddress) === token) &&
    (t.createdTimeMs == null || t.createdTimeMs >= sentAt - CLOCK_SLACK_MS)
  )
  return matches.length ? matches[matches.length - 1] : null
}

const PUSD = '0xc011a7e12a19f7b1f670d46f03b03f3342e82dfb'
// USDC.e on Polygon: what every deposit is swapped into before it is wrapped as pUSD.
const POLYGON_USDCE = '0x2791bca1f2de4661ed88a30c99a7a9449aa84174'
const isWrapLeg = (t) => String(t?.fromChainId) === '137' && sameToken(t?.fromTokenAddress) === POLYGON_USDCE

/**
 * The bridge transfer that says THIS deposit is credited. Every deposit shows up
 * at its address as TWO transfers (checked live, 2026-11-19: 57 deposits on 4
 * addresses, from Polygon USDC / POL, Ethereum USDC, BNB USDC):
 *   1. the source token → USDC.e on Polygon — the swap / cross-chain hop;
 *   2. USDC.e (Polygon) → the account — the wrap into pUSD, 5–30 s after (1).
 * Only (2) COMPLETED means the cash is there: read on (1), the cash was still
 * the old one. (1) is `pickTransfer`'s match; (2) is the oldest wrap the
 * bridge saw from (1) on. (1) FAILED fails the deposit (no (2) will follow).
 * A deposit of USDC.e itself is its own wrap: (1) is followed alone.
 * Returns the transfer (status PROCESSING while only (1) is done), or null.
 */
export const pickDeposit = (transfers, { chainId, tokenAddress, sentAt }) => {
  const source = pickTransfer(transfers, { chainId, tokenAddress, sentAt })
  if (!source || isWrapLeg(source) || source.status === BRIDGE_STATUS.FAILED) return source
  const from = source.createdTimeMs ?? sentAt - CLOCK_SLACK_MS
  const wraps = transfers.filter((t) => t && t !== source && isWrapLeg(t) && (t.createdTimeMs == null || t.createdTimeMs >= from))
  // Newest first: the last one is the first the bridge saw after (1).
  const wrap = wraps.length ? wraps[wraps.length - 1] : null
  if (wrap) return wrap
  return source.status === BRIDGE_STATUS.COMPLETED ? { ...source, status: BRIDGE_STATUS.PROCESSING } : source
}

/**
 * The bridge transfer that is THIS withdrawal. Every withdrawal shows up at its
 * address as TWO transfers (checked live, 2026-11-19, on Base / BNB / Polygon
 * destinations), both with the pUSD amount as `fromAmountBaseUnit`:
 *   1. pUSD → USDC on Polygon (`toChainId` 137) — the bridge's own unwrap;
 *   2. USDC.e (Polygon) → the destination token on `toChainId` — the delivery.
 * Only (2) says the funds arrived; (1) COMPLETED is still "on the way". (1)
 * FAILED fails the withdrawal (no (2) will follow). The address is reused for
 * every withdrawal to the same destination, so the amount must match too.
 * Returns the transfer (status PROCESSING while only (1) is done), or null.
 */
export const pickWithdrawal = (transfers, { toChainId, amountBaseUnit, sentAt }) => {
  if (!Array.isArray(transfers) || !sentAt) return null
  const ours = transfers.filter((t) =>
    t &&
    String(t.fromChainId) === '137' &&
    (!amountBaseUnit || String(t.fromAmountBaseUnit) === String(amountBaseUnit)) &&
    (t.createdTimeMs == null || t.createdTimeMs >= sentAt - CLOCK_SLACK_MS)
  )
  // Newest first: the last one is the oldest, the first the bridge saw after the send.
  const oldest = (list) => (list.length ? list[list.length - 1] : null)
  const delivery = oldest(ours.filter((t) => sameToken(t.fromTokenAddress) !== PUSD && String(t.toChainId) === String(toChainId)))
  if (delivery) return delivery
  const unwrap = oldest(ours.filter((t) => sameToken(t.fromTokenAddress) === PUSD))
  if (!unwrap) return null
  return unwrap.status === BRIDGE_STATUS.FAILED ? unwrap : { ...unwrap, status: BRIDGE_STATUS.PROCESSING }
}

let service = null
const polymarket = () => {
  if (!service) service = new PolymarketService()
  return service
}

/**
 * Follows the bridge for the deposit sent at `sentAt`: polls until it is
 * credited or fails, or BRIDGE_GIVE_UP_MS after the send.
 *
 * Chat cards are persisted, not refreshed, so polling is never started by a
 * mount alone: only by `live` (the send confirmed in this session, the user is
 * watching it) or by `check()` (the user tapped to check). Otherwise the card
 * shows `saved` — the last `{ status, timedOut }` it reported through
 * `onChange`, which the card persists.
 *
 * A deposit (`chainId` + `tokenAddress` of its source) is followed with
 * `pickDeposit`: done once the bridge's pUSD wrap completes.
 * `withdrawal` ({ toChainId, amountBaseUnit }): follow a withdrawal instead
 * (`pickWithdrawal`) — `chainId` / `tokenAddress` are then unused.
 *
 * The bridge's `txHash` is NOT read: it is no on-chain hash (checked 2026-11-19,
 * none of them exists on Polygon or the destination chain), despite the docs.
 *
 * Returns `{ transfer, timedOut, checking, check }`.
 */
export const useBridgeTransfer = ({ depositAddress, chainId, tokenAddress, withdrawal, sentAt, live, saved, onChange }) => {
  const [state, setState] = useState(() => ({
    status: saved?.status || null,
    timedOut: !!saved?.timedOut
  }))
  const [checking, setChecking] = useState(() => !!live && !isFinalBridgeStatus(saved?.status))
  const stateRef = useRef(state)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  const update = useCallback((patch) => {
    const next = { ...stateRef.current, ...patch }
    const prev = stateRef.current
    if (next.status === prev.status && next.timedOut === prev.timedOut) return
    stateRef.current = next
    setState(next)
    onChangeRef.current?.({ status: next.status, timedOut: next.timedOut })
  }, [])

  const withdrawToChainId = withdrawal?.toChainId ?? null
  const withdrawAmount = withdrawal?.amountBaseUnit ?? null

  useEffect(() => {
    if (!checking || !sentAt || !depositAddress) return undefined
    let cancelled = false
    let timer = null

    const poll = async () => {
      if (cancelled) return
      let found = null
      try {
        const transfers = await polymarket().getBridgeTransfers(depositAddress)
        // A deposit (its source known) is done on its pUSD wrap; a withdrawal
        // saved without its destination is followed on any transfer, as before.
        found = withdrawToChainId != null
          ? pickWithdrawal(transfers, { toChainId: withdrawToChainId, amountBaseUnit: withdrawAmount, sentAt })
          : chainId != null && tokenAddress != null
            ? pickDeposit(transfers, { chainId, tokenAddress, sentAt })
            : pickTransfer(transfers, { chainId, tokenAddress, sentAt })
      } catch (e) {
        // A failed read is retried on the next tick; the last known state stays.
      }
      if (cancelled) return
      if (found) update({ status: found.status || null, timedOut: false })
      if (found && isFinalBridgeStatus(found.status)) {
        setChecking(false)
        return
      }
      if (Date.now() - sentAt > BRIDGE_GIVE_UP_MS) {
        update({ timedOut: true })
        setChecking(false)
        return
      }
      timer = setTimeout(poll, BRIDGE_POLL_MS)
    }

    poll()
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [checking, depositAddress, chainId, tokenAddress, withdrawToChainId, withdrawAmount, sentAt, update])

  const check = useCallback(() => setChecking(true), [])

  return {
    transfer: state.status ? { status: state.status } : null,
    timedOut: state.timedOut,
    checking,
    check
  }
}
