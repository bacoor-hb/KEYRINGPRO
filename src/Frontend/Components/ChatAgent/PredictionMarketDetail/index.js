import React, { memo, useState } from 'react'
import { View, TouchableOpacity } from 'react-native'

import MyText from 'frontend/Components/UI/MyText'

import { formatDate, formatUsdCompact, isPast } from '../PredictionShared/format'
import { EventImage, LinkedTitle, OutcomeChips, buyableOutcomes, tt } from '../PredictionShared/ui'
import { openTradeDrawer } from '../PredictionTrade/openTradeDrawer'
import styles from '../PredictionShared/styles'
import OptionCard from './OptionCard'

const RULES_PREVIEW_LINES = 3
// Options shown at first, and how many more each "+N more" tap reveals (N says how many).
const OPTIONS_PAGE = 5

/**
 * One prediction market (Polymarket event) in full, from the
 * `PredictionMarketDetail` UIPayload of get-prediction-market-detail: every
 * open option with its chance and 24 h move, volume, liquidity, deadline and
 * the resolution rules.
 *
 * props: { title, slug, url, image, description, resolutionSource, endDate,
 *          volumeUsd, volume24hUsd, liquidityUsd, negRisk,
 *          markets: [{ label, outcomes: [{ label, chancePercent }], volumeUsd,
 *                      oneDayChangePoints, trade: { question, conditionId, negRisk,
 *                      outcomes: [{ label, tokenId }] } | null }],
 *          hiddenMarketCount }
 *
 * Several markets are shown as option cards (OptionCard), five at first; "+N
 * more" reveals five more of those in the payload. A row with `trade` is
 * tradable: its outcomes (single market) or its card's Buy buttons open the
 * trade drawer — with `screenRef` to host it.
 */
const PredictionMarketDetail = ({ props, language, screenRef, onSend }) => {
  const [rulesOpen, setRulesOpen] = useState(false)
  const [shownCount, setShownCount] = useState(OPTIONS_PAGE)
  if (!props || typeof props.title !== 'string') return null

  const markets = Array.isArray(props.markets) ? props.markets : []
  const date = formatDate(props.endDate)
  const meta = [
    tt('predictionVolume', language, { value: formatUsdCompact(props.volumeUsd) }),
    tt('predictionVolume24h', language, { value: formatUsdCompact(props.volume24hUsd) }),
    tt('predictionLiquidity', language, { value: formatUsdCompact(props.liquidityUsd) })
  ].join(', ')
  // A single market is one question: its two outcomes side by side. Several
  // markets are the options of one event: one line each.
  const single = markets.length === 1
  const canTrade = typeof screenRef?.openDrawer === 'function'
  const trade = (m, outcomeIndex) =>
    openTradeDrawer({
      screenRef,
      language,
      onSend,
      order: {
        eventTitle: props.title,
        marketLabel: m.label,
        image: props.image,
        market: m.trade,
        outcomeIndex,
        side: 'BUY'
      }
    })

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <EventImage uri={props.image} />
        <View style={styles.headerText}>
          <LinkedTitle title={props.title} url={props.url} variant='subTitle' />
          <MyText selectable variant='small' style={styles.meta}>
            {meta}
          </MyText>
          {!!date && (
            <MyText selectable variant='small' style={styles.meta}>
              {tt(isPast(props.endDate) ? 'predictionEnded' : 'predictionEnds', language, { date })}
            </MyText>
          )}
        </View>
      </View>

      <View style={styles.divider} />

      {markets.length === 0 && (
        <MyText selectable style={styles.meta}>
          {tt('predictionClosed', language)}
        </MyText>
      )}
      {single && buyableOutcomes(markets[0]).length > 0 && (
        <OutcomeChips
          outcomes={buyableOutcomes(markets[0])}
          language={language}
          onPress={canTrade && markets[0].trade ? (idx) => trade(markets[0], idx) : undefined}
        />
      )}
      {single && buyableOutcomes(markets[0]).length === 0 && (
        <MyText selectable variant='small' style={[styles.meta, styles.muted]}>
          {tt('predictionNoPrice', language)}
        </MyText>
      )}
      {!single &&
        markets.slice(0, shownCount).map((m, idx) => (
          <OptionCard
            key={`${m.label}-${idx}`}
            market={m}
            language={language}
            onBuy={canTrade && m.trade ? (outcomeIndex) => trade(m, outcomeIndex) : undefined}
          />
        ))}
      {!single && markets.length > shownCount && (
        <TouchableOpacity onPress={() => setShownCount((n) => n + OPTIONS_PAGE)} activeOpacity={0.7} style={styles.moreButton}>
          <MyText fontWeight={700} style={styles.link}>
            {/* What this tap reveals: the next five, or the last few. */}
            {tt('predictionMoreMarkets', language, { count: Math.min(OPTIONS_PAGE, markets.length - shownCount) })}
          </MyText>
        </TouchableOpacity>
      )}

      {!!props.description && (
        <View>
          <View style={styles.divider} />
          <MyText selectable fontWeight={700} style={styles.title}>
            {tt('predictionRules', language)}
          </MyText>
          <MyText
            selectable
            variant='small'
            style={styles.meta}
            numberOfLines={rulesOpen ? undefined : RULES_PREVIEW_LINES}
          >
            {props.description}
          </MyText>
          <TouchableOpacity onPress={() => setRulesOpen((open) => !open)} activeOpacity={0.7}>
            <MyText style={[styles.meta, styles.link]}>
              {tt(rulesOpen ? 'predictionShowLess' : 'predictionShowMore', language)}
            </MyText>
          </TouchableOpacity>
          {/* The source is shown, not linked: it can be any site, and only
              polymarket.com / polygonscan.com links are opened from chat. */}
          {!!props.resolutionSource && (
            <MyText selectable variant='small' style={[styles.meta, styles.muted]} numberOfLines={2}>
              {`${tt('predictionResolutionSource', language)}: ${props.resolutionSource}`}
            </MyText>
          )}
        </View>
      )}
    </View>
  )
}

export default memo(PredictionMarketDetail)
