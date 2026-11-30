// KEYRING ONE trading push → open the order detail drawer: on a tap on the push, or
// right away when the push arrives while the app is open (no notification is shown then).
//
// The drawer lives in KeyringOneOrderHost (always mounted at the app root). An order
// can arrive before that host mounts (cold start), before the app is active again
// (tap from the background) or while the vault is locked, so it is held here and replayed
// (every held order, in arrival order — e.g. two orders filled at once):
//   - host not mounted yet → kept until registerKeyringOneOrderOpener()
//   - app in background    → kept until the app is active and the auto-lock check ran
//   - vault locked         → kept until UnlockScreen calls flushLockedKeyringOneOrder()
//
// Taps are read from two sources, because on iOS both RNFirebase and notifee install a
// UNUserNotificationCenter delegate and notifee's handles every tap (FCM ones too)
// without passing it on — so RNFirebase may never see it. On Android, taps on
// system-displayed FCM notifications only reach RNFirebase. The same tap can come
// from both sources; it is handled once (by message id).
//
// While the app is open the OS shows no FCM notification; instead of a notification the
// order drawer opens at once (see listenKeyringOneForegroundPush).

import { AppState, Platform } from 'react-native'
import messaging from '@react-native-firebase/messaging'
import notifee, { EventType } from '@notifee/react-native'
import { KEYRING_ONE_PUSH_TYPE } from './constants/keyringOne'
import { REACT_QUERY_KEY } from './constants/reactQuery'
import { queryClient } from './queryClient'
import { hasPassword as hasVaultPassword, isUnlocked } from './secureVault'

let orderOpener = null
let unopenedOrders = []
let backgroundOrders = []
let lockedOrders = []
let appStateSubscription = null
const handledMessageIds = new Set()

export const isKeyringOneTradePush = (remoteMessage) => remoteMessage?.data?.type === KEYRING_ONE_PUSH_TYPE.TRADE

// Push `data` → what the order drawer needs. All FCM data values are strings.
const toOrderRequest = (data = {}) => ({
  orderId: data.orderId,
  address: data.address,
  hint: { status: data.status, chainId: data.chainId }
})

/**
 * Identity of an order drawer. An `orderId` alone is not unique: orders of two addresses
 * placed at the same price on the same chain share it (and ids may repeat across chains).
 * @param {{ orderId, address, hint }} order
 * @returns {string}
 */
export const getKeyringOneOrderKey = (order) => {
  // Decimal or hex chain id ("8453" / "0x2105") gives the same key.
  const chainId = Number(order?.hint?.chainId) || ''
  const address = String(order?.address || '').toLowerCase()
  return `${chainId}:${order?.orderId}:${address}`
}

// Held orders, one per order key (the newest push of an order replaces the older one).
const hold = (list, order) => [...list.filter((item) => getKeyringOneOrderKey(item) !== getKeyringOneOrderKey(order)), order]

const openAll = (orders) => orders.forEach((order) => openKeyringOneOrder(order))

export const registerKeyringOneOrderOpener = (fn) => {
  orderOpener = fn
  const orders = unopenedOrders
  unopenedOrders = []
  openAll(orders)

  // Android: the launching tap read at JS start-up is lost when the activity was not
  // ready yet (getInitialNotification then answers null). Read it again on every mount
  // (a new activity mounts the app again); a push already handled is skipped by its message id.
  readLaunchTap()
}

export const unregisterKeyringOneOrderOpener = (fn) => {
  if (orderOpener === fn) orderOpener = null
}

// A tap that brings the app back from the background reaches JS before the app is
// active again, so before the auto-lock check (common/autoLock) has run. Open it once
// the app is active, after every 'active' listener: a locked app shows the unlock
// screen first and the order after unlock (never the order over the unlock screen).
const openWhenActive = (order) => {
  backgroundOrders = hold(backgroundOrders, order)
  if (appStateSubscription) return
  appStateSubscription = AppState.addEventListener('change', (state) => {
    if (state !== 'active') return
    appStateSubscription?.remove()
    appStateSubscription = null
    const pending = backgroundOrders
    backgroundOrders = []
    setTimeout(() => openAll(pending), 0)
  })
}

