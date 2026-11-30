import React, { memo } from 'react'
import { View, TouchableOpacity } from 'react-native'

import MyText from 'frontend/Components/UI/MyText'

import { activityKey, formatCents, formatDate, formatShares, formatUsd } from '../PredictionShared/format'
import { LinkedTitle, openLink, outcomeText, tt } from '../PredictionShared/ui'
import styles from '../PredictionShared/styles'

/** Unix seconds past this (year 5138) cannot be a real entry, and would not make a valid Date. */
const MAX_UNIX_SECONDS = 1e11

/** One history entry: what happened, on which market and outcome, how much, when. */
const ActivityRow = ({ item, language }) => {
  const key = activityKey(item.type, item.side)
  const what = key ? tt(key, language) : item.type
  const isTrade = item.type === 'TRADE'
  // Guarded: an invalid timestamp would make toISOString throw and take the
  // whole bubble down with it.
  const when =
    Number.isFinite(item.timestamp) && item.timestamp > 0 && item.timestamp < MAX_UNIX_SECONDS
      ? formatDate(new Date(item.timestamp * 1000).toISOString())
      : null
  const detail = isTrade
    ? tt('predictionActivityTrade', language, { shares: formatShares(item.shares), price: formatCents(item.price) })
    : null
  const sold = isTrade && item.side === 'SELL'

  return (
    <View style={styles.card}>
      <View style={styles.statRow}>
        <MyText selectable fontWeight={700} style={sold ? styles.down : styles.up}>
          {item.outcome ? `${what} ${outcomeText(item.outcome, language)}` : what}
        </MyText>
        <MyText selectable fontWeight={700} style={styles.statValue}>
          {formatUsd(item.usd)}
        </MyText>
      </View>
      {!!item.title && <LinkedTitle title={item.title} url={item.url} />}
      <MyText selectable variant='small' style={styles.meta} numberOfLines={1}>
        {[detail, when].filter(Boolean).join(', ')}
      </MyText>
      {!!item.txUrl && (
        <TouchableOpacity onPress={() => openLink(item.txUrl)} activeOpacity={0.7}>
          <MyText style={[styles.meta, styles.link]}>
            {tt('predictionViewTx', language)}
          </MyText>
        </TouchableOpacity>
      )}
    </View>
  )
}

/**
 * A Polymarket account's recent history, from the `PredictionActivity`
 * UIPayload of get-prediction-activity — buys, sells, claimed winnings,
 * splits / merges / conversions and rewards, newest first.
 *
 * props: { wallet, items: [{ type, side, title, outcome, url, shares, usd,
 *                            price, timestamp, txUrl }] }
 */
const PredictionActivity = ({ props, language }) => {
  const items = Array.isArray(props?.items) ? props.items : []
  if (items.length === 0) return null
  return (
    <View style={styles.container}>
      {items.map((item, idx) => (
        <ActivityRow key={`${item.txUrl || item.title}-${item.timestamp}-${idx}`} item={item} language={language} />
      ))}
    </View>
  )
}

export default memo(PredictionActivity)
