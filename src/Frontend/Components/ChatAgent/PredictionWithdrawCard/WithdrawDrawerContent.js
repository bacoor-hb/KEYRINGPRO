import React, { useEffect, useMemo, useRef, useState } from 'react'
import { View } from 'react-native'
import Clipboard from '@react-native-clipboard/clipboard'

import images from 'assets/Image'
import MyText from 'frontend/Components/UI/MyText'
import MyButton from 'frontend/Components/UI/MyButton'
import { WITHDRAW } from 'keyring-agent-core'
import I18n, { resolveLocale } from 'assets/Lang'

import { bridgeMinUsd, formatCash, formatUsd } from '../PredictionShared/format'
import { buttonDots, tt } from '../PredictionShared/ui'
import DrawerFrame from '../PredictionShared/DrawerFrame'
import useKeyboardScroll from '../PredictionShared/useKeyboardScroll'
import { PICKER } from '../PredictionShared/TokenNetworkRow'
import TokenIconWithChain from 'frontend/Components/UI/TokenIconWithChain'
import { getChainIconByChain } from 'common/chain'
import { UsdIcon } from '../PredictionShared/AmountField'
import AmountCard, { CardArrow } from '../PredictionShared/AmountCard'
import { openDepositPicker } from '../PredictionDepositCard/DepositPicker'
import useDepositTokenIcons from '../PredictionDepositCard/tokenIcons'
import { preferredSource } from '../PredictionDepositCard/depositOptions'
import { quoteWithdraw, readBridgeMinimums, readCash, withdrawCash, withdrawErrorKey } from '../PredictionShared/accountActions'
import styles from '../PredictionTrade/styles'
import withdrawStyles from './styles'
import { destinationKey, formatTokenAmount, isBelowWithdrawMinimum, minutesOf, quotedTokenAmount } from './format'
import WithdrawTimeline from './WithdrawTimeline'

const PHASE = { READY: 'ready', SENDING: 'sending', DONE: 'done' }
/** Typing pauses this long before the route is quoted. */
const QUOTE_DEBOUNCE_MS = 600
const PUSD_DECIMALS = 6

// A positive decimal with at most 6 places (pUSD precision); a typed comma is a dot.
const sanitizeAmount = (value) => {
  const out = String(value).replace(/,/g, '.').replace(/[^0-9.]/g, '')
  const dot = out.indexOf('.')
  return dot === -1 ? out : `${out.slice(0, dot)}.${out.slice(dot + 1).replace(/\./g, '').slice(0, PUSD_DECIMALS)}`
}
// Cash → the amount string, rounded DOWN to pUSD precision so "Max" never exceeds it.
const amountString = (value) => {
  if (!(value > 0)) return ''
  const floored = Math.floor(value * 10 ** PUSD_DECIMALS + 1e-9) / 10 ** PUSD_DECIMALS
  return floored.toFixed(PUSD_DECIMALS).replace(/\.?0+$/, '')
}

/** An app string (Send's own) in the conversation's language. */
const appT = (key, language) => I18n.t(key, { locale: resolveLocale(language) })

/**
 * A section heading and its read-only value, as Send's destination address
 * field looks — the title above, the address over an underline — but nothing to
 * type: the withdrawal always goes to this wallet.
 */
const ReadOnlyField = ({ title, value }) => (
  <>
    <MyText selectable variant='subTitle' fontWeight={700} className='text-medium' style={withdrawStyles.sectionTitle}>{title}</MyText>
    <View style={withdrawStyles.addressField}>
      <MyText fontSize={18} selectable numberOfLines={2}>{value}</MyText>
    </View>
  </>
)

const Row = ({ label, value, valueStyle }) => (
  <View style={styles.row}>
    <MyText selectable style={styles.label}>{label}</MyText>
    <MyText selectable fontWeight={700} style={[styles.value, valueStyle]}>{value}</MyText>
  </View>
)

// Each token's contract is already under its symbol; the detail is its bridge minimum, as deposit's.
const minDetail = (language) => (row) =>
  row?.minUsd > 0 ? tt('predictionDepositMinShort', language, { min: formatUsd(bridgeMinUsd(row.minUsd)) }) : null

/**
 * The destination selected on opening: the one named in chat (`defaultDestination`,
 * a valid index), else USDC on the chat's active chain, else USDC on the first
 * chain that has it (the deposit's order, `preferredSource`).
 */
export const initialDestination = (list, defaultDestination, activeChainId) => {
  if (Number.isInteger(defaultDestination) && defaultDestination >= 0 && defaultDestination < list.length) {
    return defaultDestination
  }
  const index = list.indexOf(preferredSource(list, activeChainId))
  return index === -1 ? 0 : index
}

