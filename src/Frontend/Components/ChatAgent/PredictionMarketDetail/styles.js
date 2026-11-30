import { StyleSheet } from 'react-native'
import { pixelByWidth } from 'common/styles'

// The option cards of PredictionMarketDetail (OptionCard); their frame and Buy
// buttons are the shared `panel` / `chip` styles.
const styles = StyleSheet.create({
  head: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  headText: {
    flex: 1,
    flexShrink: 1,
    marginRight: pixelByWidth(10)
  },
  chanceBox: {
    alignItems: 'flex-end'
  }
})

export default styles
