import React from 'react'
import { AppState, View, StyleSheet } from 'react-native'
import BaseContainer from 'frontend/Container/BaseContainer'
import MyDrawerUI from 'frontend/Components/UI/MyDrawer/ui'
import { ANIMATION_DRAWER } from 'common/constants/drawer'
import { getKeyringOneLoadedOrderKey, getKeyringOneOrderKey, registerKeyringOneOrderOpener, unregisterKeyringOneOrderOpener } from 'common/keyringOneNotification'
import { ROOT_OVERLAY_BASE_Z_INDEX, nextRootOverlayZIndex, registerRootOverlayCloser } from 'common/rootOverlay'
import KeyringOneOrderDetailDrawer from 'frontend/Components/KeyringOne/OrderDetailDrawer'
import { prefetchKeyringOneOrder } from 'frontend/Hooks/useKeyringOneOrder'
import { refreshKeyringOneConnectedOrders } from 'frontend/Hooks/useKeyringOneTrading'

/**
 * Always-mounted, transparent overlay (app root) that shows a KEYRING ONE order
 * drawer over whatever screen is current — used for a trading push (tapped, or received
 * while the app is open). Touches pass through (box-none) while no drawer is open.
 * Also loads the order lists again when the app opens or comes back from the background
 * (Home count and filled badge), without opening any drawer.
 */
class KeyringOneOrderHost extends BaseContainer {
  componentDidMount () {
    registerKeyringOneOrderOpener(this.openOrderDrawer)
    this.unregisterCloser = registerRootOverlayCloser(this.closeAllDrawer)
    this.appStateSubscription = AppState.addEventListener('change', this.handleAppStateChange)
    refreshKeyringOneConnectedOrders()
  }

  componentWillUnmount () {
    super.componentWillUnmount()
    unregisterKeyringOneOrderOpener(this.openOrderDrawer)
    this.unregisterCloser?.()
    this.appStateSubscription?.remove()
  }

  wentBackground = false

  /**
   * Back from the background (not Face ID / system dialogs): load the order lists again.
   * @param {string} state - AppState
   */
  handleAppStateChange = (state) => {
    if (state === 'background') {
      this.wentBackground = true
    } else if (state === 'active' && this.wentBackground) {
      this.wentBackground = false
      refreshKeyringOneConnectedOrders()
    }
  }

  // Orders loading or with a drawer open (getKeyringOneOrderKey: chain + orderId + address —
  // two addresses can share an orderId). Several pushes (e.g. two orders filled at once)
  // stack one drawer each, the newest on top; closing one shows the previous one.
  openOrderKeys = new Set()

  // Loaded orders with a drawer open, by the order's own chain (getKeyringOneLoadedOrderKey):
  // two pushes can name one order with different keys above (e.g. with and without chain id).
  shownOrderKeys = new Set()

  // Drawers open in arrival order, even when a later order loads first.
  openQueue = Promise.resolve()

  // The order is loaded first (up to 5 s), so the drawer opens with its content and never
  // changes size; past 5 s it opens with the loader.
  openOrderDrawer = (order) => {
    if (!order?.orderId) return
    const key = getKeyringOneOrderKey(order)
    if (this.openOrderKeys.has(key)) return
    this.openOrderKeys.add(key)

    const loaded = prefetchKeyringOneOrder(order)
    this.openQueue = this.openQueue.then(() => loaded).then((loadedOrder) => this.handleOrderLoaded(order, key, loadedOrder))
  }

  /**
   * Show the drawer of a loaded order, unless it is already withdrawn on the KEYRING ONE web
   * (e.g. push not opened, withdrawn on the web, then the push tapped): nothing left to do.
   * @param {{ orderId, address, hint }} order - drawer request
   * @param {string} key - getKeyringOneOrderKey(order)
   * @param {?object} loadedOrder - null when not loaded (the drawer shows the loader / error)
   */
  handleOrderLoaded = (order, key, loadedOrder) => {
    if (loadedOrder?.withdrawn) {
      this.openOrderKeys.delete(key)
      return
    }
    if (!loadedOrder) {
      this.showOrderDrawer(order, key, null)
      return
    }

    const loadedKey = getKeyringOneLoadedOrderKey(loadedOrder, order.address)
    // Same order already open (named differently by another push).
    if (this.shownOrderKeys.has(loadedKey)) {
      this.openOrderKeys.delete(key)
      return
    }
    this.shownOrderKeys.add(loadedKey)
    this.showOrderDrawer(order, key, loadedKey)
  }

  /**
   * Forget an order whose drawer closed (or could not open).
   * @param {string} key - getKeyringOneOrderKey of the request
   * @param {?string} loadedKey - getKeyringOneLoadedOrderKey, null when not loaded
   */
  forgetOrder = (key, loadedKey) => {
    this.openOrderKeys.delete(key)
    if (loadedKey) {
      this.shownOrderKeys.delete(loadedKey)
    }
  }

  showOrderDrawer = ({ orderId, address, hint }, key, loadedKey) => {
    // Unmounted while loading: nothing to show.
    if (!this.drawer.current) {
      this.forgetOrder(key, loadedKey)
      return
    }

    // Above any popup already open (e.g. a WalletConnect drawer).
    this.overlayZIndex = nextRootOverlayZIndex()
    this.forceUpdate()

    // Content-fit drawer: no fixed height (null), unlike BaseContainer.openDrawer.
    this.drawer.current.openDrawer({
      // Stacks over an order drawer already open instead of replacing it.
      addDrawer: true,
      backdrop: true,
      enablePanDownToClose: true,
      // Opens on its own (push): a stray tap outside must not hide it; swipe down closes.
      closeOnBackdropPress: false,
      animation: ANIMATION_DRAWER.SLIDE_FROM_BOTTOM,
      onClose: () => { this.forgetOrder(key, loadedKey) },
      children: (
        <KeyringOneOrderDetailDrawer
          orderId={orderId}
          address={address}
          hint={hint}
        />
      )
    }, null)
  }

  render () {
    return (
      <View
        style={[StyleSheet.absoluteFill, { zIndex: this.overlayZIndex || ROOT_OVERLAY_BASE_Z_INDEX }]}
        pointerEvents='box-none'
      >
        <MyDrawerUI ref={this.drawer} />
      </View>
    )
  }
}

export default KeyringOneOrderHost
