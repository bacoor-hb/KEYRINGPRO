import { StyleSheet } from 'react-native'
import { pixelByWidth, pixelByHeight, fontSize, Colors } from 'common/styles'

const styles = StyleSheet.create({
  title: {
    color: Colors.WHITE
  },
  meta: {
    color: Colors.TEXT_MEDIUM,
    marginTop: pixelByHeight(2)
  },
  // The option picked, under the event title: "↑ $110".
  pick: {
    color: Colors.WHITE,
    marginTop: pixelByHeight(4)
  },
  tabs: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.NOT_ACTIVE
  },
  tab: {
    paddingVertical: pixelByHeight(8),
    marginRight: pixelByWidth(20),
    borderBottomWidth: 2,
    borderBottomColor: 'transparent'
  },
  tabActive: {
    borderBottomColor: Colors.WHITE
  },
  tabText: {
    color: Colors.TEXT_MEDIUM
  },
  tabTextActive: {
    color: Colors.WHITE
  },
  outcomes: {
    flexDirection: 'row',
    gap: pixelByWidth(8),
    marginTop: pixelByHeight(14)
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: pixelByHeight(8)
  },
  label: {
    color: Colors.TEXT_MEDIUM
  },
  value: {
    color: Colors.WHITE
  },
  win: {
    color: Colors.GREEN_TEXT
  },
  lose: {
    color: Colors.RED_TEXT
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Colors.NOT_ACTIVE,
    marginVertical: pixelByHeight(12)
  },
  // Space between an amount field and what follows, where the app's Withdraw /
  // Send drawers put no line under the balance.
  sectionGap: {
    height: pixelByHeight(12)
  },
  notice: {
    color: Colors.TEXT_MEDIUM,
    marginTop: pixelByHeight(10)
  },
  error: {
    color: Colors.RED_TEXT,
    marginTop: pixelByHeight(10)
  },
  link: {
    color: Colors.BRAND,
    marginTop: pixelByHeight(10)
  },
  result: {
    alignItems: 'center',
    marginTop: pixelByHeight(12)
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: pixelByHeight(20)
  },
  // ---- "Up or Down" panel (UpDownPanel): price to beat | current price | time left,
  // then, once the window is over, "determining winner…" and the result.
  upDownPriceRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginTop: pixelByHeight(12)
  },
  upDownPriceBlock: {
    flexShrink: 1,
    minWidth: 0
  },
  upDownPriceLabelRow: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  upDownPriceLabel: {
    color: Colors.TEXT_MEDIUM
  },
  upDownPriceValue: {
    color: Colors.WHITE
  },
  upDownPriceDivider: {
    width: StyleSheet.hairlineWidth,
    alignSelf: 'stretch',
    backgroundColor: Colors.TEXT_LOW,
    marginHorizontal: pixelByWidth(10)
  },
  // The current price in polymarket.com's orange, its move beside the label.
  upDownCurrentLabel: {
    color: Colors.ORANGE
  },
  upDownCurrentValue: {
    color: Colors.ORANGE
  },
  upDownMove: {
    marginLeft: pixelByWidth(6)
  },
  upDownUp: {
    color: Colors.GREEN_TEXT
  },
  upDownDown: {
    color: Colors.RED_TEXT
  },
  upDownCountdown: {
    flexDirection: 'row',
    marginLeft: 'auto',
    paddingLeft: pixelByWidth(10)
  },
  upDownCountdownValue: {
    color: Colors.RED_TEXT,
    textAlign: 'center'
  },
  upDownCountdownDigit: {
    width: fontSize(13)
  },
  upDownCountdownColon: {
    width: fontSize(7)
  },
  upDownResolving: {
    alignItems: 'center',
    marginTop: pixelByHeight(16),
    paddingVertical: pixelByHeight(8),
    gap: pixelByHeight(6)
  },
  upDownResolvingTitle: {
    color: Colors.WHITE,
    textAlign: 'center'
  },
  upDownResolvingNote: {
    color: Colors.TEXT_MEDIUM,
    textAlign: 'center'
  },
  upDownResult: {
    marginTop: pixelByHeight(12)
  },
  // ---- A closed market's result (MarketResultPanel): the winner, then the
  // user's shares in it and their P&L.
  resultTitle: {
    marginTop: pixelByHeight(12)
  },
  resultSection: {
    color: Colors.WHITE,
    marginTop: pixelByHeight(16)
  },
  resultOutcome: {
    flexShrink: 1,
    marginRight: pixelByWidth(10)
  }
})
export default styles
