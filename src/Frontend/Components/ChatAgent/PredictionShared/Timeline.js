import React, { useEffect, useRef } from 'react'
import { View, TouchableOpacity } from 'react-native'
import { BRIDGE_SUPPORT_URL } from 'keyring-agent-core'

import images from 'assets/Image'
import MyText from 'frontend/Components/UI/MyText'
import MyIcon from 'frontend/Components/UI/MyIcon'
import MyDotsLoading from 'frontend/Components/UI/MyDotsLoading'
import TxStepIcon from 'frontend/Components/UI/TxStepIcon'
import StatusMessage from 'frontend/Components/UI/StatusMessage'

import timelineStyles from '../TxStatusTimeline/styles'
import tradeStyles from '../PredictionTrade/styles'
import { BRIDGE_STATUS, DEPOSIT_STATUS_KEYS, bridgeStatusKey, useBridgeTransfer } from '../PredictionDepositCard/bridgeStatus'
import { getUrlExplorerHash } from 'common/chain'
import { openExplorerLink, openLink, tt } from './ui'

// The pieces of the prediction drawers' transaction timelines (deposit,
// withdraw): the anatomy and stylesheet of TxStatusTimeline and the setup drawer.

export { timelineStyles }

const Dots = () => <MyDotsLoading style={timelineStyles.titleDots} source={images.threeDotsWhiteLoading} />

/**
 * One node: the head — the marker and its title (dots while it runs) — then the
 * trail: the connector down to the next node, beside `desc` and `children`.
 * `desc` changes as the step runs (the bridge's status), so it lives in the
 * trail: the head keeps one height and its marker never re-centres.
 */
export const TimelineNode = ({ icon, title, desc, running, children }) => (
  <View>
    <View style={timelineStyles.stepHeadRow}>
      <View style={timelineStyles.stepLeft}>
        <TxStepIcon uri={icon} />
      </View>
      <View style={timelineStyles.stepBodyLast}>
        <View style={timelineStyles.titleRow}>
          <MyText selectable fontWeight={700}>{title}</MyText>
          {running && <Dots />}
        </View>
      </View>
    </View>
    <View style={timelineStyles.stepTrailRow}>
      <View style={[timelineStyles.stepLeft, timelineStyles.trailLeft]}>
        <View style={timelineStyles.trailConnector} className='bg-box-small' />
      </View>
      <View style={timelineStyles.trailBody}>
        {!!desc && <MyText selectable className='text-medium'>{desc}</MyText>}
        {children}
      </View>
    </View>
  </View>
)

export const TimelineLink = ({ label, onPress }) => (
  <TouchableOpacity activeOpacity={0.7} onPress={onPress}>
    <MyText style={tradeStyles.link}>{label}</MyText>
  </TouchableOpacity>
)

/** A transaction hash in a node's trail: tapped, its explorer page; beside it, copy (`onCopy`). */
export const TimelineHash = ({ hash, onOpen, onCopy }) => (
  <View style={timelineStyles.hashRow}>
    <TouchableOpacity activeOpacity={0.7} style={timelineStyles.hashTextWrap} onPress={onOpen}>
      <MyText className='text-brand'>{hash}</MyText>
    </TouchableOpacity>
    <TouchableOpacity
      activeOpacity={0.7}
      style={timelineStyles.copyBtn}
      className='border border-box-small bg-input-field'
      onPress={onCopy}
    >
      <MyIcon variant='small' uri={images.UIV2.icons.copyWhite} />
    </TouchableOpacity>
  </View>
)

/** The final success / failure under a timeline. */
export const TimelineResult = ({ success, message, language }) => (
  <StatusMessage
    variant={success ? 'success' : 'error'}
    title={tt(success ? 'statusSuccess' : 'statusFailed', language)}
    titleConfig={{ className: success ? 'text-green' : 'text-red' }}
    message={message}
    style={timelineStyles.statusResult}
  />
)

