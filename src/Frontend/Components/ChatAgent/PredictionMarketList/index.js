import React, { memo, useRef } from 'react'
import { View } from 'react-native'

import MyText from 'frontend/Components/UI/MyText'

import { formatDate, formatUsdCompact, isPast } from '../PredictionShared/format'
import { CardButton, EventImage, LinkedTitle, OptionRow, OutcomeChips, tt } from '../PredictionShared/ui'
import styles from '../PredictionShared/styles'
import { openTradeDrawer } from '../PredictionTrade/openTradeDrawer'
import { readBinaryTrade } from './readTradeMarket'

// The description under the title: what the market asks and how it is decided.
const SUMMARY_LINES = 3

/**
 * One event, in the framed card the market detail's options use: image, title
 * (opening its polymarket.com page), volume and end date, a short description in
 * the turn language (written by the agent; absent → none shown), the leading odds, and
 * a "Details" button that asks the agent for the full event. A binary market
 * shows its two outcomes as toned pills; a multi-option event shows its leading
 * options, one per line.
 *
 * With `onTrade` the pills trade, as the market detail's do: the market is read
 * on tap (the list carries no tokens) and the trade drawer opens on that outcome
 * (on a market closed since, its result and the user's P&L).
 */
const EventCard = ({ event, language, onPick, onTrade }) => {
  const outcomes = Array.isArray(event.outcomes) ? event.outcomes : []
  const date = formatDate(event.endDate)
  const meta = [
    tt('predictionVolume', language, { value: formatUsdCompact(event.volumeUsd) }),
    date ? tt(isPast(event.endDate) ? 'predictionEnded' : 'predictionEnds', language, { date }) : null
  ]
    .filter(Boolean)
    .join(', ')
  const hiddenOptions = event.kind === 'multi' ? Math.max(0, (event.openMarketCount || 0) - outcomes.length) : 0

  return (
    <View style={styles.panel}>
      <View style={styles.headerRow}>
        <EventImage uri={event.image} />
        <View style={styles.headerText}>
          <LinkedTitle title={event.title} url={event.url} />
          <MyText selectable variant='small' style={styles.meta} numberOfLines={1}>
            {meta}
          </MyText>
        </View>
      </View>

      {!!event.summary && (
        <MyText selectable variant='small' style={styles.meta} numberOfLines={SUMMARY_LINES}>
          {event.summary}
        </MyText>
      )}

      {/* An event nobody quotes yet has no real odds — say so rather than
          show the API's 50% placeholder. */}
      {outcomes.length === 0 && (
        <MyText selectable variant='small' style={[styles.meta, styles.muted]}>
          {tt('predictionNoPrice', language)}
        </MyText>
      )}
      {outcomes.length > 0 && event.kind === 'binary' && (
        <OutcomeChips
          outcomes={outcomes}
          language={language}
          onPress={onTrade ? (idx) => onTrade(event, outcomes[idx]) : undefined}
        />
      )}
      {outcomes.length > 0 && event.kind !== 'binary' && (
        <View>
          {outcomes.map((o, idx) => (
            <OptionRow key={`${o.label}-${idx}`} label={o.label} chancePercent={o.chancePercent} />
          ))}
          {hiddenOptions > 0 && (
            <MyText selectable variant='small' style={[styles.meta, styles.muted]}>
              {tt('predictionMoreOptions', language, { count: hiddenOptions })}
            </MyText>
          )}
        </View>
      )}

      <CardButton
        label={event.detailLabel || tt('predictionDetails', language)}
        prompt={event.detailPrompt}
        onPress={onPick}
      />
    </View>
  )
}

/**
 * Prediction markets (Polymarket events) rendered from the `PredictionMarketList`
 * UIPayload of get-prediction-markets — a feed, a category, a search, or the
 * candidates of an ambiguous detail request.
 *
 * props: { sort, category, query, events: [{ title, slug, url, image, endDate,
 *          volumeUsd, volume24hUsd, kind, outcomes: [{ label, chancePercent }],
 *          openMarketCount, detailPrompt, detailLabel, summary? }] }
 */
const PredictionMarketList = ({ props, onSend, language, screenRef }) => {
  // One market read at a time: further taps wait for it rather than stack drawers.
  const reading = useRef(false)
  const events = Array.isArray(props?.events) ? props.events : []
  if (events.length === 0) return null

  const onPick = (prompt) => {
    if (typeof onSend !== 'function' || !prompt) return
    // The prompt may be synthetic English; pin the turn to the payload's language.
    onSend(prompt, language)
  }

  // A tapped outcome: its market read, then the trade drawer on it — on a market
  // closed since, the drawer shows its result and the user's P&L. A market that
  // cannot be read falls back to the event's details, so a tap always answers.
  const onTrade = typeof screenRef?.openDrawer === 'function'
    ? async (event, outcome) => {
      if (reading.current) return
      reading.current = true
      try {
        const found = event.slug ? await readBinaryTrade(event.slug) : null
        const outcomeIndex = found ? found.trade.outcomes.findIndex((o) => o.label === outcome?.label) : -1
        if (!found || outcomeIndex === -1) return onPick(event.detailPrompt)
        openTradeDrawer({
          screenRef,
          language,
          onSend,
          order: {
            eventTitle: event.title,
            marketLabel: found.marketLabel,
            image: event.image,
            market: found.trade,
            outcomeIndex,
            side: 'BUY',
            // A crypto "Up or Down" window: the drawer adds its live panel.
            upDown: event.upDown || null
          }
        })
      } catch (e) {
        onPick(event.detailPrompt)
      } finally {
        reading.current = false
      }
    }
    : undefined

  return (
    <View style={styles.container}>
      {events.map((event, idx) => (
        <EventCard
          key={`${event.slug || event.title}-${idx}`}
          event={event}
          language={language}
          onPick={onPick}
          onTrade={onTrade}
        />
      ))}
    </View>
  )
}

export default memo(PredictionMarketList)
