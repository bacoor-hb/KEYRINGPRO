import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { View, TouchableOpacity } from 'react-native'
import { MARKET_ORDER, bestPrice, ceil2, floor2, prepareMarketOrder } from 'keyring-agent-core'

import images from 'assets/Image'
import MyText from 'frontend/Components/UI/MyText'
import MyButton from 'frontend/Components/UI/MyButton'
import StatusMessage from 'frontend/Components/UI/StatusMessage'

import { filledFigures, formatCash, formatCents, formatShares, formatUsd, roundTo } from '../PredictionShared/format'
import { DrawerLoading, ToneButton, buttonDots, openLink, outcomeButtonText, outcomeText, tt } from '../PredictionShared/ui'
import DrawerFrame from '../PredictionShared/DrawerFrame'
import useKeyboardScroll from '../PredictionShared/useKeyboardScroll'
import AmountField, { UsdIcon } from '../PredictionShared/AmountField'
import { openDepositDrawer } from '../PredictionDepositCard/openDepositDrawer'
import SetupDrawerContent from '../PredictionSetupCard/SetupDrawerContent'
import { restoreSetup, startSetup } from '../PredictionSetupCard/setupState'
import { readDepositCard } from '../PredictionDepositCard/readDepositCard'
import { useX402FeeFor } from 'frontend/Hooks/useX402Fees'
import { formatFeeLabel } from '../x402FeeLabel'
import X402SignModal from '../X402SignModal'
import { runX402Gate, X402_PATH } from '../WalletActionForm/x402Gate'
import useOrderBooks from './useOrderBooks'
import useUpDownLive, { UP_DOWN_PHASE } from './useUpDownLive'
import UpDownPanel from './UpDownPanel'
import MarketResultPanel from './MarketResultPanel'
import {
  inputErrorKey,
  placeTrade,
  holdingsProtocol,
  readHoldings,
  readMarketTradeInfo,
  readTradingAccount,
  tradeErrorKey
} from './trading'
import styles from './styles'

const PHASE = {
  CHECKING: 'checking',
  NOT_READY: 'not_ready',
  READY: 'ready',
  PLACING: 'placing',
  DONE: 'done'
}
const SIDE = { BUY: 'BUY', SELL: 'SELL' }
const POLYGONSCAN_TX = 'https://polygonscan.com/tx/'
// The drawer shows once everything is read; past this, whatever has arrived is
// shown rather than a spinner that may never end (a dead socket, a slow API).
export const LOAD_TIMEOUT_MS = 10000
// After an order whose settlement hash had not come back, the holdings are read
// again this long after the done screen.
const SETTLE_REREAD_MS = 5000
// The price tolerance is fixed (not offered in the UI): the core's 5% default.
const SLIPPAGE = MARKET_ORDER.DEFAULT_SLIPPAGE

// A positive decimal with at most 2 places (CLOB precision); a typed comma is a dot.
const sanitizeAmount = (value) => {
  const out = String(value).replace(/,/g, '.').replace(/[^0-9.]/g, '')
  const dot = out.indexOf('.')
  return dot === -1 ? out : `${out.slice(0, dot)}.${out.slice(dot + 1).replace(/\./g, '').slice(0, 2)}`
}
const amountString = (value) => (value > 0 ? String(floor2(value)) : '')

/**
 * The drawer's heading from what it knows of the market: `title` the event (the
 * question when the event is unknown), `option` the market's label inside it —
 * none when the label only repeats the title or the question (a one-market event).
 */
export const headingOf = (names, question) => {
  const event = String(names?.event || '').trim()
  const option = String(names?.option || '').trim()
  const q = String(question || '').trim()
  const title = event || q || option
  return { title, option: option && option !== title && option !== q ? option : '' }
}

/**
 * The market's full outcomes in place of a lone held one: `{ outcomes, index }`
 * (the held outcome's index among them), or null when nothing changes — the
 * drawer already has several, or the market's list does not contain the held
 * token (a different protocol's id, a malformed row).
 */
