import React, { memo, useState } from 'react'
import { View, TouchableOpacity } from 'react-native'

import MyText from 'frontend/Components/UI/MyText'

import {
  formatCash,
  formatCents,
  formatShares,
  formatSignedPercent,
  formatSignedUsd,
  formatUsd
} from '../PredictionShared/format'
import { CardButton, EventImage, LinkedTitle, ToneButton, outcomeText, tt } from '../PredictionShared/ui'
import ClaimButton from '../PredictionShared/ClaimButton'
import { openTradeDrawer } from '../PredictionTrade/openTradeDrawer'
import styles from '../PredictionShared/styles'

// Positions shown at first, and how many more each "+N more" tap reveals (N says how many).
const POSITIONS_PAGE = 5

const Stat = ({ label, value, valueStyle }) => (
  <View style={styles.statRow}>
    <MyText selectable style={styles.statLabel}>
      {label}
    </MyText>
    <MyText selectable fontWeight={700} style={[styles.statValue, valueStyle]}>
      {value}
    </MyText>
  </View>
)

/** One holding: market, outcome, shares, entry vs current price, value and P&L. */
const PositionCard = ({ position, wallet, language, onPick, onTrade, nfcProxy }) => {
  const pnlStyle = position.pnlUsd > 0 ? styles.up : position.pnlUsd < 0 ? styles.down : null
  // Only an open holding trades: a resolved winner is claimed, not bought or sold.
  const canTrade = !!onTrade && !!position.tokenId && !position.claimable && position.shares > 0
  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <EventImage uri={position.icon} />
        <View style={styles.headerText}>
          <LinkedTitle title={position.title} url={position.url} />
          <MyText selectable variant='small' style={styles.meta} numberOfLines={1}>
            {`${outcomeText(position.outcome, language)}, ${tt('predictionShares', language, {
              shares: formatShares(position.shares)
            })}`}
          </MyText>
          <MyText selectable variant='small' style={styles.meta} numberOfLines={1}>
            {tt('predictionAvgNow', language, {
              avg: formatCents(position.avgPrice),
              now: formatCents(position.curPrice)
            })}
          </MyText>
          {position.claimable && (
            <MyText selectable variant='small' fontWeight={700} style={styles.badge}>
              {tt('predictionWonClaimable', language)}
            </MyText>
          )}
        </View>
      </View>
      <Stat label={tt('predictionPositionsValue', language)} value={formatUsd(position.valueUsd)} />
      <Stat
        label={tt('predictionPnl', language)}
        value={`${formatSignedUsd(position.pnlUsd)} (${formatSignedPercent(position.pnlPercent)})`}
        valueStyle={pnlStyle}
      />
      <CardButton
        label={position.detailLabel || tt('predictionDetails', language)}
        prompt={position.detailPrompt}
        onPress={onPick}
      />
      {canTrade && (
        // As the trade drawer tones its sides: Buy green, Sell red.
        <View style={styles.chipRow}>
          <ToneButton label={tt('predictionTradeBuy', language)} variant='success' onPress={() => onTrade(position, 'BUY')} />
          <ToneButton label={tt('predictionTradeSell', language)} variant='dangerous' onPress={() => onTrade(position, 'SELL')} />
        </View>
      )}
      {position.claimable && !!position.conditionId && (
        <ClaimButton wallet={wallet} conditionId={position.conditionId} language={language} nfcProxy={nfcProxy} />
      )}
    </View>
  )
}

/**
 * The market of a position, for the trade drawer: both outcomes in the market's
 * order (`outcomeIndex` 0 = the first, e.g. Yes) and the held one selected. A
 * card persisted before the API's opposite outcome was carried has the held
 * outcome only — the drawer then trades just that one.
 */
export const positionMarket = (position) => {
  const held = { label: position.outcome, tokenId: position.tokenId }
  if (!position.oppositeTokenId || !position.oppositeOutcome || position.oppositeTokenId === position.tokenId) {
    return { outcomes: [held], outcomeIndex: 0 }
  }
  const other = { label: position.oppositeOutcome, tokenId: position.oppositeTokenId }
  return position.outcomeIndex === 1
    ? { outcomes: [other, held], outcomeIndex: 1 }
    : { outcomes: [held, other], outcomeIndex: 0 }
}

/**
 * A Polymarket account's holdings, from the `PredictionPortfolio` UIPayload of
 * get-prediction-portfolio: cash, positions value, unclaimed winnings, then
 * each position by value — five at first, "+N more" reveals five more (as the
 * market detail's options).
 *
 * props: { wallet, profileUrl, cashUsd, positionsValueUsd, claimableUsd,
 *          positions: [{ title, outcome, url, icon, shares, avgPrice, curPrice,
 *                        valueUsd, pnlUsd, pnlPercent, claimable, endDate,
 *                        detailPrompt, detailLabel, tokenId, conditionId, outcomeIndex,
 *                        oppositeOutcome, oppositeTokenId }],
 *          totalPositions }
 */
const PredictionPortfolio = ({ props, onSend, language, screenRef }) => {
  const [shownCount, setShownCount] = useState(POSITIONS_PAGE)
  if (!props || typeof props.wallet !== 'string') return null
  const positions = Array.isArray(props.positions) ? props.positions : []

  const onPick = (prompt) => {
    if (typeof onSend !== 'function' || !prompt) return
    onSend(prompt, language)
  }
  // The drawer opens as a fresh trade does: Buy / Sell on BOTH outcomes of the
  // market, on the tapped side and the held outcome.
  const onTrade = typeof screenRef?.openDrawer === 'function'
    ? (position, side) => {
      const trade = positionMarket(position)
      return openTradeDrawer({
        screenRef,
        language,
        onSend,
        order: {
          eventTitle: position.title,
          marketLabel: position.title,
          image: position.icon,
          // The condition id lets the drawer read the market's protocol and fee.
          market: { question: position.title, conditionId: position.conditionId, outcomes: trade.outcomes },
          outcomeIndex: trade.outcomeIndex,
          side
        }
      })
    }
    : undefined

  return (
    <View style={styles.container}>
      <Stat label={tt('predictionCash', language)} value={formatCash(props.cashUsd)} />
      <Stat label={tt('predictionPositionsValue', language)} value={formatUsd(props.positionsValueUsd)} />
      {props.claimableUsd > 0 && (
        <Stat label={tt('predictionClaimable', language)} value={formatUsd(props.claimableUsd)} valueStyle={styles.up} />
      )}

      <View style={styles.divider} />

      {positions.length === 0 && (
        <MyText selectable style={styles.meta}>
          {tt('predictionNoPositions', language)}
        </MyText>
      )}
      {positions.slice(0, shownCount).map((position, idx) => (
        <PositionCard
          key={`${position.title}-${position.outcome}-${idx}`}
          position={position}
          wallet={props.wallet}
          language={language}
          onPick={onPick}
          onTrade={onTrade}
          nfcProxy={screenRef?.nfcProxy}
        />
      ))}

      {positions.length > shownCount && (
        <TouchableOpacity onPress={() => setShownCount((n) => n + POSITIONS_PAGE)} activeOpacity={0.7} style={styles.moreButton}>
          <MyText fontWeight={700} style={styles.link}>
            {/* What this tap reveals: the next five, or the last few. */}
            {tt('predictionMoreMarkets', language, { count: Math.min(POSITIONS_PAGE, positions.length - shownCount) })}
          </MyText>
        </TouchableOpacity>
      )}
    </View>
  )
}

export default memo(PredictionPortfolio)
