import { getHeightHeader, getHeightScreen, pixelByHeight } from 'common/styles'
import { ANIMATION_DRAWER } from 'common/constants/drawer'

/**
 * Open a prediction drawer on the chat screen at the full drawer height, like
 * the app's other full drawers (Send / Withdraw on TokenDetailScreen), instead
 * of fitting its content. A widget inside a chat bubble cannot host a drawer
 * (it would be laid out against the bubble), so it goes through the screen.
 *
 * The screen's measured height comes from global layout refs that can still be
 * 0 (nothing measured yet), which would fall back to content-fit: guarded with
 * screen − header, as TokenDetailScreen does.
 *
 * Returns false when there is no screen to open it on.
 */
export const openFullHeightDrawer = (screenRef, config) => {
  if (typeof screenRef?.openDrawer !== 'function') return false
  screenRef.getHeightLayoutModal?.()
  const heightDrawer = screenRef.heightPopupDefault > 0
    ? screenRef.heightPopupDefault
    : getHeightScreen() - getHeightHeader(true) - pixelByHeight(16)
  screenRef.openDrawer({
    animation: ANIMATION_DRAWER.SLIDE_FROM_BOTTOM,
    enablePanDownToClose: true,
    heightDrawer,
    ...config
  })
  return true
}
