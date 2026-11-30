import React, { useEffect, useState } from 'react'
import { View } from 'react-native'

import MyText from 'frontend/Components/UI/MyText'

import { formatCents, formatShares, formatSignedPercent, formatSignedUsd, formatUsd } from '../PredictionShared/format'
import { outcomeText, tt } from '../PredictionShared/ui'
import ClaimButton from '../PredictionShared/ClaimButton'
import { readMarketPositions } from './marketResult'
import styles from './styles'

const toneOf = (value) => (value > 0 ? styles.win : value < 0 ? styles.lose : null)

/**
 * What a closed market shows in the trade drawer, in place of the order form:
 * - the result: "Result: <winner>" once resolved, else that it ended and the
 *   result is on its way (`showWinner` false: an "Up or Down" panel above
 *   already says it);
 * - the user's shares in it, open or closed — sold, redeemed (by hand or by
 *   Polymarket's AutoRedeemer) or still held: per outcome the shares, average
 *   price and P&L, then the total spent and P&L; a winner not redeemed yet
 *   offers "Claim winnings". Shown only once a position is found: never held,
 *   still reading or a failed read show the result alone.
 *
 * `wallet` is the Polymarket account wallet (null: no account — only the result).
 */
export default function MarketResultPanel ({ conditionId, winnerLabel, resolved, showWinner = true, wallet, language, nfcProxy }) {
  const t = (key, opts) => tt(key, language, opts)
  // The user's result in this market; null until a position is found.
  const [summary, setSummary] = useState(null)

  useEffect(() => {
    if (!wallet || !conditionId) return undefined
    let current = true
    readMarketPositions(wallet, conditionId)
      .then((next) => current && setSummary(next))
      // Not known: the result alone, as for a market never traded.
      .catch(() => {})
    return () => {
      current = false
    }
  }, [wallet, conditionId])

  const result = !showWinner
    ? null
    : resolved && winnerLabel
      ? (
        <MyText selectable fontWeight={700} style={[styles.resultTitle, styles.win]}>
          {t('predictionUpDownResult', { outcome: outcomeText(winnerLabel, language) })}
        </MyText>
      )
      : <MyText selectable style={styles.notice}>{t(resolved === false ? 'predictionEndedResolving' : 'predictionClosed')}</MyText>

  return (
    <View>
      {result}
      {!!summary && (
        <>
          <MyText selectable fontWeight={700} style={styles.resultSection}>{t('predictionResultYours')}</MyText>
          {summary.outcomes.map((o) => (
            <View key={`${o.outcome}-${o.outcomeIndex}`} style={styles.row}>
              <View style={styles.resultOutcome}>
                <MyText selectable fontWeight={700} style={styles.value}>{outcomeText(o.outcome, language)}</MyText>
                <MyText selectable variant='small' style={styles.label}>
                  {t('predictionResultBought', { shares: formatShares(o.shares), avg: formatCents(o.avgPrice) })}
                </MyText>
              </View>
              <MyText selectable fontWeight={700} style={[styles.value, toneOf(o.pnl)]}>{formatSignedUsd(o.pnl)}</MyText>
            </View>
          ))}
          <View style={styles.divider} />
          <View style={styles.row}>
            <MyText selectable style={styles.label}>{t('predictionResultSpent')}</MyText>
            <MyText selectable fontWeight={700} style={styles.value}>{formatUsd(summary.cost)}</MyText>
          </View>
          <View style={styles.row}>
            <MyText selectable style={styles.label}>{t('predictionPnl')}</MyText>
            <MyText selectable fontWeight={700} style={[styles.value, toneOf(summary.pnl)]}>
              {summary.pnlPercent === null
                ? formatSignedUsd(summary.pnl)
                : `${formatSignedUsd(summary.pnl)} (${formatSignedPercent(summary.pnlPercent)})`}
            </MyText>
          </View>
          {summary.claimable && (
            <ClaimButton wallet={wallet} conditionId={conditionId} language={language} nfcProxy={nfcProxy} />
          )}
        </>
      )}
    </View>
  )
}
