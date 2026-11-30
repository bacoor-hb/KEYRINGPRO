import { StyleSheet } from 'react-native'
import { pixelByWidth, pixelByHeight, Colors, sizeImageSquare } from 'common/styles'

const IMAGE_SIZE = sizeImageSquare(40)

// Shared by every prediction card, so a market reads the same in a list, in
// its detail, in a portfolio and in a history.
const styles = StyleSheet.create({
  container: {
    alignSelf: 'stretch',
    marginTop: pixelByHeight(6)
  },
  // No frame and no fill, like the lending list: the cards read as one list
  // rather than as a stack of separate answers.
  card: {
    marginBottom: pixelByHeight(20)
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start'
  },
  image: {
    width: IMAGE_SIZE,
    height: IMAGE_SIZE,
    borderRadius: pixelByWidth(8),
    marginRight: pixelByWidth(10),
    backgroundColor: Colors.BG_BOX_SMALL
  },
  headerText: {
    flex: 1,
    flexShrink: 1
  },
  title: {
    color: Colors.WHITE
  },
  link: {
    color: Colors.BRAND,
    textDecorationLine: 'underline'
  },
  meta: {
    color: Colors.TEXT_MEDIUM,
    marginTop: pixelByHeight(2)
  },
  // An option and its chance on one line: the label takes the room, the chance
  // sits right-aligned so a column of chances lines up for comparison.
  outcomeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: pixelByHeight(6)
  },
  outcomeLabel: {
    flex: 1,
    flexShrink: 1,
    color: Colors.WHITE,
    marginRight: pixelByWidth(8)
  },
  outcomeChance: {
    color: Colors.WHITE,
    minWidth: pixelByWidth(44),
    textAlign: 'right'
  },
  change: {
    marginLeft: pixelByWidth(8),
    minWidth: pixelByWidth(52),
    textAlign: 'right'
  },
  up: {
    color: Colors.GREEN_TEXT
  },
  down: {
    color: Colors.RED_TEXT
  },
  muted: {
    color: Colors.TEXT_LOW
  },
  // The framed card every prediction list draws its items in (market list
  // events, market detail options): one look across the chat's prediction cards.
  panel: {
    marginTop: pixelByHeight(10),
    padding: pixelByWidth(12),
    borderRadius: pixelByWidth(14),
    backgroundColor: Colors.BG_INPUT_FIELD
  },
  // Toned glass buttons side by side: a market's outcomes, an option's or a position's Buy / Sell.
  chipRow: {
    flexDirection: 'row',
    gap: pixelByWidth(8),
    marginTop: pixelByHeight(12)
  },
  // A toned glass button (ToneButton): MyButton's pill, filling its share of the row.
  outcomeSurface: {
    paddingHorizontal: pixelByWidth(8)
  },
  outcomeStatic: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  // Label + value on one line: the label gives way ("…"), the value never does.
  toneContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    maxWidth: '100%',
    gap: pixelByWidth(6)
  },
  toneLabel: {
    flexShrink: 1
  },
  toneValue: {
    flexShrink: 0
  },
  outcomeButtonText: {
    color: Colors.WHITE
  },
  // The side not picked (trade drawer): plain glass, quieter label.
  outcomeButtonTextIdle: {
    color: Colors.TEXT_MEDIUM
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Colors.NOT_ACTIVE,
    marginVertical: pixelByHeight(10)
  },
  // Same pill as the lending cards and the message-level action buttons: it
  // does the same thing — submits a prompt as the next turn.
  buttonWrap: {
    marginTop: pixelByHeight(10)
  },
  button: {
    minHeight: sizeImageSquare(44),
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: pixelByWidth(15),
    paddingVertical: pixelByHeight(10)
  },
  // A claim's progress / result line, set apart from the stats above it.
  claimNote: {
    marginTop: pixelByHeight(10)
  },
  buttonText: {
    textAlign: 'center',
    color: Colors.WHITE
  },
  // Label / value rows of the portfolio summary.
  statRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: pixelByHeight(4)
  },
  statLabel: {
    color: Colors.TEXT_MEDIUM
  },
  statValue: {
    color: Colors.WHITE
  },
  badge: {
    color: Colors.GREEN_TEXT,
    marginTop: pixelByHeight(2)
  },
  // Setup / deposit cards: a checklist row, its state mark and its label.
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: pixelByHeight(8)
  },
  stepMark: {
    width: pixelByWidth(22),
    alignItems: 'center',
    marginRight: pixelByWidth(8)
  },
  stepLabel: {
    flex: 1,
    flexShrink: 1,
    color: Colors.WHITE
  },
  note: {
    color: Colors.TEXT_MEDIUM,
    marginTop: pixelByHeight(8)
  },
  error: {
    color: Colors.RED_TEXT,
    marginTop: pixelByHeight(8)
  },
  sectionTitle: {
    color: Colors.WHITE,
    marginTop: pixelByHeight(14)
  },
  // "+N more" under a paged list (market options, portfolio positions).
  moreButton: {
    alignSelf: 'flex-start',
    marginTop: pixelByHeight(10),
    paddingVertical: pixelByHeight(4)
  },
  actionLink: {
    color: Colors.BRAND,
    marginRight: pixelByWidth(16)
  }
})

export default styles
