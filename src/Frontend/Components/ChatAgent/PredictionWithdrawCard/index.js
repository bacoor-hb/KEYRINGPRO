import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { View, TouchableOpacity } from 'react-native'

import MyText from 'frontend/Components/UI/MyText'
import GlassView from 'frontend/Components/UI/GlassView'
import { BRIDGE_SUPPORT_URL } from 'keyring-agent-core'
import { getPolymarketBuilderCredentials } from 'frontend/Services/keyringAgent'

import { formatCash } from '../PredictionShared/format'
import { CardButton, openLink, tt } from '../PredictionShared/ui'
import styles from '../PredictionShared/styles'
import {
  BRIDGE_STATUS,
  WITHDRAW_STATUS_KEYS,
  bridgeStatusKey,
  useBridgeTransfer
} from '../PredictionDepositCard/bridgeStatus'
import { destinationKey, formatAddress, POLYGONSCAN_TX, withdrawalTracking } from './format'
import { openWithdrawDrawer } from './openWithdrawDrawer'
import { keyringChainRows, readBridgeChains, usePrefetchKeyringChains } from '../PredictionShared/keyringChains'
import { isPolygonNativePrecompile } from '../PredictionDepositCard/depositOptions'
import { refreshReceived } from './refreshReceived'

/**
 * Where a sent withdrawal stands: the bridge's status for its withdrawal
 * address. Followed live right after the send; a card restored from history
 * shows the persisted status and asks the bridge again only on a tap.
 */
const Delivery = ({ sent, live, onChange, language, onSend }) => {
  const withdrawal = useMemo(() => withdrawalTracking(sent), [sent])
  const { transfer, timedOut, checking, check } = useBridgeTransfer({
    depositAddress: sent.bridgeAddress,
    chainId: null,
    tokenAddress: null,
    // Done only once the bridge's delivery leg (not its pUSD unwrap) completes;
    // a card saved before the destination was kept has none → any transfer, as before.
    withdrawal,
    sentAt: sent.sentAt,
    live,
    saved: sent.bridge,
    onChange
  })
  const completed = transfer?.status === BRIDGE_STATUS.COMPLETED
  const failed = transfer?.status === BRIDGE_STATUS.FAILED
  // Followed live (not restored from history) and delivered: the wallet's balance
  // re-reads what arrived, even when the drawer was closed before it did.
  useEffect(() => {
    if (live && completed) refreshReceived(sent)
  }, [live, completed, sent])
  return (
    <View>
      <MyText selectable fontWeight={700} style={styles.sectionTitle}>
        {tt('predictionWithdrawDelivery', language)}
      </MyText>
      <MyText
        selectable
        fontWeight={completed ? 700 : undefined}
        style={completed ? styles.badge : failed ? styles.error : styles.note}
      >
        {tt(bridgeStatusKey(transfer, timedOut, WITHDRAW_STATUS_KEYS), language)}
      </MyText>
      {(failed || timedOut) && (
        // The docs send failed, stuck or compliance-held transfers to the bridge provider.
        <TouchableOpacity activeOpacity={0.7} onPress={() => openLink(BRIDGE_SUPPORT_URL)}>
          <MyText style={styles.actionLink}>
            {tt('predictionBridgeSupport', language)}
          </MyText>
        </TouchableOpacity>
      )}
      {!completed && !failed && !checking && (
        <TouchableOpacity activeOpacity={0.7} onPress={check}>
          <MyText style={styles.actionLink}>
            {tt('predictionBridgeCheck', language)}
          </MyText>
        </TouchableOpacity>
      )}
      {completed && (
        <CardButton
          label={tt('predictionDepositPortfolioLabel', language)}
          prompt={tt('predictionDepositPortfolioPrompt', language)}
          onPress={(prompt) => typeof onSend === 'function' && onSend(prompt, language)}
        />
      )}
    </View>
  )
}

/**
 * Withdraws cash (pUSD) from the user's Polymarket account to their own wallet,
 * from the `PredictionWithdrawCard` UIPayload of open-prediction-withdraw.
 *
 * The card says how much cash there is and where it goes, and opens the
 * withdraw drawer (WithdrawDrawerContent) — token and network, amount,
 * the bridge's live quote, one signature. Once sent, the card follows the
 * bridge until the funds arrive.
 *
 * Chat cards are persisted, not refreshed: a sent withdrawal is kept in
 * `txState` ({ amount, destinationKey, destination, bridgeAddress,
 * transactionHash, sentAt, bridge? }), so a restored card shows it — and never
 * offers to send it again.
 *
 * props: { signer, wallet, recipient, cashUsd, destinations, defaultDestination, prefillAmount, txState? }
 */