export const marketOutcomes = (current, full) => {
  if (!Array.isArray(current) || current.length !== 1 || !Array.isArray(full) || full.length < 2) return null
  const index = full.findIndex((o) => o?.tokenId === current[0].tokenId)
  return index === -1 ? null : { outcomes: full, index }
}

const Row = ({ label, value, valueStyle }) => (
  <View style={styles.row}>
    <MyText selectable style={styles.label}>{label}</MyText>
    <MyText selectable fontWeight={700} style={[styles.value, valueStyle]}>{value}</MyText>
  </View>
)

/**
 * The trade drawer: one market order on one prediction market, priced against
 * the LIVE order book. Pushed once into the screen drawer (which snapshots its
 * children), so it owns all of its state.
 *
 * BUY spends a USD amount as polymarket.com does — signed whole, the fee on
 * top (cut to the cash only when it cannot cover both); SELL sells a number of
 * shares. The quote walks the live book; the price limit is the worst level it
 * touches plus a fixed 5% slippage. At submit the book is re-read and the order
 * re-quoted on it, then signed — one NFC tap — and placed as FAK: it fills what
 * the book takes at the limit or better and never rests.
 *
 * When the backend prices `/api/trade-prediction`, the order's x402 execution
 * fee is paid between the re-quote and the signing (the payment sheet stacked on
 * this drawer); the key read for the payment signs the order too, so a keycard
 * still taps once.
 */
