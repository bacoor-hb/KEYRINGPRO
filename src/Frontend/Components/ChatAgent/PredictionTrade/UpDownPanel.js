import React from 'react'
import { View, ActivityIndicator } from 'react-native'

import MyText from 'frontend/Components/UI/MyText'
import { Colors } from 'common/styles'

import { tt } from '../PredictionShared/ui'
import { UP_DOWN_PHASE } from './useUpDownLive'
import styles from './styles'

/** A crypto price as polymarket.com prints it: rounded to the cent, thousands grouped. */
export const formatCryptoPrice = (value) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
  const [whole, cents] = Math.abs(value).toFixed(2).split('.')
  return `${value < 0 ? '-' : ''}$${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${cents}`
}

const pad = (n) => String(n).padStart(2, '0')

const PriceBlock = ({ label, value, labelStyle, valueStyle, extra }) => (
  <View style={styles.upDownPriceBlock}>
    <View style={styles.upDownPriceLabelRow}>
      <MyText selectable variant='small' style={[styles.upDownPriceLabel, labelStyle]} numberOfLines={1}>{label}</MyText>
      {extra}
    </View>
    <MyText selectable fontWeight={700} fontSize={19} style={[styles.upDownPriceValue, valueStyle]} numberOfLines={1} adjustsFontSizeToFit>
      {formatCryptoPrice(value)}
    </MyText>
  </View>
)

/**
 * The live panel of an "Up or Down" window in the trade drawer, as polymarket.com
 * draws it on the market's page:
 * - running: price to beat | current price (its move from the price to beat,
 *   green up / red down) and the time left, MIN : SECS;
 * - over, result not in yet: "determining winner…" and that the market ended;
 * - result in: the winner, the price to beat and the final price.
 */
export default function UpDownPanel ({ live, language }) {
  if (!live) return null

  if (live.phase === UP_DOWN_PHASE.RESOLVING) {
    return (
      <View style={styles.upDownResolving}>
        <ActivityIndicator color={Colors.BRAND} />
        <MyText selectable fontWeight={700} style={styles.upDownResolvingTitle}>{tt('predictionDeterminingWinner', language)}</MyText>
        <MyText selectable variant='small' style={styles.upDownResolvingNote}>{tt('predictionEndedResolving', language)}</MyText>
      </View>
    )
  }

  if (live.phase === UP_DOWN_PHASE.RESOLVED) {
    const up = live.winner === 'Up'
    return (
      <View>
        <MyText selectable fontWeight={700} style={[styles.upDownResult, up ? styles.upDownUp : styles.upDownDown]}>
          {`${up ? '▲' : '▼'} ${tt('predictionUpDownResult', language, { outcome: live.winner })}`}
        </MyText>
        <View style={styles.upDownPriceRow}>
          <PriceBlock label={tt('predictionPriceToBeat', language)} value={live.priceToBeat} />
          <View style={styles.upDownPriceDivider} />
          <PriceBlock
            label={tt('predictionFinalPrice', language)}
            value={live.finalPrice}
            valueStyle={up ? styles.upDownUp : styles.upDownDown}
          />
        </View>
      </View>
    )
  }

  const move = typeof live.currentPrice === 'number' && typeof live.priceToBeat === 'number'
    ? live.currentPrice - live.priceToBeat
    : null
  const seconds = live.secondsLeft ?? 0
  return (
    <View style={styles.upDownPriceRow}>
      <PriceBlock label={tt('predictionPriceToBeat', language)} value={live.priceToBeat} />
      <View style={styles.upDownPriceDivider} />
      <PriceBlock
        label={tt('predictionCurrentPrice', language)}
        labelStyle={styles.upDownCurrentLabel}
        valueStyle={styles.upDownCurrentValue}
        value={live.currentPrice}
        extra={move === null ? null : (
          <MyText selectable variant='small' fontWeight={700} style={[styles.upDownMove, move >= 0 ? styles.upDownUp : styles.upDownDown]}>
            {`${move >= 0 ? '▲' : '▼'} ${formatCryptoPrice(Math.abs(move)).replace(/\.\d+$/, '')}`}
          </MyText>
        )}
      />
      {/* One fixed-width cell per character: the fonts' digits are proportional,
          so a plain "MM:SS" string would shift every tick. */}
      <View style={styles.upDownCountdown}>
        {`${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`.split('').map((char, index) => (
          <MyText
            key={index}
            fontWeight={700}
            fontSize={19}
            style={[styles.upDownCountdownValue, char === ':' ? styles.upDownCountdownColon : styles.upDownCountdownDigit]}
          >
            {char}
          </MyText>
        ))}
      </View>
    </View>
  )
}
