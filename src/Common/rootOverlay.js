// Stacking of the always-mounted overlay hosts at the app root (KeyringOneOrderHost,
// WalletConnectRequestHost). They are siblings after the navigator, so by default the one
// rendered last is always on top. Instead, the host that opens a popup takes the next
// zIndex: the newest popup is drawn on top, whichever host it belongs to.

// Base value: above the navigator (screens and their own drawers).
export const ROOT_OVERLAY_BASE_Z_INDEX = 1

let topZIndex = ROOT_OVERLAY_BASE_Z_INDEX

/** @returns {number} zIndex above every root overlay host */
export const nextRootOverlayZIndex = () => {
  topZIndex += 1
  return topZIndex
}

// ─── Close every root overlay ────────────────────────────────────────────────
// Screens and their drawers are always drawn under these hosts. A flow that opens a screen
// for the user on its own (e.g. a WalletConnect connect link → scan screen + connect drawer)
// closes the hosts' popups first, or the new screen would show behind them.

const closers = new Set()

/**
 * @param {Function} fn - closes every popup of a host
 * @returns {Function} unregister
 */
export const registerRootOverlayCloser = (fn) => {
  closers.add(fn)
  return () => { closers.delete(fn) }
}

/** Close the popups of every root overlay host (each host's own onClose callbacks run). */
export const closeAllRootOverlays = () => {
  closers.forEach((fn) => {
    try {
      fn()
    } catch (_e) {
      // One host failing must not keep the others open.
    }
  })
}