/**
 * The withdrawal in a full-height drawer, as the app's own Withdraw drawer:
 * where the cash goes (token and network — the app's token-on-network row,
 * its buttons opening Swap's pickers stacked on this drawer), how much, and the bridge's live
 * quote of what arrives and what the route costs. Confirming creates the
 * bridge withdrawal address for that destination (only now — an address is
 * bound to its destination) and sends the pUSD there, gasless: one signature,
 * one keycard tap. `onDone` hands the result to the card, which follows the
 * delivery.
 *
 * Pushed once into the screen drawer (which snapshots its children), so it owns
 * its state.
 */
export default function WithdrawDrawerContent ({
  signer,
  wallet,
  recipient,
  cashUsd,
  destinations,
  defaultDestination = null,
  activeChainId = null,
  prefillAmount,
  language,
  nfcProxy,
  onDone,
  onClose,
  screenRef
}) {
  const t = (key, opts) => tt(key, language, opts)
  // Each destination's bridge minimum: carried by a newer core, else read from the bridge here.
  const [minimums, setMinimums] = useState(null)
  const needsMinimums = Array.isArray(destinations) && destinations.some((d) => typeof d?.minUsd !== 'number')
  const list = useMemo(() => {
    const rows = Array.isArray(destinations) ? destinations : []
    if (!minimums) return rows
    return rows.map((d) => (typeof d.minUsd === 'number' ? d : { ...d, minUsd: minimums[destinationKey(d)] || 0 }))
  }, [destinations, minimums])
  const [selected, setSelected] = useState(() => initialDestination(list, defaultDestination, activeChainId))
  const [cash, setCash] = useState(typeof cashUsd === 'number' ? cashUsd : null)
  const [amountText, setAmountText] = useState(
    prefillAmount && prefillAmount !== 'all' ? sanitizeAmount(prefillAmount) : ''
  )
  const [quote, setQuote] = useState({ loading: false, data: null, failed: false })
  const [phase, setPhase] = useState(PHASE.READY)
  const [submitError, setSubmitError] = useState(null)
  const [result, setResult] = useState(null)
  // The bridge's end (delivered, failed, given up on), reported by the timeline.
  const [bridgeSettled, setBridgeSettled] = useState(false)
  const mounted = useRef(true)
  const fillAll = useRef(prefillAmount === 'all')
  // The preset last applied ('half' | 'max'), highlighted until the amount is edited.
  const [preset, setPreset] = useState(prefillAmount === 'all' ? 'max' : null)
  const { kbPad, scrollProps } = useKeyboardScroll()

  const destination = list[selected] || null
  const iconFor = useDepositTokenIcons(list, recipient)

  // Swap's Select a network / Select a token, as a drawer stacked on this one.
  const openPicker = (kind) => {
    openDepositPicker({
      screenRef,
      kind,
      rows: list,
      current: destination,
      everyToken: true,
      detailFor: minDetail(language),
      owner: recipient,
      language,
      onSelect: (row) => {
        const index = list.indexOf(row)
        if (!mounted.current || index === -1) return
        setSelected(index)
        setSubmitError(null)
      }
    })
  }
  const amount = Number.parseFloat(amountText) || 0
  const overCash = cash !== null && amount > cash + 1e-9
  // Below the destination's bridge minimum: refused here, as a deposit is — the bridge would not deliver it.
  // The bridge's minimum + the app's buffer, as deposit's (`bridgeMinUsd`).
  const minUsd = bridgeMinUsd(destination?.minUsd)
  const belowMin = isBelowWithdrawMinimum(amountText, minUsd)
  const minText = formatUsd(minUsd)

  useEffect(() => {
    if (!needsMinimums) return
    readBridgeMinimums()
      .then((value) => mounted.current && setMinimums(value))
      .catch(() => {})
  }, [needsMinimums])

  // Cash is re-read on open: the card's figure is from the chat turn.
  useEffect(() => {
    mounted.current = true
    readCash(wallet)
      .then((value) => {
        if (!mounted.current) return
        setCash(value)
        if (fillAll.current) {
          fillAll.current = false
          setAmountText(amountString(value))
        }
      })
      .catch(() => {})
    return () => {
      mounted.current = false
    }
  }, [wallet])

  // The route is quoted live, once typing pauses; a stale answer is dropped.
  useEffect(() => {
    if (!destination || !(amount > 0) || overCash || belowMin) {
      setQuote({ loading: false, data: null, failed: false })
      return undefined
    }
    let current = true
    setQuote((q) => ({ ...q, loading: true, failed: false }))
    const timer = setTimeout(() => {
      quoteWithdraw({ amount: amountText, destination, recipient })
        .then((data) => current && mounted.current && setQuote({ loading: false, data, failed: false }))
        .catch(() => current && mounted.current && setQuote({ loading: false, data: null, failed: true }))
    }, QUOTE_DEBOUNCE_MS)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [amountText, selected, overCash, belowMin]) // eslint-disable-line react-hooks/exhaustive-deps

  const sending = phase === PHASE.SENDING
  const canSubmit = phase === PHASE.READY && !!destination && amount > 0 && !overCash && !belowMin && !!quote.data && !quote.loading

  const submit = async () => {
    if (!canSubmit) return
    setPhase(PHASE.SENDING)
    setSubmitError(null)
    try {
      const sent = await withdrawCash({ signer, wallet, amount: amountText, destination, recipient, nfcProxy })
      const done = {
        amount: amountText,
        destinationKey: destinationKey(destination),
        // chainId / tokenAddress / recipient: whose balance to re-read once delivered (refreshReceived).
        destination: { chainId: destination.chainId, tokenAddress: destination.tokenAddress, chainName: destination.chainName, symbol: destination.symbol },
        recipient,
        bridgeAddress: sent.bridgeAddress,
        transactionHash: sent.transactionHash,
        // The pUSD units sent: the bridge's two transfers of this withdrawal carry them (pickWithdrawal).
        amountBaseUnit: sent.amountBaseUnit || null,
        // What the route was quoted to deliver, for the timeline's success line.
        estOutputUsd: typeof quote.data?.estOutputUsd === 'number' ? quote.data.estOutputUsd : null,
        // The quoted token amount — every token alike, so the timeline says "≈ 9.97 USDC" as "≈ 0.0022 ETH".
        estOutputAmount: quotedTokenAmount(quote.data?.estOutputBaseUnit, destination.decimals),
        // The same in base units: the payout is found on the destination chain by an amount near it (deliveryTx).
        estOutputBaseUnit: quote.data?.estOutputBaseUnit || null,
        sentAt: Date.now()
      }
      onDone?.(done)
      if (!mounted.current) return
      setResult(done)
      setPhase(PHASE.DONE)
    } catch (error) {
      if (!mounted.current) return
      setSubmitError(t(withdrawErrorKey(error), { min: minText }))
      setPhase(PHASE.READY)
    }
  }

  const frame = (action, body) => (
    <DrawerFrame
      icon={images.UIV2.icons.withdraw}
      title={t('predictionWithdrawTitle')}
      action={action}
      scrollProps={scrollProps}
      kbPad={kbPad}
    >
      {body}
    </DrawerFrame>
  )

  // From Withdraw on, the withdrawal is the timeline: Sending, then the bridge's
  // Delivery. Done only once it is over (delivered, failed, or the follow gave
  // up); until then the Withdraw button stays busy. A refusal before anything
  // was sent goes back to the form, its reason under it.
  if (sending || (phase === PHASE.DONE && result)) {
    const finished = phase === PHASE.DONE && (!result.bridgeAddress || bridgeSettled)
    const copyHash = (link) => {
      Clipboard.setString(link)
      const locale = resolveLocale(language)
      screenRef?.showAlert?.(I18n.t('Initial.copyDone', { value: I18n.t('v2.common.hash', { locale }), locale }), '', { type: 'toast' })
    }
    return frame(
      finished
        ? <MyButton variant='primary' label={t('predictionTradeDone')} onPress={() => onClose?.()} />
        : <MyButton variant='primary' label={t('predictionWithdrawButton')} isLoading customLoading={buttonDots(true)} isDisable />,
      <WithdrawTimeline
        result={phase === PHASE.DONE ? result : null}
        language={language}
        onCopyHash={copyHash}
        onSettled={() => mounted.current && setBridgeSettled(true)}
      />
    )
  }

  // 50% / Max of the cash, rounded down to pUSD precision (never more than held).
  const applyPreset = (kind) => {
    if (!(cash > 0)) return
    setPreset(kind)
    setSubmitError(null)
    setAmountText(amountString(kind === 'half' ? cash / 2 : cash))
  }

  // What the quote says arrives, in the token's own units (cut to 6 dp): the "Buy" card's amount.
  const quotedAmount = destination && quote.data && !quote.loading ? quotedTokenAmount(quote.data.estOutputBaseUnit, destination.decimals) : null
  const receivedAmount = quotedAmount !== null ? formatTokenAmount(quotedAmount) : ''

  const submitButton = amount > 0 || sending
    ? (
      <MyButton
        variant='primary'
        label={t('predictionWithdrawButton')}
        isLoading={sending}
        customLoading={buttonDots(sending)}
        isDisable={!canSubmit}
        onPress={submit}
      />
    )
    : null

  return frame(submitButton, (
    <>
      {/* The amount first, as Send's: the cash is in US dollars (Send's fiat field). */}
      {/* Swap's two cards: the cash going out (top) → the token coming in (bottom). */}
      <AmountCard
        // First in the drawer: nothing above it to keep apart from.
        style={withdrawStyles.firstField}
        label={t('predictionWithdrawFrom')}
        icon={<UsdIcon />}
        value={amountText}
        disabled={sending}
        onChangeText={(v) => {
          setAmountText(sanitizeAmount(v))
          setPreset(null)
          setSubmitError(null)
        }}
        presets={[
          { key: 'half', label: '50%', selected: preset === 'half', onPress: () => applyPreset('half'), testID: 'withdraw-half' },
          { key: 'max', label: t('predictionTradeMax'), selected: preset === 'max', onPress: () => applyPreset('max'), testID: 'withdraw-max' }
        ]}
        footRight={t('predictionTradeCash', { amount: cash === null ? '—' : formatCash(cash) })}
      />

      <CardArrow />

      {/* Swap's "Buy" card: the token and network it arrives as (its pickers on top), what the
        route is quoted to deliver (read-only), the token and its bridge minimum, its USD value. */}
      {!!destination && (
        <AmountCard
          style={withdrawStyles.joinedCard}
          label={t('predictionWithdrawReceive')}
          icon={(
            <TokenIconWithChain
              tokenIconUri={iconFor(destination.symbol, destination.chainId, destination.tokenAddress)}
              chainId={Number(destination.chainId)}
              chainIconUrl={getChainIconByChain(Number(destination.chainId)) || destination.chainIcon}
            />
          )}
          value={receivedAmount}
          readOnly
          disabled={sending}
          presets={[
            { key: 'chain', icon: images.UIV2.icons.network, onPress: () => openPicker(PICKER.CHAIN), testID: 'pick-chain' },
            { key: 'token', icon: images.UIV2.icons.home.token, onPress: () => openPicker(PICKER.TOKEN), testID: 'pick-token' }
          ]}
          footLeft={minUsd > 0 ? `${destination.symbol} (${t('predictionDepositMinShort', { min: minText })})` : destination.symbol}
          footRight={quote.loading
            ? t('predictionWithdrawQuoting')
            : quote.data ? `≈ ${formatUsd(quote.data.estOutputUsd)}` : null}
        />
      )}

      {/* And where: this wallet, in full, as Send's destination field — not editable. */}
      <ReadOnlyField title={appT('v2.sendToken.destinationAddress', language)} value={recipient} />

      {/* The rest of the route's quote, under the address. */}
      <View style={styles.sectionGap} />

      {!quote.loading && quote.data && destination && (
        <>
          <Row label={t('predictionWithdrawFee')} value={formatUsd(quote.data.totalFeeUsd)} />
          {quote.data.minReceivedUsd !== null && (
            <Row label={t('predictionWithdrawMinReceived')} value={formatUsd(quote.data.minReceivedUsd)} />
          )}
          {quote.data.estTimeMs !== null && (
            <Row label={t('predictionWithdrawTime')} value={t('predictionWithdrawMinutes', { count: minutesOf(quote.data.estTimeMs) })} />
          )}
        </>
      )}
      {!quote.loading && quote.failed && (
        <MyText selectable variant='small' style={styles.error}>{t('predictionWithdrawQuoteFailed')}</MyText>
      )}
      {overCash && <MyText selectable variant='small' style={styles.error}>{t('insufficientBalance')}</MyText>}
      {!overCash && belowMin && (
        <MyText selectable variant='small' style={styles.error}>{t('predictionWithdrawBelowMin', { min: minText })}</MyText>
      )}
      {amount > WITHDRAW.LARGE_USD && (
        <MyText selectable variant='small' style={styles.notice}>
          {t('predictionWithdrawLarge', { amount: formatUsd(WITHDRAW.LARGE_USD) })}
        </MyText>
      )}
      {cash !== null && cash <= 0 && (
        <MyText selectable variant='small' style={styles.notice}>{t('predictionWithdrawNoCash')}</MyText>
      )}

      <MyText selectable variant='small' style={styles.notice}>{t('predictionWithdrawGasless')}</MyText>
      {!!submitError && <MyText selectable variant='small' style={styles.error}>{submitError}</MyText>}
    </>
  ))
}
