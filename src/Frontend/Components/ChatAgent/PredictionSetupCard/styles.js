import { StyleSheet } from 'react-native'
import { pixelByHeight, Colors } from 'common/styles'

// The setup drawer's content; its frame (header, padding, scroll) is DrawerFrame.
const styles = StyleSheet.create({
  meta: {
    color: Colors.TEXT_MEDIUM,
    marginTop: pixelByHeight(4)
  }
})

export default styles
