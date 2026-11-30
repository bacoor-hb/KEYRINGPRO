import { StyleSheet } from 'react-native'
import { Colors, pixelByHeight, pixelByWidth } from 'common/styles'

const styles = StyleSheet.create({
  // Takes the space left of the bell and may shrink, so the tag never covers it.
  logoRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: pixelByWidth(8),
    marginRight: pixelByWidth(12)
  },
  logo: {
    width: 203,
    height: 32,
    flexShrink: 0
  },
  // "Dev mode" tag next to the logo while developer mode is on; shrinks to the space left.
  devModeBadge: {
    flexShrink: 1,
    minWidth: 0,
    height: pixelByHeight(20),
    paddingHorizontal: pixelByWidth(4),
    borderRadius: pixelByWidth(4),
    justifyContent: 'center',
    backgroundColor: Colors.BG_ICON_NO_BG
  }
})

export default styles
