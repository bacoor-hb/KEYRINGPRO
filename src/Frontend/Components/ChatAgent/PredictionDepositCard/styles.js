import { StyleSheet } from 'react-native'
import { Colors, getSizeImgSquare, pixelByHeight, pixelByWidth } from 'common/styles'

const QR_BOX = pixelByWidth(196)

// The deposit drawer (DepositDrawerContent): the QR and address of "Transfer
// crypto", and the network / token pickers (DepositPicker) — laid out like
// polymarket.com's Transfer Crypto sheet, in the app's dark style.
const styles = StyleSheet.create({
  balance: {
    color: Colors.TEXT_MEDIUM,
    marginBottom: pixelByHeight(12)
  },
  // A chain icon in the picker list, boxed like Select network's.
  listIcon: {
    width: getSizeImgSquare('large'),
    height: getSizeImgSquare('large'),
    alignItems: 'center',
    justifyContent: 'center'
  },
  // A token in the picker list, as Swap's Select a token lays it out.
  tokenList: {
    marginTop: pixelByHeight(14),
    gap: pixelByHeight(8)
  },
  tokenRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: pixelByWidth(12)
  },
  tokenIcon: {
    width: getSizeImgSquare('large'),
    borderRadius: 100,
    overflow: 'hidden'
  },
  tokenIconBg: {
    backgroundColor: Colors.BG_ICON_NO_BG
  },
  tokenInfo: {
    flex: 1,
    paddingVertical: pixelByHeight(12),
    borderBottomWidth: 1,
    borderBottomColor: Colors.BG_BOX_SMALL
  },
  tokenLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between'
  },
  // Swap's empty list.
  emptyList: {
    alignItems: 'center',
    paddingVertical: pixelByHeight(50)
  },
  emptyIcon: {
    marginBottom: pixelByHeight(8)
  },
  qrWrap: {
    alignSelf: 'center',
    width: QR_BOX,
    height: QR_BOX,
    borderRadius: pixelByHeight(20),
    backgroundColor: Colors.WHITE,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: pixelByHeight(20)
  },
  // Send's section heading (subTitle, text-medium): no color of its own.
  addressLabel: {
    marginTop: pixelByHeight(20),
    marginBottom: pixelByHeight(8)
  },
  // The app's address + copy row (CreatedAccountSummary): the divider stops at
  // the address and never runs under the copy button.
  addressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: pixelByWidth(12)
  },
  addressMain: {
    flex: 1,
    minHeight: pixelByHeight(62),
    justifyContent: 'center',
    borderBottomWidth: 1,
    borderBottomColor: Colors.BG_BOX_SMALL
  },
  addressText: {
    color: Colors.WHITE
  },
  // 40x40 black round button with a 1px BG_BOX_SMALL border.
  copyButton: {
    width: getSizeImgSquare('large'),
    height: getSizeImgSquare('large'),
    borderWidth: 1,
    borderColor: Colors.BG_BOX_SMALL
  },
  emptyNote: {
    color: Colors.TEXT_MEDIUM,
    marginTop: pixelByHeight(12)
  }
})

export default styles
