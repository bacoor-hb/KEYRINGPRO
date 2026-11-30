import React, { memo } from 'react'
import { View } from 'react-native'

import MyText from 'frontend/Components/UI/MyText'

import { formatShares, formatUsd } from '../PredictionShared/format'
import { EventImage, LinkedTitle, PillButton, outcomeText, tt } from '../PredictionShared/ui'
import styles from '../PredictionShared/styles'
import { openTradeDrawer } from '../PredictionTrade/openTradeDrawer'

/**
 * An order the user asked for in chat, from the `PredictionTradeCard`
 * UIPayload of open-prediction-trade. Deliberately carries NO price: the price
 * is live, so the card only says what is prepared and opens the trade drawer,
 * where the order is quoted on the live book and confirmed.
 *
 * props: { eventTitle, eventSlug, url, image, marketLabel,
 *          market: { question, conditionId, negRisk, outcomes: [{ label, tokenId }] },
 *          outcomeIndex, side, amount, sellAll, signer, wallet, endDate }
 */
const PredictionTradeCard = ({ props, language, onSend, screenRef }) => {
  if (!props || !props.market || !Array.isArray(props.market.outcomes)) return null
  const outcome = outcomeText(props.market.outcomes[props.outcomeIndex]?.label, language)
  const buy = props.side !== 'SELL'
  const amount = props.sellAll
    ? tt('predictionTradeAllShares', language)
    : props.amount
      ? buy
        ? formatUsd(Number(props.amount))
        : tt('predictionShares', language, { shares: formatShares(Number(props.amount)) })
      : null

  const open = () =>
    openTradeDrawer({
      screenRef,
      language,
      onSend,
      order: {
        signer: props.signer,
        eventTitle: props.eventTitle,
        marketLabel: props.marketLabel,
        image: props.image,
        market: props.market,
        outcomeIndex: props.outcomeIndex,
        side: props.side,
        amount: props.amount,
        sellAll: props.sellAll
      }
    })

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <EventImage uri={props.image} />
        <View style={styles.headerText}>
          <LinkedTitle title={props.marketLabel || props.eventTitle} url={props.url} />
          {props.marketLabel !== props.eventTitle && (
            <MyText selectable variant='small' style={styles.meta} numberOfLines={1}>{props.eventTitle}</MyText>
          )}
        </View>
      </View>
      <MyText selectable fontWeight={700} style={styles.sectionTitle}>
        {tt(buy ? 'predictionTradeBuyOutcome' : 'predictionTradeSellOutcome', language, { outcome })}
        {amount ? `, ${amount}` : ''}
      </MyText>
      <MyText selectable style={styles.meta}>{tt('predictionTradeCardHint', language)}</MyText>
      <PillButton label={tt('predictionTradeReview', language)} onPress={open} />
    </View>
  )
}

export default memo(PredictionTradeCard)
