import { StyleSheet } from 'react-native'
import { getSafeAreaValues, pixelByHeight, pixelByWidth } from 'common/styles'

const styles = StyleSheet.create({
  container: {
    paddingBottom: getSafeAreaValues().bottom + pixelByHeight(8)
  },
  body: {
    paddingTop: pixelByHeight(8),
    gap: pixelByHeight(14)
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  // InfoAccountHeader carries its own left padding (gap after the avatar).
  accountInfo: {
    flex: 1
  },
  warningRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: pixelByWidth(12),
    paddingVertical: pixelByHeight(8)
  },
  warningText: {
    flex: 1
  },
  buttons: {
    flexDirection: 'row',
    gap: pixelByWidth(14)
  }
})

export default styles
