import React, { useEffect, useMemo, useRef, useState } from 'react'
import { View, TouchableOpacity } from 'react-native'
import BigNumber from 'bignumber.js'
import QRCode from 'react-native-qrcode-svg'
import Clipboard from '@react-native-clipboard/clipboard'
import { PolymarketService, quoteDeposit } from 'keyring-agent-core'

import images from 'assets/Image'
import I18n, { resolveLocale } from 'assets/Lang'
import MyText from 'frontend/Components/UI/MyText'
import MyIcon from 'frontend/Components/UI/MyIcon'
import MyButton from 'frontend/Components/UI/MyButton'
import { TX_STATUS } from 'frontend/Hooks/useSendTx'
import { pixelByWidth } from 'common/styles'

import { bridgeMinUsd, formatCash, formatTokenUnits, formatUsd } from '../PredictionShared/format'
import { buttonDots, tt } from '../PredictionShared/ui'
import DrawerFrame from '../PredictionShared/DrawerFrame'
import TokenNetworkRow from '../PredictionShared/TokenNetworkRow'
import AmountCard from '../PredictionShared/AmountCard'
import UsdAmountInput, { sanitizeUsdText } from '../PredictionShared/UsdAmountInput'
import useKeyboardScroll from '../PredictionShared/useKeyboardScroll'
import tradeStyles from '../PredictionTrade/styles'
import styles from './styles'
import { amountForUsd, checkDepositMinimum, depositUsdValue, isNativeOption, optionKey, preferredSource, tokenToUsdText, usdRateOf, usdToTokenText } from './depositOptions'
import useDepositTokenIcons from './tokenIcons'
import useWalletDepositOptions from './walletOptions'
import { openDepositPicker } from './DepositPicker'
import useDepositSend, { maxDepositAmount } from './useDepositSend'
import DepositTimeline from './DepositTimeline'

export const DEPOSIT_TAB = { WALLET: 'wallet', TRANSFER: 'transfer' }

const QR_SIZE = pixelByWidth(168)
// Once credited, the cash is re-read until it has grown: up to 5 more reads, 4 s apart.
const CREDITED_CASH_REREADS = 5
const CREDITED_CASH_REREAD_MS = 4000

let service = null
const polymarket = () => {
  if (!service) service = new PolymarketService()
  return service
}

// A positive decimal capped to the token's decimals; a typed comma is a dot.
const sanitizeAmount = (value, decimals = 6) => {
  const out = String(value).replace(/,/g, '.').replace(/[^0-9.]/g, '')
  const dot = out.indexOf('.')
  return dot === -1 ? out : `${out.slice(0, dot)}.${out.slice(dot + 1).replace(/\./g, '').slice(0, decimals)}`
}
const fmtToken = formatTokenUnits

/** "Min $2.00": the bridge minimum of the source (its network is the icon's badge). */
const sourceDetail = (row, language) =>
  row?.minUsd > 0 ? tt('predictionDepositMinShort', language, { min: formatUsd(bridgeMinUsd(row.minUsd)) }) : null

/**
 * The deposit in a full-height drawer, like polymarket.com's deposit sheet —
 * EVM chains only. Two ways in:
 *
 * - **From this wallet**: any token the bridge accepts that the wallet holds
 *   — the native coin or any token it lists, all handled alike — (token +
 *   chain buttons, as Swap & Send's), an amount (shown in USD too, at the
 *   Token List price: the minimum is in USD), then an ordinary transfer (ERC-20,
 *   or a value transfer for the native coin) to the account's EVM deposit address —
 *   sent exactly as the Send Token screen sends one (useDepositSend), then
 *   followed through the bridge until Polymarket credits it.
 * - **Transfer crypto**: any token the bridge accepts on an EVM chain, its
 *   minimum, and the EVM deposit address as QR code + copy — for another
 *   wallet or an exchange.
 *
 * `onSent(state)` reports a confirmed in-app transfer (from the tx result, so
 * it lands even if the drawer was closed meanwhile); the card follows the
 * bridge from there. `onCredited()` runs once Polymarket credits it (the cash
 * line here re-read by then). Pushed once into the screen drawer, so it owns its state.
 */
