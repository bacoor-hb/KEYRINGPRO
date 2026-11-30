import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { View, TouchableOpacity } from 'react-native'
import BigNumber from 'bignumber.js'
import { BRIDGE_SUPPORT_URL } from 'keyring-agent-core'

import MyText from 'frontend/Components/UI/MyText'
import GlassView from 'frontend/Components/UI/GlassView'
import { TX_STATUS } from 'frontend/Hooks/useSendTx'

import { CardButton, openLink, tt } from '../PredictionShared/ui'
import { formatTokenUnits } from '../PredictionShared/format'
import styles from '../PredictionShared/styles'
import { bridgeStatusKey, BRIDGE_STATUS, useBridgeTransfer } from './bridgeStatus'
import { checkDepositMinimum, optionKey, sendableOptions } from './depositOptions'
import { openDepositDrawer } from './openDepositDrawer'
import { keyringChainRows, readBridgeChains, usePrefetchKeyringChains } from '../PredictionShared/keyringChains'
import useWalletDepositOptions from './walletOptions'

export { checkDepositMinimum, optionKey, sendableOptions }

/**
 * What happened to the deposit after the transfer confirmed: the bridge's
 * status. Followed live right after the send; on a card restored from history
 * it shows the persisted status and only asks the bridge again on a tap.
 */
const BridgeProgress = ({ depositAddress, source, sentAt, live, saved, onChange, language, onSend }) => {
  const { transfer, timedOut, checking, check } = useBridgeTransfer({
    depositAddress,
    chainId: source.chainId,
    tokenAddress: source.tokenAddress,
    sentAt,
    live,
    saved,
    onChange
  })
  const completed = transfer?.status === BRIDGE_STATUS.COMPLETED
  const failed = transfer?.status === BRIDGE_STATUS.FAILED
  return (
    <View>
      <MyText selectable fontWeight={700} style={styles.sectionTitle}>
        {tt('predictionBridgeTitle', language)}
      </MyText>
      <MyText
        selectable
        fontWeight={completed ? 700 : undefined}
        style={completed ? styles.badge : failed ? styles.error : styles.note}
      >
        {tt(bridgeStatusKey(transfer, timedOut), language)}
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

/** The persisted send (`txState`), when it is a confirmed transfer — older cards persisted every form state. */
const sentFrom = (txState) => (txState?.status === TX_STATUS.DONE && txState?.sentAt ? txState : null)

/** chainId / tokenAddress of a persisted send, from its `optionKey` ("<chainId>:<token>"). */
const sourceOf = (sent) => {
  const [chainId, tokenAddress] = String(sent?.optionKey || '').split(':')
  return { chainId: Number(chainId), tokenAddress }
}

/**
 * Funds the user's Polymarket account, from the `PredictionDepositCard`
 * UIPayload of open-prediction-deposit. EVM chains only.
 *
 * The card opens the deposit drawer (DepositDrawerContent), as polymarket.com
 * opens its deposit sheet: send any bridge-supported token from this wallet, or transfer any
 * supported token from another EVM wallet / exchange to the EVM deposit address
 * (QR + copy). Once an in-app transfer confirms, the card follows the bridge
 * until the account is credited.
 *
 * Chat cards are persisted, not refreshed: the confirmed transfer is kept in
 * `txState` ({ status: 'done', txHash, optionKey, amount, symbol, chainName,
 * sentAt, bridge? }), so a restored card shows it and polls nothing on mount.
 *
 * props: { wallet, owner, depositAddress, prefillAmount,
 *          options: [{ chainId, chainHex, chainName, tokenAddress, symbol, decimals, balance, minUsd, priceUsd? }],
 *          assets: [{ chainId, chainName, symbol, tokenAddress, decimals, minUsd }], txState? }
 */
const PredictionDepositCard = ({ props, language, onSend, onPersist, screenRef }) => {
  const assets = useMemo(() => (Array.isArray(props?.assets) ? props.assets : []), [props?.assets])
  // As the Token List shows the wallet (TokenListV2, no dust); the tool's chain read until it has synced.
  const options = useWalletDepositOptions(props?.owner, assets, props?.options)
  const [sent, setSent] = useState(() => sentFrom(props?.txState))
  const sentRef = useRef(sent)
  // Host callbacks are recreated on every render of the bubble; read through a
  // ref. The drawer reports through it too, after this card may have unmounted.
  const hostRef = useRef(onPersist)
  hostRef.current = onPersist
  const mounted = useRef(true)
  useEffect(() => () => {
    mounted.current = false
  }, [])
  // A send already done when the card mounted is history: its bridge status is
  // restored, not polled (see BridgeProgress).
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
  const open = useCallback(async (initialTab) => {
    const chains = await readBridgeChains()
    openDepositDrawer({
      screenRef,
      card: {
        wallet: props?.wallet,
        owner: props?.owner,
        depositAddress: props?.depositAddress,
        options: keyringChainRows(options, chains),
        assets: keyringChainRows(assets, chains),
        prefillAmount: props?.prefillAmount
      },
      language,
      onSent: save,
      initialTab
    })
  }, [screenRef, props, options, assets, language, save])

  if (!props || typeof props.depositAddress !== 'string') return null

  const source = sent ? sourceOf(sent) : null
  const sentLabel = sent?.symbol
    ? tt('predictionDepositSent', language, {
      amount: BigNumber(sent.amount).isFinite() ? formatTokenUnits(sent.amount) : sent.amount,
      symbol: sent.symbol,
      chain: sent.chainName || ''
    })
    : null

  return (
    <View style={styles.container}>
      <MyText selectable fontWeight={700} style={styles.title}>
        {tt('predictionDepositTitle', language)}
      </MyText>
      <MyText selectable style={styles.meta}>
        {tt('predictionDepositHint', language)}
      </MyText>
      {!sent && (
        <MyText selectable style={styles.note}>
          {tt(options.length > 0 ? 'predictionDepositWalletReady' : 'predictionDepositNoBalanceEvm', language)}
        </MyText>
      )}

      {!!sent && (
        <>
          {!!sentLabel && (
            <MyText selectable fontWeight={700} style={styles.note}>{sentLabel}</MyText>
          )}
          <BridgeProgress
            depositAddress={props.depositAddress}
            source={source}
            sentAt={sent.sentAt}
            live={sent.sentAt !== mountSentAtRef.current}
            saved={sent.bridge}
            onChange={persistBridge}
            language={language}
            onSend={onSend}
          />
        </>
      )}

      <TouchableOpacity activeOpacity={0.8} style={styles.buttonWrap} onPress={() => open()}>
        <GlassView interactive effect='clear' style={styles.button}>
          <MyText style={styles.buttonText} numberOfLines={1}>
            {tt(sent ? 'predictionDepositMore' : 'predictionDepositButton', language)}
          </MyText>
        </GlassView>
      </TouchableOpacity>
    </View>
  )
}

export default memo(PredictionDepositCard)