export const openKeyringOneOrder = (order) => {
  if (!order?.orderId) return

  // The lock state is only read once the host is mounted: before that (cold start)
  // the vault storage may not be loaded yet.
  if (!orderOpener) {
    unopenedOrders = hold(unopenedOrders, order)
    return
  }

  if (AppState.currentState === 'background') {
    openWhenActive(order)
    return
  }

  // Never show over the unlock screen.
  if (hasVaultPassword() && !isUnlocked()) {
    lockedOrders = hold(lockedOrders, order)
    return
  }

  orderOpener(order)
}

export const flushLockedKeyringOneOrder = () => {
  const orders = lockedOrders
  lockedOrders = []
  openAll(orders)
}

/**
 * Identity of a loaded order, from its own chain (a push may name the chain in another form,
 * or not at all): two pushes naming one order differently give the same key.
 * @param {object} order - app order shape
 * @param {string} address - order owner
 * @returns {string}
 */
export const getKeyringOneLoadedOrderKey = (order, address) => {
  const request = { orderId: String(order.id), address, hint: { chainId: String(order.chainId) } }
  return getKeyringOneOrderKey(request)
}

/**
 * Open the order of a trade push (tapped, or received while the app is open), once per message.
 * @param {object} data - push data
 * @param {string} [messageId]
 */
const openTradePushOrder = (data, messageId) => {
  if (data?.type !== KEYRING_ONE_PUSH_TYPE.TRADE) {
    return
  }
  if (messageId) {
    if (handledMessageIds.has(messageId)) {
      return
    }
    handledMessageIds.add(messageId)
  }
  // The order changed on the backend: lists (Home count and filled badge) and details load again.
  queryClient.invalidateQueries(REACT_QUERY_KEY.getKeyringOneOrders)
  queryClient.invalidateQueries(REACT_QUERY_KEY.getKeyringOneOrder)
  openKeyringOneOrder(toOrderRequest(data))
}

const onRemoteMessageOpened = (remoteMessage) => {
  if (!remoteMessage) return
  openTradePushOrder(remoteMessage.data, remoteMessage.messageId)
}

// notifee reports an FCM push (iOS) with its message id under `remote`.
const onNotificationPressed = (notification) => openTradePushOrder(notification?.data, notification?.remote?.messageId || notification?.id)

// The FCM notification whose tap launched the app (RNFirebase).
const readLaunchTap = () => {
  messaging().getInitialNotification()
    .then((remoteMessage) => onRemoteMessageOpened(remoteMessage))
    .catch(() => {})
}

const onNotifeeEvent = ({ type, detail }) => {
  if (type !== EventType.PRESS) return
  onNotificationPressed(detail?.notification)
}

/**
 * Listen for taps on KEYRING ONE pushes. Call once at JS start-up (index.js): on an
 * iOS cold start notifee replays the launching tap about 1s after its module loads,
 * and drops it if no foreground listener exists by then.
 *  - RNFirebase: onNotificationOpenedApp (background, activity alive) + getInitialNotification
 *    (app killed, or Android activity created again — see below)
 *  - notifee:    onForegroundEvent PRESS (iOS, background and killed)
 *
 * Android: the activity can be destroyed while the JS runtime stays alive (Back on
 * Android 11 and older, the system reclaiming a background activity, a process started
 * by a push in the background). A tap then creates a new activity with the push in its
 * launch intent: onNotificationOpenedApp is not called and index.js does not run again,
 * so the launch intent is read each time the app becomes active (the activity is only
 * current from then on).
 * @returns {Function} unsubscribe
 */
export const listenKeyringOneNotificationTap = () => {
  const unsubscribeOpened = messaging().onNotificationOpenedApp((remoteMessage) => onRemoteMessageOpened(remoteMessage))
  const unsubscribeNotifee = notifee.onForegroundEvent(onNotifeeEvent)
  const activeSubscription = Platform.OS === 'android'
    ? AppState.addEventListener('change', (state) => { if (state === 'active') readLaunchTap() })
    : null

  readLaunchTap()

  return () => {
    unsubscribeOpened()
    unsubscribeNotifee()
    activeSubscription?.remove()
  }
}

/**
 * KEYRING ONE trade pushes that arrive while the app is open: no notification is shown,
 * the order drawer opens right away (after unlock when the app is locked) and the order
 * lists are refreshed. Call once at JS start-up (index.js).
 * @returns {Function} unsubscribe
 */
export const listenKeyringOneForegroundPush = () => messaging().onMessage((remoteMessage) => {
  if (!isKeyringOneTradePush(remoteMessage)) {
    return
  }
  openTradePushOrder(remoteMessage.data, remoteMessage.messageId)
})
