import { StyleSheet } from 'react-native'
import { getSafeAreaValues, pixelByHeight } from 'common/styles'

const styles = StyleSheet.create({
  container: {
    paddingBottom: getSafeAreaValues().bottom + pixelByHeight(8)
  },
  body: {
    paddingTop: pixelByHeight(8),
    gap: pixelByHeight(14)
  },
  placeholder: {
    minHeight: pixelByHeight(200),
    alignItems: 'center',
    justifyContent: 'center'
  },
  footer: {
    textAlign: 'center'
  }
})

export default styles