/**
 * The bridge's node, once the funds are sent to `address` (a deposit or a
 * withdrawal address): followed live until the bridge completes, then the
 * result under it, worded by `keys` (bridgeStatus's DEPOSIT_ / WITHDRAW_STATUS_KEYS).
 * `note` explains the wait while it runs; a slow or failed transfer points to the
 * bridge's support, and a stopped follow can be checked again.
 * `completedMessage` words the success in place of `keys.completed`.
 * `withdrawal` ({ toChainId, amountBaseUnit }): follow a withdrawal (see bridgeStatus `pickWithdrawal`).
 * `deliveredTo` ({ chainId, txHash? }): once completed, `txLabel` (e.g. "Delivered
 * to your wallet on Base") and, when one was found on-chain (the bridge gives no
 * usable one), the payout's hash `txHash` linked to that chain's explorer — no
 * hash, nothing under the label. `onCopyHash(linkOrHash)` copies it.
 * `onCompleted()` once it completes; `onSettled()` once it is over — completed,
 * failed or given up on.
 */
export const BridgeTimelineNode = ({
  icon,
  title,
  note,
  keys = DEPOSIT_STATUS_KEYS,
  address,
  chainId = null,
  tokenAddress = null,
  withdrawal = null,
  sentAt,
  completedMessage,
  deliveredTo = null,
  txLabel,
  onCopyHash,
  language,
  onCompleted,
  onSettled
}) => {
  const { transfer, timedOut, checking, check } = useBridgeTransfer({
    depositAddress: address,
    chainId,
    tokenAddress,
    withdrawal,
    sentAt,
    live: true
  })
  const completed = transfer?.status === BRIDGE_STATUS.COMPLETED
  const failed = transfer?.status === BRIDGE_STATUS.FAILED
  const callbacks = useRef({ onCompleted, onSettled })
  callbacks.current = { onCompleted, onSettled }
  useEffect(() => {
    if (completed) callbacks.current.onCompleted?.()
  }, [completed])
  const settled = completed || failed || timedOut
  const payoutHash = completed && deliveredTo?.txHash ? deliveredTo.txHash : null
  const payoutLink = payoutHash ? getUrlExplorerHash(payoutHash, Number(deliveredTo.chainId)) : ''
  useEffect(() => {
    if (settled) callbacks.current.onSettled?.()
  }, [settled])

  return (
    <>
      <TimelineNode
        icon={icon}
        title={title}
        desc={completed || failed ? null : tt(bridgeStatusKey(transfer, timedOut, keys), language)}
        running={checking && !completed && !failed}
      >
        {!!note && !completed && !failed && !timedOut && (
          <MyText selectable className='text-medium' style={timelineStyles.stepDesc}>{note}</MyText>
        )}
        {completed && !!deliveredTo && !!txLabel && <MyText selectable className='text-medium'>{txLabel}</MyText>}
        {!!payoutHash && (
          <TimelineHash
            hash={payoutHash}
            // A chain without a known explorer: the hash is still copyable.
            onOpen={() => (payoutLink ? openExplorerLink(payoutLink) : onCopyHash?.(payoutHash))}
            onCopy={() => onCopyHash?.(payoutLink || payoutHash)}
          />
        )}
        {/* The docs send stuck or compliance-held transfers to the bridge provider. */}
        {timedOut && !failed && <TimelineLink label={tt('predictionBridgeSupport', language)} onPress={() => openLink(BRIDGE_SUPPORT_URL)} />}
        {!completed && !failed && !checking && <TimelineLink label={tt('predictionBridgeCheck', language)} onPress={check} />}
      </TimelineNode>
      {(completed || failed) && (
        <TimelineResult
          success={completed}
          message={completed ? completedMessage || tt(keys.completed, language) : tt(keys.failed, language)}
          language={language}
        />
      )}
      {failed && <TimelineLink label={tt('predictionBridgeSupport', language)} onPress={() => openLink(BRIDGE_SUPPORT_URL)} />}
    </>
  )
}
