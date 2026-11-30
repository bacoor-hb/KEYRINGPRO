import React from 'react'
import { View } from 'react-native'
import BigNumber from 'bignumber.js'

import MyText from 'frontend/Components/UI/MyText'

import { formatChance, formatChangePoints, formatUsdCompact } from '../PredictionShared/format'
import { EventImage, ToneButton, buyableOutcomes, outcomeText, outcomeVariant, tt } from '../PredictionShared/ui'
import sharedStyles from '../PredictionShared/styles'
import styles from './styles'

/** An outcome's price in cents, one decimal as polymarket.com shows it: 47 → "47.0¢". */
const cents = (chancePercent) => {
  const bn = BigNumber(chancePercent)
  return bn.isFinite() ? `${bn.decimalPlaces(1, BigNumber.ROUND_DOWN).toFixed(1)}¢` : '—'
}

/**
 * One option of a multi-option event as a card, like polymarket.com's: its
 * image (when the option has one), label and volume, its chance large on the
 * right (with the 24 h move under it), then a Buy button per outcome.
 * `onBuy(outcomeIndex)` opens the trade drawer; without it the buttons only show prices.
 */
const OptionCard = ({ market, language, onBuy }) => {
  const outcomes = Array.isArray(market.outcomes) ? market.outcomes : []
  // An unpriced option shows a dash, never the API's 50% placeholder.
  const chance = outcomes.length > 0 ? outcomes[0].chancePercent : null
  const change = formatChangePoints(market.oneDayChangePoints)
  // Tradable without a displayed price still gets its Buy buttons, unpriced.
  const buyable = buyableOutcomes(market)
  return (
    <View style={sharedStyles.panel}>
      <View style={styles.head}>
        <EventImage uri={market.image} />
        <View style={styles.headText}>
          <MyText selectable fontWeight={700} numberOfLines={2} style={sharedStyles.title}>
            {market.label}
          </MyText>
          <MyText selectable variant='small' style={sharedStyles.meta}>
            {tt('predictionVolume', language, { value: formatUsdCompact(market.volumeUsd || '—') })}
          </MyText>
        </View>
        <View style={styles.chanceBox}>
          <MyText selectable variant='subTitle' style={sharedStyles.title}>{formatChance(chance)}</MyText>

          <MyText selectable variant='small' style={market.oneDayChangePoints > 0 ? sharedStyles.up : sharedStyles.down}>
            {change}
          </MyText>

        </View>
      </View>

      {buyable.length > 0 && (
        <View style={sharedStyles.chipRow}>
          {buyable.map((o, idx) => (
            // "Buy Yes 47.0¢", as the app's glass button toned by outcome — the price never cut.
            <ToneButton
              key={`${o.label}-${idx}`}
              label={tt('predictionTradeBuyOutcome', language, { outcome: outcomeText(o.label, language) })}
              value={typeof o.chancePercent === 'number' ? cents(o.chancePercent) : null}
              variant={outcomeVariant(o.label)}
              onPress={onBuy ? () => onBuy(idx) : undefined}
            />
          ))}
        </View>
      )}
    </View>
  )
}

export default OptionCard
