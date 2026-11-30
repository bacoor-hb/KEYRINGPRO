import React, { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'

import images from 'assets/Image'

import { formatCash, formatUsd } from '../PredictionShared/format'
import { openLink, tt } from '../PredictionShared/ui'
import { BridgeTimelineNode, TimelineHash, TimelineNode, timelineStyles } from '../PredictionShared/Timeline'
import { WITHDRAW_STATUS_KEYS } from '../PredictionDepositCard/bridgeStatus'
import { POLYGONSCAN_TX, formatTokenAmount, withdrawalTracking } from './format'
import { refreshReceived } from './refreshReceived'
import { findDeliveryTx } from './deliveryTx'

/**
 * The withdrawal as the app's transaction timeline (the anatomy and stylesheet
 * of TxStatusTimeline and the deposit drawer):
 *
 *     Sending  →  Bridging to your wallet  →  Success / Failed
 *
 * While it is signed and relayed (gasless, one signature) the Sending node runs;
 * `result` (the drawer's sent withdrawal: `{ amount, destination, bridgeAddress,
 * transactionHash, sentAt }`) adds its (Polygon) hash and starts the bridge's node,
 * which, once the funds arrive, adds the payout's hash on the destination chain
 * (found on-chain, `findDeliveryTx`) linked to its explorer — none found, no hash.
 * Delivered, it says what arrived as the route was quoted (`result.estOutputAmount`,
 * the token amount — every token alike; `result.estOutputUsd` only when the quote had none).
 * `onSettled()` once it is over — delivered, failed or given up on.
 */
export default function WithdrawTimeline ({ result, language, onCopyHash, onSettled }) {
  // The payout's hash on the destination chain: looked for once delivered.
  const [payoutHash, setPayoutHash] = useState(null)
  const mounted = useRef(true)
  useEffect(() => () => {
    mounted.current = false
  }, [])
  const onDelivered = () => {
    // Delivered: the wallet's Home balance re-reads what arrived (as after a Send).
    refreshReceived(result)
    findDeliveryTx({
      chainId: result.destination?.chainId,
      tokenAddress: result.destination?.tokenAddress,
      recipient: result.recipient,
      sentAt: result.sentAt,
      expectedBaseUnit: result.estOutputBaseUnit
    })
      .then((txHash) => mounted.current && setPayoutHash(txHash || null))
      .catch((error) => {
        // No hash → nothing shown; say why in dev (an RPC refusing the range, …).
        if (__DEV__) console.warn('[prediction-withdraw] payout hash lookup failed', error?.message || error)
      })
  }
  const hash = result?.transactionHash
  const link = hash ? `${POLYGONSCAN_TX}${hash}` : null
  const receivedAmount = result?.estOutputAmount
    ? formatTokenAmount(result.estOutputAmount)
    : typeof result?.estOutputUsd === 'number' ? formatUsd(result.estOutputUsd) : null
  const received = receivedAmount !== null
    ? tt('predictionWithdrawReceived', language, {
      amount: receivedAmount,
      symbol: result.destination?.symbol || '',
      chain: result.destination?.chainName || ''
    })
    : null

  return (
    <View style={timelineStyles.statusWrap}>
      <TimelineNode
        icon={images.UIV2.icons.icon_send_outline}
        title={tt('sending', language)}
        // What THIS node's hash is: the pUSD leaving the account on Polygon — not the
        // destination's token (that one arrives in the bridge's node, with its own hash).
        desc={result
          // Every digit sent (pUSD has 6): "$3.905922", not a cut "$3.90".
          ? tt('predictionWithdrawSentPolygon', language, { amount: formatCash(Number(result.amount)) })
          : tt('predictionDepositSigning', language)}
        running={!result}
      >
        {!!hash && <TimelineHash hash={hash} onOpen={() => openLink(link)} onCopy={() => onCopyHash?.(link)} />}
      </TimelineNode>

      {!!result?.bridgeAddress && (
        <BridgeTimelineNode
          icon={images.UIV2.icons.exchange_white}
          title={tt('predictionWithdrawDelivery', language)}
          note={tt('predictionWithdrawOnTheWay', language)}
          keys={WITHDRAW_STATUS_KEYS}
          address={result.bridgeAddress}
          // Done only once the bridge's delivery leg (not its pUSD unwrap) completes.
          withdrawal={withdrawalTracking(result)}
          sentAt={result.sentAt}
          completedMessage={received}
          // Delivered: the payout's hash on the destination chain, when found (the bridge's
          // own `txHash` is no on-chain hash) — none, nothing under the label.
          deliveredTo={{ txHash: payoutHash, chainId: result.destination?.chainId }}
          txLabel={tt('predictionWithdrawDeliveredOn', language, { chain: result.destination?.chainName || '' })}
          onCopyHash={onCopyHash}
          language={language}
          onCompleted={onDelivered}
          onSettled={onSettled}
        />
      )}
    </View>
  )
}
