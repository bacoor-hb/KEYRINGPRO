import React from 'react'
import { View } from 'react-native'

import images from 'assets/Image'
import I18n, { resolveLocale } from 'assets/Lang'
import { getUrlExplorerHash, handleOpenExplorerHash } from 'common/chain'
import { TX_STATUS } from 'frontend/Hooks/useSendTx'

import { tt } from '../PredictionShared/ui'
import { BridgeTimelineNode, TimelineHash, TimelineNode, TimelineResult, timelineStyles } from '../PredictionShared/Timeline'

/**
 * The deposit from this wallet as the app's transaction timeline (the anatomy
 * and stylesheet of TxStatusTimeline and the setup drawer):
 *
 *     Sending  →  Waiting for confirmation  →  Polymarket deposit  →  Success / Failed
 *
 * `status` / `txHash` / `error` are useDepositSend's; `sent` the transfer
 * (`{ amount, symbol, chainName, chainId, tokenAddress }`); `sentAt` is set
 * once it confirmed, which starts the bridge node. A transfer that fails after
 * it was broadcast (reverted, unconfirmed) ends here as Failed.
 * `onCredited()` once Polymarket credits it; `onSettled()` once the deposit is
 * over — credited, failed or given up on.
 */
export default function DepositTimeline ({ status, txHash, error, sent, sentAt, depositAddress, language, onCopyHash, onCredited, onSettled }) {
  const sendFailed = status === TX_STATUS.ERROR
  const chainId = Number(sent?.chainId)
  const what = tt('predictionDepositSent', language, { amount: sent?.amount, symbol: sent?.symbol, chain: sent?.chainName })

  return (
    <View style={timelineStyles.statusWrap}>
      <TimelineNode
        icon={images.UIV2.icons.icon_send_outline}
        title={tt('sending', language)}
        desc={txHash ? what : tt('predictionDepositSigning', language)}
        running={status === TX_STATUS.SIGNING}
      >
        {!!txHash && (
          <TimelineHash
            hash={txHash}
            onOpen={() => handleOpenExplorerHash(txHash, chainId)}
            onCopy={() => onCopyHash?.(getUrlExplorerHash(txHash, chainId) || txHash)}
          />
        )}
      </TimelineNode>

      {!!txHash && (
        <TimelineNode
          icon={images.UIV2.icons.icon_waiting_for_confirm_outline}
          title={I18n.t('Initial.waitingCofirmation', { locale: resolveLocale(language) })}
          running={status === TX_STATUS.CONFIRMING}
        />
      )}

      {sendFailed && <TimelineResult success={false} message={error || tt('txFailedDesc', language)} language={language} />}

      {!!sentAt && !sendFailed && (
        <BridgeTimelineNode
          icon={images.UIV2.icons.deposit_white}
          title={tt('predictionBridgeTitle', language)}
          note={tt('predictionDepositOnTheWay', language)}
          address={depositAddress}
          chainId={sent.chainId}
          tokenAddress={sent.tokenAddress}
          sentAt={sentAt}
          language={language}
          onCompleted={onCredited}
          onSettled={onSettled}
        />
      )}
    </View>
  )
}
