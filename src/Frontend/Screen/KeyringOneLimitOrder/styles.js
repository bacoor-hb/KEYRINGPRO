import { StyleSheet } from 'react-native'
import { getHeightHeader, getSafeAreaValues, pixelByHeight } from 'common/styles'

const styles = StyleSheet.create({
  container: {
    flex: 1
  },
  loadingWrap: {
    marginTop: getHeightHeader() + pixelByHeight(100),
    alignItems: 'center'
  },
  listContent: {
    paddingBottom: getSafeAreaValues().bottom + pixelByHeight(16),
    flexGrow: 1
  },
  // Title bar bottom padding (12) + 8 before the first card, as in the design.
  title: {
    paddingBottom: pixelByHeight(20)
  },
  separator: {
    height: pixelByHeight(14)
  },
  emptyWrap: {
    alignItems: 'center',
    paddingVertical: pixelByHeight(80),
    gap: pixelByHeight(8)
  },
  emptyIcon: {
    opacity: 0.8
  }
})

export default styles
