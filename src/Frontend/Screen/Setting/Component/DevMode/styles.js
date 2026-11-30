import { StyleSheet } from 'react-native'
import { getSafeAreaValues, pixelByHeight } from 'common/styles'

const styles = StyleSheet.create({
  container: {
    flex: 1
  },
  content: {
    paddingTop: pixelByHeight(8),
    paddingBottom: getSafeAreaValues().bottom
  },
  passwordInput: {
    minHeight: pixelByHeight(66)
  }
})

export default styles