export default function DepositDrawerContent ({
  wallet,
  owner,
  depositAddress,
  // The chain read of the wallet's options: used only until the token list has synced.
  options: readOptions,
  assets = [],
  prefillAmount,
  initialTab,
  language,
  nfcProxy,
  onSent,
  // Once the deposit is credited and the cash re-read.
  onCredited,
  onCopy,
  onClose,
  screenRef,
  // The chat's active chain: the source starts on it (USDC first).
  activeChainId = null
}) {
  const t = (key, opts) => tt(key, language, opts)
  // The wallet's bridge-supported tokens as the Token List shows them (TokenListV2, no dust), re-read on open.
  const options = useWalletDepositOptions(owner, assets, readOptions, { refresh: true })
  // Every token the drawer can show, for its logos (one Keyring API read per chain).
  const iconRows = useMemo(() => [
    ...options.map((o) => ({ chainId: o.chainId, tokenAddress: o.tokenAddress, symbol: o.symbol })),
    ...assets.map((a) => ({ chainId: a.chainId, tokenAddress: a.tokenAddress, symbol: a.symbol }))
  ], [options, assets])
  const iconFor = useDepositTokenIcons(iconRows, owner)
  const [tab, setTab] = useState(initialTab || (options.length > 0 ? DEPOSIT_TAB.WALLET : DEPOSIT_TAB.TRANSFER))
  const [cash, setCash] = useState(null)
  const mounted = useRef(true)
  const { kbPad, scrollProps } = useKeyboardScroll()

  // The Polymarket cash: read on open, and again once a deposit is credited.
  const readCash = () => polymarket().getCash(wallet).then((v) => {
    if (mounted.current) setCash(v)
    return v
  })
  // The cash when Deposit was pressed: the credited read waits until it has grown.
  const cashAtSendRef = useRef(null)
  const onCreditedRef = useRef(onCredited)
  onCreditedRef.current = onCredited
  // Credited (the bridge's pUSD wrap completed): re-read the cash until it shows
  // the deposit — the Polygon RPC can trail the bridge by a block or two — then
  // tell the opener (the trade drawer re-reads its own cash line).
  const readCreditedCash = async () => {
    const before = cashAtSendRef.current
    for (let i = 0; i <= CREDITED_CASH_REREADS && mounted.current; i++) {
      if (i > 0) await new Promise((resolve) => setTimeout(resolve, CREDITED_CASH_REREAD_MS))
      try {
        const value = await readCash()
        if (before == null || value > before) break
      } catch (e) {
        // Retried on the next round; the last known cash stays.
      }
    }
    onCreditedRef.current?.()
  }
  useEffect(() => {
    mounted.current = true
    readCash().catch(() => {})
    return () => {
      mounted.current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallet])

  // ---- from this wallet ----------------------------------------------------
  // The source is one token on one chain: the chain is picked first, the token among that chain's.
  const [walletKey, setWalletKey] = useState(() => {
    const first = preferredSource(options, activeChainId)
    return first ? optionKey(first) : null
  })
  // The balances re-read on open can drop the chosen token (spent, now dust): the default then.
  const option = options.find((o) => optionKey(o) === walletKey) || preferredSource(options, activeChainId) || null
  // The pre-fill is in USD (the trade drawer's shortfall): in the token's own
  // units, converted at its Token List price (rounded up).
  const prefillFor = (row) => (prefillAmount ? sanitizeAmount(amountForUsd(prefillAmount, row), row?.decimals) : '')
  const prefillUsd = prefillAmount ? sanitizeUsdText(prefillAmount) : ''
  const [amountText, setAmountText] = useState(() => prefillFor(option))
  // The "$" line under the amount (Swap's), linked both ways through the token's USD rate.
  const [usdText, setUsdText] = useState(() => (prefillFor(option) ? prefillUsd : ''))
  // Which side the user last set — what a token switch keeps: the pre-fill (re-converted,
  // rounded up), the dollars (the token amount follows), or the token amount (the dollars follow).
  const lastEditRef = useRef(prefillAmount ? 'prefill' : 'token')
  // The gas a native Max amount was sized against (maxDepositAmount); cleared on any edit.
  const maxGasRef = useRef(null)
  const [maxing, setMaxing] = useState(false)
  // The preset last applied ('half' | 'max'), highlighted until the amount is edited.
  const [preset, setPreset] = useState(null)
  const [result, setResult] = useState(null)
  const amount = Number.parseFloat(amountText) || 0
  const overBalance = !!option && BigNumber(amountText || 0).gt(option.balance)
  const belowMin = option && amount > 0 ? checkDepositMinimum(amountText, option, language) : null
  // No price for this token: no "$" line to convert with.
  const canUsd = !!usdRateOf(option)

  // Another token picked: the untouched pre-fill is converted for it; typed
  // dollars stay and the token amount follows; a typed token amount stays (cut to
  // the new token's decimals) and the dollars follow.
  const sourceKey = option ? optionKey(option) : null
  const firstSourceRef = useRef(sourceKey)
  useEffect(() => {
    if (sourceKey === firstSourceRef.current) return
    firstSourceRef.current = sourceKey
    maxGasRef.current = null
    setPreset(null)
    if (!option) return
    if (lastEditRef.current === 'prefill') {
      const next = prefillFor(option)
      setAmountText(next)
      setUsdText(next ? prefillUsd : '')
    } else if (lastEditRef.current === 'usd') {
      setAmountText(usdToTokenText(usdText, option))
    } else {
      const next = sanitizeAmount(amountText, option.decimals)
      setAmountText(next)
      setUsdText(tokenToUsdText(next, option))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceKey])

  const editAmount = (value) => {
    lastEditRef.current = 'token'
    maxGasRef.current = null
    setPreset(null)
    const next = sanitizeAmount(value, option?.decimals)
    setAmountText(next)
    setUsdText(tokenToUsdText(next, option))
  }
  const editUsd = (value) => {
    lastEditRef.current = 'usd'
    maxGasRef.current = null
    setPreset(null)
    setUsdText(value)
    setAmountText(usdToTokenText(value, option))
  }
  const setBoth = (tokenAmount) => {
    setAmountText(tokenAmount)
    setUsdText(tokenToUsdText(tokenAmount, option))
  }
  // 50% (Swap's): half the balance, cut to the token's decimals. Half leaves the
  // other half for the fee, so a native coin needs no fee read here; the send
  // still checks it.
  const fillHalf = () => {
    if (!option || maxing) return
    lastEditRef.current = 'token'
    maxGasRef.current = null
    setPreset('half')
    setBoth(BigNumber(option.balance).multipliedBy(0.5).decimalPlaces(option.decimals, BigNumber.ROUND_DOWN).toFixed())
  }
  // Max: the whole balance of an ERC-20; for the native coin, the balance less the fee (read now).
  const fillMax = async () => {
    if (!option || maxing) return
    lastEditRef.current = 'token'
    setPreset('max')
    setMaxing(true)
    try {
      const max = await maxDepositAmount({ chainId: option.chainId, from: owner, tokenAddress: option.tokenAddress, balance: option.balance, to: depositAddress })
      if (!mounted.current) return
      maxGasRef.current = max.gas
      setBoth(sanitizeAmount(max.amount, option.decimals))
    } catch (e) {
      // The fee could not be read: an ERC-20's Max is its balance anyway; the
      // native coin's can't be sized, so the amount is left as it was.
      if (mounted.current && !isNativeOption(option)) setBoth(BigNumber(option.balance).toFixed())
    } finally {
      if (mounted.current) setMaxing(false)
    }
  }

  // Right before sending: the minimum, in USD. A token the Token List has no
  // price for is priced by a bridge quote of the amount instead.
  const checkMinimumBeforeSend = async () => {
    if (!option) return null
    if (depositUsdValue(amountText, option)) return checkDepositMinimum(amountText, option, language)
    if (!(option.minUsd > 0)) return null
    try {
      const quote = await quoteDeposit({
        asset: { chainId: String(option.chainId), tokenAddress: option.tokenAddress, decimals: option.decimals },
        amount: amountText,
        wallet
      })
      return checkDepositMinimum(amountText, option, language, quote.estInputUsd)
    } catch (e) {
      return e?.message || t('txFailedDesc')
    }
  }

  const onSentRef = useRef(onSent)
  onSentRef.current = onSent
  const sendRef = useRef(null)
  // The source the result is followed on (not persisted: the card reads it off `optionKey`).
  const sourceRef = useRef(null)
  // The transfer under way, for the timeline: set on Deposit, kept through its result.
  const [pending, setPending] = useState(null)
  // The bridge's end (credited, failed, given up on), reported by the timeline.
  const [bridgeSettled, setBridgeSettled] = useState(false)
  const { status, txHash, confirm, error } = useDepositSend({
    from: owner,
    chainId: option?.chainId,
    tokenAddress: option?.tokenAddress,
    decimals: option?.decimals,
    depositAddress,
    nfcProxy,
    language,
    preCheck: checkMinimumBeforeSend,
    onResult: ({ success, txHash: hash }) => {
      if (!success || !sendRef.current) return
      const sent = { ...sendRef.current, status: TX_STATUS.DONE, txHash: hash, sentAt: Date.now() }
      onSentRef.current?.(sent)
      if (mounted.current) setResult({ ...sent, source: sourceRef.current })
    }
  })
  const sending = status === TX_STATUS.GATING || status === TX_STATUS.SIGNING || status === TX_STATUS.CONFIRMING

  const canDeposit = tab === DEPOSIT_TAB.WALLET && !!option && amount > 0 && !overBalance && !belowMin && !sending && !maxing
  const deposit = () => {
    if (!canDeposit) return
    sendRef.current = { optionKey: optionKey(option), amount: amountText, symbol: option.symbol, chainName: option.chainName }
    sourceRef.current = { chainId: option.chainId, tokenAddress: option.tokenAddress }
    setPending({ ...sendRef.current, amount: fmtToken(amountText), ...sourceRef.current })
    cashAtSendRef.current = cash
    confirm(amountText, { gas: maxGasRef.current })
  }

  // ---- transfer crypto -----------------------------------------------------
  const [transferKey, setTransferKey] = useState(() => {
    const first = preferredSource(assets, activeChainId)
    return first ? optionKey(first) : null
  })
  const asset = assets.find((a) => optionKey(a) === transferKey) || null
  // Copied → the app's "Address copied" toast, as its other copy buttons confirm it.
  const copy = () => {
    Clipboard.setString(depositAddress)
    const locale = resolveLocale(language)
    screenRef?.showAlert?.(I18n.t('Initial.copyDone', { value: I18n.t('Initial.address', { locale }), locale }), '', { type: 'toast' })
    onCopy?.(depositAddress)
  }
  const copyHash = (link) => {
    Clipboard.setString(link)
    const locale = resolveLocale(language)
    screenRef?.showAlert?.(I18n.t('Initial.copyDone', { value: I18n.t('v2.common.hash', { locale }), locale }), '', { type: 'toast' })
  }

  // Swap's Select a network / Select a token, as a drawer stacked on this one.
  const openPicker = (kind) => {
    const onWallet = tab === DEPOSIT_TAB.WALLET
    openDepositPicker({
      screenRef,
      kind,
      rows: onWallet ? options : assets,
      current: onWallet ? option : asset,
      // The wallet's tokens are each a holding of their own, even two sharing a symbol on a chain.
      everyToken: onWallet || undefined,
      withBalance: onWallet,
      owner,
      language,
      onSelect: (row) => {
        if (!mounted.current) return
        if (onWallet) setWalletKey(optionKey(row))
        else setTransferKey(optionKey(row))
      }
    })
  }

  // ---- frame ---------------------------------------------------------------
  const done = !!result
  // From the signature on, the transfer is the timeline; a failure before it was
  // broadcast (a check, a cancelled scan) stays on the form, its error under it.
  const broadcastFailed = status === TX_STATUS.ERROR && !!txHash
  const inTimeline = !!pending && (done || broadcastFailed || status === TX_STATUS.SIGNING || status === TX_STATUS.CONFIRMING || status === TX_STATUS.DONE)
  // Done only once the whole deposit is over: credited by Polymarket (or the
  // transfer / bridge failed, or the follow gave up). Until then the timeline
  // runs under a busy Deposit button.
  const finished = broadcastFailed || (done && bridgeSettled)
  const busy = sending || (inTimeline && !finished)
  const action = finished
    ? <MyButton variant='primary' label={t('predictionTradeDone')} onPress={() => onClose?.()} />
    : busy || (tab === DEPOSIT_TAB.WALLET && amount > 0)
      ? <MyButton variant='primary' label={t('predictionDepositButton')} isLoading={busy} customLoading={buttonDots(busy)} isDisable={!canDeposit || busy} onPress={deposit} />
      : null

  const tabs = (
    <View style={tradeStyles.tabs}>
      {[DEPOSIT_TAB.WALLET, DEPOSIT_TAB.TRANSFER].map((id) => (
        <TouchableOpacity key={id} activeOpacity={0.8} disabled={sending} onPress={() => setTab(id)} style={[tradeStyles.tab, tab === id && tradeStyles.tabActive]}>
          <MyText fontWeight={700} style={tab === id ? tradeStyles.tabTextActive : tradeStyles.tabText}>
            {t(id === DEPOSIT_TAB.WALLET ? 'predictionDepositFromWallet' : 'predictionDepositTransfer')}
          </MyText>
        </TouchableOpacity>
      ))}
    </View>
  )

  let body
  if (inTimeline) {
    body = (
      <DepositTimeline
        status={status}
        txHash={txHash}
        error={error}
        sent={pending}
        sentAt={result?.sentAt}
        depositAddress={depositAddress}
        language={language}
        onCopyHash={copyHash}
        onCredited={readCreditedCash}
        onSettled={() => mounted.current && setBridgeSettled(true)}
      />
    )
  } else if (tab === DEPOSIT_TAB.WALLET) {
    body = options.length === 0
      ? <MyText selectable style={styles.emptyNote}>{t('predictionDepositNoBalanceEvm')}</MyText>
      : (
        <>
          <TokenNetworkRow
            symbol={option?.symbol || ''}
            chainId={option?.chainId}
            chainIcon={option?.chainIcon}
            icon={option ? iconFor(option.symbol, option.chainId, option.tokenAddress) : undefined}
            detail={sourceDetail(option, language)}
            disabled={sending}
            onOpen={openPicker}
          />

          {/* Swap's "Sell" card: 50% / Max, the token amount, the "$" line and the balance. No
            token logo in it: the token-network row right above already shows it (and picks it). */}
          <AmountCard
            label={t('predictionDepositAmount')}
            unit={option?.symbol}
            value={amountText}
            disabled={sending || maxing}
            onChangeText={editAmount}
            presets={[
              { key: 'half', label: '50%', selected: preset === 'half', onPress: fillHalf, testID: 'deposit-half' },
              { key: 'max', label: t('predictionTradeMax'), selected: preset === 'max', onPress: fillMax, testID: 'deposit-max' }
            ]}
            footLeft={canUsd
              ? <UsdAmountInput value={usdText} disabled={sending || maxing} onChangeText={editUsd} />
              : undefined}
            footRight={t('predictionDepositBalance', { amount: option ? `${fmtToken(option.balance)} ${option.symbol}` : '—' })}
          />

          {overBalance && <MyText selectable variant='small' style={tradeStyles.error}>{t('insufficientBalance')}</MyText>}
          {!!belowMin && <MyText selectable variant='small' style={tradeStyles.error}>{belowMin}</MyText>}
          {status === TX_STATUS.ERROR && !!error && <MyText selectable variant='small' style={tradeStyles.error}>{error}</MyText>}
        </>
      )
  } else {
    body = (
      <>
        <TokenNetworkRow
          symbol={asset?.symbol || ''}
          chainId={asset ? Number(asset.chainId) : undefined}
          chainIcon={asset?.chainIcon}
          icon={asset ? iconFor(asset.symbol, asset.chainId, asset.tokenAddress) : undefined}
          onOpen={openPicker}
        />
        {/* Sent from elsewhere, nothing here can hold it to the bridge minimum: say
          it up front — in place of the row's "Min" line, which would repeat it. */}
        {asset?.minUsd > 0 && (
          <MyText selectable style={tradeStyles.error}>
            {t('predictionDepositTransferMin', { min: formatUsd(bridgeMinUsd(asset.minUsd)), symbol: asset.symbol })}
          </MyText>
        )}

        <View style={styles.qrWrap}>
          <QRCode value={depositAddress} size={QR_SIZE} />
        </View>

        <MyText selectable variant='subTitle' fontWeight={700} className='text-medium' style={styles.addressLabel}>{t('predictionDepositYourAddress')}</MyText>
        {/* The app's address + copy row (CreatedAccountSummary, Send): the address
          over a divider, a round black copy button beside it. */}
        <View style={styles.addressRow}>
          <View style={styles.addressMain}>
            <MyText fontSize={18} selectable style={styles.addressText}>{depositAddress}</MyText>
          </View>
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={copy}
            style={styles.copyButton}
            className='bg-black flex justify-center items-center rounded-full overflow-hidden'
            testID='copy-deposit-address'
          >
            <MyIcon uri={images.UIV2.icons.copyWhite} variant='small' />
          </TouchableOpacity>
        </View>
      </>
    )
  }

  return (
    <DrawerFrame
      icon={images.UIV2.icons.deposit_blue}
      title={t('predictionDepositTitle')}
      action={action}
      scrollProps={scrollProps}
      kbPad={kbPad}
    >
      <MyText selectable variant='small' style={styles.balance}>
        {t('predictionDepositPolymarketBalance', { amount: cash === null ? '—' : formatCash(cash) })}
      </MyText>
      {!inTimeline && tabs}
      {body}
    </DrawerFrame>
  )
}
