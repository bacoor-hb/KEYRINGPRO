import { StyleSheet } from 'react-native'
import { Colors, pixelByHeight } from 'common/styles'

// The withdraw drawer's own pieces (the rest is the trade drawer's stylesheet):
// the receiving address, shown as Send's destination field but read-only.
const styles = StyleSheet.create({
  // The amount opens the drawer: no gap on top of the header's own.
  firstField: {
    marginTop: 0
  },
  // The "You'll receive" card right under the arrow: Swap's two cards sit together.
  joinedCard: {
    marginTop: 0
  },
  sectionTitle: {
    marginTop: pixelByHeight(20)
  },
  // Send's address field: the value over an underline, two lines at most.
  addressField: {
    marginTop: pixelByHeight(8),
    paddingVertical: pixelByHeight(8),
    borderBottomWidth: 1.5,
    borderBottomColor: Colors.BG_BOX_SMALL
  }
})

export default styles