export default function TradeDrawerContent ({
  signer,
  eventTitle,
  marketLabel,
  image,
  market,
  outcomeIndex = 0,
  side: initialSide = SIDE.BUY,
  amount: initialAmount = null,
  sellAll = false,
  upDown = null,
  language,
  nfcProxy,
  onSend,
  onClose,
  screenRef,
  loadTimeoutMs = LOAD_TIMEOUT_MS
}) {
  const t = (key, opts) => tt(key, language, opts)
  // A drawer opened from a position may carry only the held outcome (a card
  // persisted before positions carried the other one): the market's own
  // outcomes, read by condition id below, replace it — Buy / Sell on Yes / No,
  // as a fresh trade.
  const [outcomes, setOutcomes] = useState(() => (Array.isArray(market?.outcomes) ? market.outcomes : []))
  // What is being predicted, as polymarket.com heads its ticket: the event, then
  // the market's option inside it ("↑ $110") and the outcome. A drawer opened
  // from a position knows only the question; the market's own names (read by
  // condition id below) fill them in.
  const [names, setNames] = useState(() => ({ event: eventTitle || '', option: marketLabel || '' }))
  // The market's position system (the allowance a SELL refreshes) and taker
  // fee (what the order really buys / pays). Carried by markets from the
  // agent; a drawer opened from a position reads them by condition id first.
  const known = market?.fee && market?.protocol
  const [tradeInfo, setTradeInfo] = useState(() =>
    known ? { protocol: market.protocol, fee: market.fee } : null
  )
  // Whether the market still takes orders, read fresh on every opening (a card
  // that carried the fee / protocol is still read for this): undefined until the
  // read lands, null when it fails (not known — nothing is blocked on it).
  const [marketOpen, setMarketOpen] = useState(undefined)
  // A market found among the CLOSED ones (readMarketTradeInfo): `{ resolved,
  // winnerLabel }` for its result panel; undefined otherwise.
  const [resolution, setResolution] = useState(undefined)
  const protocol = tradeInfo?.protocol === 'v2' ? 'v2' : 'v1'
  const fee = tradeInfo?.fee || null
  const tokenIds = useMemo(() => outcomes.map((o) => o.tokenId), [outcomes])

  const [phase, setPhase] = useState(PHASE.CHECKING)
  const [account, setAccount] = useState(null)
  const [holdings, setHoldings] = useState(null)
  const [side, setSide] = useState(initialSide === SIDE.SELL ? SIDE.SELL : SIDE.BUY)
  const [outcome, setOutcome] = useState(Math.min(Math.max(0, outcomeIndex), Math.max(0, outcomes.length - 1)))
  const [amountText, setAmountText] = useState(initialAmount ? sanitizeAmount(initialAmount) : '')
  const [submitError, setSubmitError] = useState(null)
  const [result, setResult] = useState(null)
  const mounted = useRef(true)
  const settleTimer = useRef(null)
  const sellAllPending = useRef(sellAll)

  // The x402 execution fee of an order, from the backend's price list: priced →
  // paid before the order is signed; unpriced (or the list unreachable) → placed
  // free, with no fee line. Submit is held while the list is in flight, so an
  // unresolved list is never taken for "free".
  const { fee: x402Fee, isLoading: feesLoading } = useX402FeeFor(X402_PATH.tradePrediction)
  const [x402Req, setX402Req] = useState(null)
  const x402ResolveRef = useRef(null)
  const handleX402Resolve = useCallback((signature) => {
    const resolve = x402ResolveRef.current
    x402ResolveRef.current = null
    setX402Req(null)
    resolve?.(signature)
  }, [])
  // A settled fee whose order then failed (not filled, a refusal) is not charged
  // again on the retry from this drawer. Cleared once an order is placed.
  const x402PaidRef = useRef(false)

  const { books, refresh } = useOrderBooks(tokenIds)
  const { kbPad, scrollProps } = useKeyboardScroll()
  const tokenId = tokenIds[outcome]
  const book = books[tokenId]
  const held = holdings?.held?.[tokenId] ?? 0

  // The market's protocol as known at the read: picks where shares are read
  // (on-chain for v1). A ref, so a protocol landing late does not re-run the
  // account check that loadHoldings feeds.
  const protocolRef = useRef(null)
  protocolRef.current = holdingsProtocol(tradeInfo)

  // Whether the holdings read has finished (read or failed) — part of "loaded".
  const [holdingsSettled, setHoldingsSettled] = useState(false)
  const loadHoldings = useCallback(async (wallet) => {
    try {
      const next = await readHoldings(wallet, tokenIds, protocolRef.current)
      if (mounted.current) setHoldings(next)
    } catch (e) {
      // Shown as unknown ("—"); the CLOB still refuses an order it cannot fund.
    } finally {
      if (mounted.current) setHoldingsSettled(true)
    }
  }, [tokenIds])

  // Everything the form shows is read before it shows, once: the account, the
  // market's names / outcomes / fee, the cash and shares held, and a book for
  // every outcome. Latched — later refreshes never bring the spinner back.
  const [timedOut, setTimedOut] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => mounted.current && setTimedOut(true), loadTimeoutMs)
    return () => clearTimeout(timer)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps -- once, from the drawer's opening
  // The market as Polymarket has it NOW, not as the card that opened the drawer
  // was saved: an event that has since ended (or a game decided) takes no more
  // orders. Only a read that says so closes the drawer — a failed read does not.
  // polymarket.com's panel of a crypto "Up or Down" window: price to beat,
  // current price, time left — then, once over, the winner being determined.
  const live = useUpDownLive(upDown)
  // A timed market (a crypto "Up or Down" window) stops taking orders at its
  // end: the drawer closes on it then, rather than when the exchange refuses
  // — except mid-order, which finishes (or fails) on its own.
  const endsAtMs = typeof upDown?.endTime === 'string' ? Date.parse(upDown.endTime) : NaN
  const [expired, setExpired] = useState(() => Number.isFinite(endsAtMs) && Date.now() >= endsAtMs)
  useEffect(() => {
    if (!Number.isFinite(endsAtMs) || expired) return undefined
    const timer = setTimeout(() => mounted.current && setExpired(true), Math.max(0, endsAtMs - Date.now()))
    return () => clearTimeout(timer)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps -- once, from the drawer's opening
  const windowOver = expired || (!!live && live.phase !== UP_DOWN_PHASE.LIVE)
  const closed = marketOpen === false || (windowOver && phase !== PHASE.PLACING)
  const loadedRef = useRef(false)
  if (!loadedRef.current) {
    const booksReady = tokenIds.length > 0 && tokenIds.every((id) => !!books[id])
    loadedRef.current = timedOut || closed || (marketOpen !== undefined && (
      phase === PHASE.NOT_READY ||
      (phase !== PHASE.CHECKING && !!tradeInfo && holdingsSettled && booksReady)
    ))
  }
  const loaded = loadedRef.current

  useEffect(() => {
    let current = true
    readMarketTradeInfo(market?.conditionId).then((info) => {
      if (!current || !mounted.current) return
      setMarketOpen(typeof info?.open === 'boolean' ? info.open : null)
      if (info && 'winnerIndex' in info) {
        const winner = typeof info.winnerIndex === 'number' ? info.outcomeLabels?.[info.winnerIndex] : null
        setResolution({ resolved: !!winner, winnerLabel: winner || null })
      }
      // The rest only fills in what the opening card did not carry.
      if (tradeInfo) return
      setTradeInfo(info || { protocol: 'v1', protocolAssumed: true, fee: null })
      if (info?.eventTitle || info?.label) {
        setNames((prev) => ({ event: info.eventTitle || prev.event, option: info.label || prev.option }))
      }
      const full = marketOutcomes(outcomes, info?.outcomes)
      if (full) {
        setOutcomes(full.outcomes)
        setOutcome(full.index)
      }
    })
    return () => {
      current = false
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const checkAccount = useCallback(() => {
    readTradingAccount(signer)
      .then((next) => {
        if (!mounted.current) return
        setAccount(next)
        setPhase(next.ready ? PHASE.READY : PHASE.NOT_READY)
        if (next.ready) loadHoldings(next.wallet)
      })
      .catch(() => mounted.current && setPhase(PHASE.NOT_READY))
  }, [signer, loadHoldings])

  useEffect(() => {
    mounted.current = true
    checkAccount()
    return () => {
      mounted.current = false
      clearTimeout(settleTimer.current)
    }
  }, [checkAccount])

  // A drawer opened from a position learns the protocol after the first holdings
  // read (which then went to the Data API): read again once it is known v1, on-chain.
  const protocolKnown = protocolRef.current
  useEffect(() => {
    if (protocolKnown === 'v1' && account?.ready) loadHoldings(account.wallet)
  }, [protocolKnown]) // eslint-disable-line react-hooks/exhaustive-deps -- only when the protocol becomes known

  // "Sell all" asked for in chat: the amount is the holding, once it is known.
  useEffect(() => {
    if (sellAllPending.current && holdings && side === SIDE.SELL) {
      sellAllPending.current = false
      setAmountText(amountString(held))
    }
  }, [holdings, held, side])

  const amount = Number.parseFloat(amountText) || 0
  // A BUY carries the cash: as polymarket.com, the amount is signed whole (the
  // fee on top) and only cut to the cash when it cannot cover the fee too.
  const input = side === SIDE.BUY
    ? { side, usd: amount, cash: holdings ? holdings.cash : undefined }
    : { side, shares: amount, heldShares: holdings ? held : undefined }
  const prepared = amount > 0 && book && tokenId
    ? prepareMarketOrder(tokenId, book, input, SLIPPAGE, protocol, fee)
    : null
  const quote = prepared?.quote || null
  const order = prepared && 'order' in prepared ? prepared.order : null
  // Short only when the amount itself is over the cash (as polymarket.com): an
  // amount the cash covers but not its fee is placed, its notional cut to fit.
  const cashShort = side === SIDE.BUY && !!holdings && amount > holdings.cash + 1e-9
  const inputError = prepared && 'error' in prepared ? inputErrorKey(prepared.error) : null
  const canSubmit = phase === PHASE.READY && !!tradeInfo && !!order && !cashShort && !feesLoading

  // `shares` names the book's minimum only for the CLOB's own size rejection:
  // like polymarket.com, the drawer itself never holds an order to it.
  const errorText = (key, maxShares, minShares) => t(key, {
    min: formatUsd(MARKET_ORDER.MIN_BUY_USD),
    shares: formatShares(minShares ?? maxShares ?? held)
  })

  // Max BUY: the whole cash — the notional is then cut so its fee fits too.
  const maxBuy = () => amountString(holdings?.cash ?? 0)

  const choose = (nextSide, nextOutcome) => {
    if (nextSide !== side) setAmountText('')
    setSide(nextSide)
    setOutcome(nextOutcome)
    setSubmitError(null)
  }

  const submit = async () => {
    if (!canSubmit) return
    setPhase(PHASE.PLACING)
    setSubmitError(null)
    // The key the x402 payment was signed with, reused to sign the order.
    let lentKey = null
    // Back to the form with `message` under it.
    const refuse = (message) => {
      if (!mounted.current) return
      setSubmitError(message)
      setPhase(PHASE.READY)
    }
    // Re-quote on the book as it is NOW: the limit must match what fills.
    const requote = async () => {
      const fresh = await refresh()
      return prepareMarketOrder(tokenId, fresh?.[tokenId] || book, input, SLIPPAGE, protocol, fee)
    }
    const quoteError = (q) => errorText(inputErrorKey(q.error) || 'txFailedDesc', q.maxShares)
    try {
      let repriced = await requote()
      if ('error' in repriced) return refuse(quoteError(repriced))

      // The fee, paid only for an order that can be placed (just re-quoted) and
      // only once per order (see x402PaidRef). An error string — declined,
      // refused, gone stale — returns to the form and nothing is signed.
      if (x402Fee && !x402PaidRef.current) {
        const gateError = await runX402Gate({
          path: X402_PATH.tradePrediction,
          query: {
            side,
            conditionId: market?.conditionId,
            tokenId,
            amount: amountText,
            from: signer,
            wallet: account.wallet
          },
          walletAddress: signer,
          language,
          // Run by the sheet on its Pay tap: the sheet stays open as long as the
          // user takes, so the book is re-read and the order re-quoted once more
          // there — the order placed is the one priced at that moment.
          verify: async () => {
            const next = await requote()
            if ('error' in next) return quoteError(next)
            repriced = next
            return null
          },
          onPaid: () => { x402PaidRef.current = true },
          onKey: (key) => { lentKey = key || null },
          requestSignature: (request) => new Promise((resolve) => {
            x402ResolveRef.current = resolve
            setX402Req(request)
          })
        })
        if (gateError) return refuse(gateError)
      }

      const placed = await placeTrade({ signer, wallet: account.wallet, order: repriced.order, nfcProxy, privateKey: lentKey })
      x402PaidRef.current = false
      if (!mounted.current) return
      setResult(placed)
      setPhase(PHASE.DONE)
      loadHoldings(account.wallet)
      // No settlement tx hash came back within the core's wait: the on-chain
      // shares may not have moved yet — read once more, SETTLE_REREAD_MS later.
      if (!placed?.transactionHashes?.length) {
        clearTimeout(settleTimer.current)
        settleTimer.current = setTimeout(() => mounted.current && loadHoldings(account.wallet), SETTLE_REREAD_MS)
      }
    } catch (error) {
      // The drawer only shows the translated key; the CLOB's own text (e.g. the
      // balance / allowance it saw) is what tells one rejection from another.
      if (__DEV__) console.log('[prediction-trade] order failed', { code: error?.code, message: error?.message, cause: error?.cause?.message || error?.cause, wallet: account?.wallet, tokenId, input })
      refuse(errorText(tradeErrorKey(error), undefined, book?.minOrderSize))
    } finally {
      lentKey = null
    }
  }

  const sendAndClose = (prompt) => {
    onClose?.()
    if (typeof onSend === 'function') onSend(prompt, language)
  }

  // Short of cash: the deposit drawer opens on top of this one (back here when it
  // closes), the shortfall pre-filled. Its data is read first — the same reads
  // as the deposit card; if they fail, or there is no screen, the chat takes over.
  const [depositing, setDepositing] = useState(false)
  const openDeposit = async () => {
    if (depositing) return
    const fallback = () => sendAndClose(t('predictionSetupDepositPrompt'))
    if (!account?.wallet || typeof screenRef?.openDrawer !== 'function') return fallback()
    setDepositing(true)
    try {
      const shortfall = ceil2(amount - (holdings?.cash ?? 0))
      const card = await readDepositCard({
        wallet: account.wallet,
        owner: signer,
        prefillAmount: shortfall > 0 ? String(shortfall) : null
      })
      if (!mounted.current) return
      // Credited: this drawer's cash line (and the shortfall check) read again.
      const onCredited = () => mounted.current && loadHoldings(account.wallet)
      if (!openDepositDrawer({ screenRef, card, language, stacked: true, onCredited })) fallback()
    } catch (e) {
      if (mounted.current) fallback()
    } finally {
      if (mounted.current) setDepositing(false)
    }
  }

  // Once the setup (shown in place of the form) is done: the account is read
  // again — the whole form, spinner first, as at opening.
  const reloadAccount = () => {
    if (!mounted.current) return
    loadedRef.current = false
    setTimedOut(false)
    setHoldingsSettled(false)
    setPhase(PHASE.CHECKING)
    checkAccount()
  }

  const outcomeLabel = outcomeText(outcomes[outcome]?.label, language)

  // The market's event under the title (which the drawer header holds), when it says more.
  const heading = headingOf(names, market?.question)
  // "↑ $110": the option, when the event has several. The outcome is not repeated
  // here — the Yes / No buttons below already show which one is picked.
  const marketInfo = heading.option
    ? <MyText selectable variant='subTitle' fontWeight={700} style={styles.pick}>{heading.option}</MyText>
    : null

  // `bare`: no option line (the not-set-up notice has nothing to trade yet).
  const frame = (action, body, keyboard, bare) => (
    <DrawerFrame
      icon={image || images.UIV2.icons.exchange}
      title={heading.title}
      action={action}
      scrollProps={keyboard ? scrollProps : undefined}
      kbPad={keyboard ? kbPad : 0}
    >
      {!bare && marketInfo}
      {body}
    </DrawerFrame>
  )

  // While loading: the title, then the spinner — no "option · outcome" or form
  // yet, which a position's drawer only learns (option, outcomes) as the reads land.
  if (phase === PHASE.CHECKING || !loaded) {
    return (
      <DrawerFrame icon={image || images.UIV2.icons.exchange} title={heading.title}>
        <View style={styles.center}><DrawerLoading /></View>
      </DrawerFrame>
    )
  }

  // Ended since the card was shown: say so up front, rather than let an order be
  // typed (and, on a keycard, signed) only for the exchange to refuse it — and
  // show how it ended: the winner, and the user's shares in it with their P&L.
  if (closed && phase !== PHASE.DONE) {
    const resultPanel = (
      <MarketResultPanel
        conditionId={market?.conditionId}
        resolved={resolution?.resolved}
        winnerLabel={resolution?.winnerLabel}
        // An "Up or Down" window says its result in its own panel, above.
        showWinner={!live}
        // No Polymarket account yet: nothing was ever held — the result only.
        wallet={account?.deployed || account?.kind === 'profile' ? account.wallet : null}
        language={language}
        nfcProxy={nfcProxy}
      />
    )
    if (live) {
      return frame(null, (
        <>
          <UpDownPanel live={live} language={language} />
          {resultPanel}
        </>
      ))
    }
    return frame(null, resultPanel)
  }

  // Not set up: the setup itself, in place of the form, started from what the
  // account already has; "Done" brings the market's form back. A Polymarket
  // profile wallet cannot be set up here: the chat explains.
  if (phase === PHASE.NOT_READY && account?.kind !== 'profile') {
    return (
      <SetupDrawerContent
        signer={signer}
        from={restoreSetup({ deployed: account?.deployed, approved: account?.approved })}
        language={language}
        onDone={reloadAccount}
        onRetry={(current) => startSetup({ signer, nfcProxy, from: current })}
      />
    )
  }

  if (phase === PHASE.NOT_READY) {
    return frame(
      <MyButton
        variant='primary'
        label={t('predictionSetupButton')}
        onPress={() => sendAndClose(t('predictionTradeSetupPrompt'))}
      />,
      <MyText selectable style={styles.notice}>{t('predictionTradeNotReady')}</MyText>,
      false,
      true
    )
  }

  if (phase === PHASE.DONE && result) {
    // A delayed (sports) order known only by its matched size has no USD.
    const knownUsd = typeof result.usd === 'number'
    // Rounded as Polymarket's portfolio rounds them (filledFigures), not cut down.
    const filled = filledFigures(knownUsd ? result.usd : null, result.shares)
    const avg = knownUsd ? filled.avg : null
    const hash = result.transactionHashes?.[0]
    const filledKey = result.side === SIDE.BUY
      ? (knownUsd ? 'predictionTradeFilledBuy' : 'predictionTradeFilledBuyShares')
      : (knownUsd ? 'predictionTradeFilledSell' : 'predictionTradeFilledSellShares')
    return frame(
      <MyButton variant='primary' label={t('predictionTradeDone')} onPress={() => onClose?.()} />,
      <>
        {result.pending
          ? (
            // Accepted, still inside the market's matching delay: it fills or is
            // killed on its own, and the portfolio shows which.
            <StatusMessage
              variant='success'
              title={t('predictionTradeSubmitted')}
              titleConfig={{ className: 'text-green' }}
              message={t('predictionTradePending')}
              style={styles.result}
            />
          )
          : (
            <StatusMessage
              variant='success'
              title={t('statusSuccess')}
              titleConfig={{ className: 'text-green' }}
              message={t(filledKey, {
                shares: formatShares(filled.shares),
                outcome: outcomeLabel,
                usd: formatUsd(filled.usd)
              })}
              style={styles.result}
            />
          )}
        {avg !== null && (
          <MyText selectable style={styles.notice}>{t('predictionTradeAvgFill', { price: formatCents(avg) })}</MyText>
        )}
        {!!hash && (
          <TouchableOpacity onPress={() => openLink(`${POLYGONSCAN_TX}${hash}`)} activeOpacity={0.7}>
            <MyText style={styles.link}>{t('predictionViewTx')}</MyText>
          </TouchableOpacity>
        )}
      </>
    )
  }

  const placing = phase === PHASE.PLACING
  const maxValue = side === SIDE.BUY ? maxBuy() : amountString(held)

  // BUY: Deposit, always there on the cash line — the app's glass button; its
  // drawer opens on top of this one.
  const depositAction = side === SIDE.BUY
    ? (
      <MyButton
        noMinWidth
        label={t('predictionDepositButton')}
        isLoading={depositing}
        customLoading={buttonDots(depositing)}
        isDisable={placing}
        onPress={openDeposit}
      />
    )
    : null

  // In the header's right slot, as Send / Withdraw do: shown once there is an
  // amount, disabled until the order can be placed.
  const submitButton = amount > 0 || placing
    ? (
      <MyButton
        variant='primary'
        label={t(side === SIDE.BUY ? 'predictionTradeBuy' : 'predictionTradeSell')}
        isLoading={placing}
        customLoading={buttonDots(placing)}
        isDisable={!canSubmit}
        onPress={submit}
      />
    )
    : null

  return frame(submitButton, (
    <>
      <UpDownPanel live={live} language={language} />

      <View style={styles.tabs}>
        {[SIDE.BUY, SIDE.SELL].map((s) => (
          <TouchableOpacity key={s} activeOpacity={0.8} disabled={placing} onPress={() => choose(s, outcome)} style={[styles.tab, side === s && styles.tabActive]}>
            <MyText fontWeight={700} style={side === s ? styles.tabTextActive : styles.tabText}>
              {t(s === SIDE.BUY ? 'predictionTradeBuy' : 'predictionTradeSell')}
            </MyText>
          </TouchableOpacity>
        ))}
      </View>

      {/* The outcome to trade, as the app's glass buttons: the picked one toned
          (the first green, the other red), the other plain. */}
      <View style={styles.outcomes}>
        {outcomes.map((o, i) => {
          const price = bestPrice(books[o.tokenId], side)
          return (
            <ToneButton
              key={o.tokenId}
              label={outcomeButtonText(o, language)}
              value={price === null ? '—' : formatCents(price)}
              variant={i === 0 ? 'success' : 'dangerous'}
              active={i === outcome}
              disabled={placing}
              onPress={() => choose(side, i)}
            />
          )
        })}
      </View>

      {/* BUY spends dollars (Send's fiat field); SELL counts shares of the outcome picked above. */}
      <AmountField
        label={t(side === SIDE.BUY ? 'predictionTradeAmount' : 'predictionTradeShares')}
        leftIcon={side === SIDE.BUY ? <UsdIcon /> : null}
        value={amountText}
        disabled={placing}
        onChangeText={(v) => {
          setAmountText(sanitizeAmount(v))
          setSubmitError(null)
        }}
        meta={side === SIDE.BUY
          ? t('predictionTradeCash', { amount: holdings ? formatCash(holdings.cash) : '—' })
          : t('predictionTradeHeld', { shares: holdings ? formatShares(held) : '—' })}
        metaAction={depositAction}
        maxLabel={t('predictionTradeMax')}
        onMax={() => setAmountText(maxValue)}
      />

      {quote && quote.shares > 0 && (
        <>
          {/* A BUY's avg price and "To win" are polymarket.com's ticket's (the core's quote),
              rounded as it shows them (half up: 0.1¢, share / cent hundredths), not cut. */}
          <Row label={t('predictionTradeAvgPrice')} value={formatCents(roundTo(quote.avgPrice, 3))} />
          {side === SIDE.BUY
            ? (
              <>
                <Row label={t('predictionTradeEstShares')} value={formatShares(roundTo(quote.shares, 2))} />
                <Row label={t('predictionTradeToWin')} value={formatUsd(roundTo(quote.shares, 2))} valueStyle={styles.win} />
              </>
            )
            : <Row label={t('predictionTradeReceive')} value={formatUsd(quote.usd)} valueStyle={styles.win} />}
        </>
      )}

      {/* The x402 fee the Buy / Sell tap charges (settled in USDC on Base, apart
          from the pUSD cash above). Hidden once paid: the retry is free. */}
      {!!x402Fee && !x402PaidRef.current && (
        <MyText selectable variant='small' style={styles.notice}>
          {t('walletActionFeeNotice', { fee: formatFeeLabel(x402Fee, language) })}
        </MyText>
      )}

      {!!inputError && <MyText selectable variant='small' style={styles.error}>{errorText(inputError, prepared.maxShares)}</MyText>}
      {cashShort && <MyText selectable variant='small' style={styles.error}>{t('insufficientBalance')}</MyText>}
      {!!submitError && <MyText selectable variant='small' style={styles.error}>{submitError}</MyText>}

      {/* Drives the screen's drawer, stacked on this one; renders nothing here. */}
      <X402SignModal
        request={x402Req}
        walletAddress={signer}
        onResolve={handleX402Resolve}
        screenRef={screenRef}
        stacked
      />
    </>
  ), true)
}
