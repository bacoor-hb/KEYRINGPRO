import { StyleSheet } from 'react-native'
import { Colors, getSizeImgSquare, pixelByHeight, pixelByWidth } from 'common/styles'

const styles = StyleSheet.create({
  container: {
    flex: 1,
    gap: pixelByHeight(8),
    paddingHorizontal: 0
  },
  headerIcon: {
    width: getSizeImgSquare('large'),
    height: getSizeImgSquare('large'),
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.BG_BOX_SMALL,
    backgroundColor: Colors.BLACK,
    alignItems: 'center',
    justifyContent: 'center'
  },
  content: {
    flex: 1,
    paddingHorizontal: pixelByWidth(16)
  },
  body: {
    // gap: pixelByHeight(14),
    // paddingTop: pixelByHeight(8)
  },
  chainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: pixelByWidth(12)
  },
  chainRowIcon: {
    width: getSizeImgSquare('large'),
    alignItems: 'center',
    justifyContent: 'center'
  },
  chainRowInner: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    height: pixelByHeight(52)
    // borderBottomWidth: 1,
    // borderBottomColor: Colors.BG_BOX_SMALL
  },
  chainIconsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: pixelByHeight(4)
  },
  chainOverlap: {
    marginLeft: -pixelByWidth(6)
  },
  description: {
    gap: pixelByHeight(14),
    marginTop: pixelByHeight(14)

  }
})

export default styles