const PredictionWithdrawCard = ({ props, language, onSend, onPersist, screenRef }) => {
  const builderReady = useMemo(() => !!getPolymarketBuilderCredentials(), [])
  const [sent, setSent] = useState(() => (props?.txState?.sentAt ? props.txState : null))
  const sentRef = useRef(sent)
  // Host callbacks are recreated on every render of the bubble; read through a
  // ref. The drawer reports through it too, after this card may have unmounted.
  const hostRef = useRef(onPersist)
  hostRef.current = onPersist
  const mounted = useRef(true)
  useEffect(() => () => {
    mounted.current = false
  }, [])
  // A withdrawal already sent when the card mounted is history: restored, not polled.
  const mountSentAtRef = useRef(sent?.sentAt || null)

  const save = useCallback((next) => {
    sentRef.current = next
    if (mounted.current) setSent(next)
    hostRef.current?.(next)
  }, [])

  const persistBridge = useCallback((bridge) => {
    if (sentRef.current) save({ ...sentRef.current, bridge })
  }, [save])

  // The drawer lists only the chains on the Keyring chain API: read (cached) before it opens.
  usePrefetchKeyringChains()
  const open = useCallback(async () => {
    if (!builderReady || sentRef.current) return
    const chains = await readBridgeChains()
    // Polygon's "MATIC" precompile is the native POL listed beside it: one row, not two.
    const destinations = keyringChainRows(props?.destinations, chains).filter((d) => !isPolygonNativePrecompile(d))
    // `defaultDestination` indexes the core's full list: the same destination in the filtered one.
    const named = Number.isInteger(props?.defaultDestination) ? props?.destinations?.[props.defaultDestination] : null
    const index = named ? destinations.findIndex((d) => destinationKey(d) === destinationKey(named)) : -1
    const card = { ...props, destinations, defaultDestination: index === -1 ? null : index }
    openWithdrawDrawer({ screenRef, card, language, onDone: save })
  }, [builderReady, screenRef, props, language, save])

  if (!props || typeof props.wallet !== 'string' || !Array.isArray(props.destinations)) return null

  return (
    <View style={styles.container}>
      <MyText selectable fontWeight={700} style={styles.title}>
        {tt('predictionWithdrawTitle', language)}
      </MyText>
      <MyText selectable style={styles.meta}>
        {tt('predictionWithdrawHint', language)}
      </MyText>
      <MyText selectable style={styles.meta}>
        {tt('predictionWithdrawTo', language, { address: formatAddress(props.recipient) })}
      </MyText>

      {!sent && (
        <>
          <View style={styles.statRow}>
            <MyText selectable style={styles.statLabel}>{tt('predictionCash', language)}</MyText>
            <MyText selectable fontWeight={700} style={styles.statValue}>{formatCash(props.cashUsd)}</MyText>
          </View>
          {!builderReady && (
            <MyText selectable variant='small' style={styles.error}>{tt('predictionSetupUnavailable', language)}</MyText>
          )}
          {builderReady && (
            <TouchableOpacity activeOpacity={0.8} style={styles.buttonWrap} onPress={open}>
              <GlassView interactive effect='clear' style={styles.button}>
                <MyText style={styles.buttonText} numberOfLines={1}>
                  {tt('predictionWithdrawButton', language)}
                </MyText>
              </GlassView>
            </TouchableOpacity>
          )}
        </>
      )}

      {!!sent && (
        <>
          <MyText selectable fontWeight={700} style={styles.note}>
            {tt('predictionWithdrawSent', language, {
              // Every digit sent (pUSD has 6), not cut to cents.
              amount: formatCash(Number(sent.amount)),
              symbol: sent.destination?.symbol || '',
              chain: sent.destination?.chainName || ''
            })}
          </MyText>
          {!!sent.transactionHash && (
            <TouchableOpacity activeOpacity={0.7} onPress={() => openLink(`${POLYGONSCAN_TX}${sent.transactionHash}`)}>
              <MyText style={styles.actionLink}>{tt('predictionViewTx', language)}</MyText>
            </TouchableOpacity>
          )}
          <Delivery
            sent={sent}
            live={sent.sentAt !== mountSentAtRef.current}
            onChange={persistBridge}
            language={language}
            onSend={onSend}
          />
        </>
      )}
    </View>
  )
}

export default memo(PredictionWithdrawCard)
