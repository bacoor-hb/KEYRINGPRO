import { StyleSheet } from 'react-native'
import { Colors, pixelByHeight, pixelByWidth } from 'common/styles'

const styles = StyleSheet.create({
  card: {
    borderRadius: pixelByWidth(16),
    padding: pixelByWidth(12),
    gap: pixelByHeight(12)
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: pixelByWidth(12)
  },
  side: {
    paddingVertical: pixelByHeight(4)
  },
  tokenRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: pixelByWidth(12)
  },
  tokenInfo: {
    flex: 1,
    justifyContent: 'center'
  },
  up: {
    color: Colors.GREEN_TEXT
  },
  down: {
    color: Colors.RED_TEXT
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: pixelByWidth(4)
  },
  value: {
    flexShrink: 1,
    textAlign: 'right'
  }
})

export default styles
