import '@walletconnect/react-native-compat'
// Must sit between the compat polyfills and WalletKit — see the file for why.
import './textDecoderShim'
import { Core } from '@walletconnect/core'
import { WalletKit } from '@reown/walletkit'
import ReduxService from './redux'
import { DEFAULT_WC_APP_METADATA } from './constants/app'
import notifee from '@notifee/react-native'
import { formatJsonRpcResult } from '@json-rpc-tools/utils'
import { AppState, Platform } from 'react-native'
// import Minimizer from 'react-native-minimizer'
import I18n from 'assets/Lang'
import Config from 'react-native-config'
import { KEYSTORE } from './constants/redux'
import { getDataFromSecureStorage } from './storage/secureStorage'
import messaging from '@react-native-firebase/messaging'
import { Minimizer } from './NativeModules/Minimizer'
import { isURL } from './function'
import { WC_GET_CAPABILITIES_METHOD, WC_UNSUPPORTED_EIP5792_METHODS } from './constants/walletConnect'
import { getWcPushAction, isWcRequestExpired } from './walletConnectRequest'

let walletconnectV2Core
let walletKit

/**
 * True while this JS context holds an open relay socket. Requests then arrive through
 * session_request, which sets the exact badge from the pending list. A socket of an app
 * that iOS suspended can still report open.
 * @returns {boolean}
 */
export const isWalletKitRelayConnected = () => !!walletKit?.core?.relayer?.connected

/**
 * The one WalletConnect Core of this JS context, created on first use. The push handler
 * reads pushes with it before WalletKit starts; WalletKit then reuses it.
 * @returns {Core}
 */
const getWalletConnectCore = () => {
  if (!walletconnectV2Core) {
    walletconnectV2Core = new Core({
      projectId: Config.WALLETCONNECT_PROJECT_ID
    })
  }
  return walletconnectV2Core
}

// Build wallet_getCapabilities response per WalletConnect docs — return success with
// atomic.status = "unsupported" for each requested chain.
// Ref: https://docs.walletconnect.network/wallet-sdk/web/eip5792
const buildGetCapabilitiesResult = (requestEvent) => {
  const reqParams = requestEvent?.params?.request?.params || []
  const requestedChains = Array.isArray(reqParams[1]) ? reqParams[1] : null

  let chains = requestedChains
  if (!chains || chains.length === 0) {
    // Fallback to the session's approved EVM chains
    const namespaces = requestEvent?.params?.chainId ? [requestEvent.params.chainId] : []
    chains = namespaces
      .filter(c => typeof c === 'string' && c.startsWith('eip155:'))
      .map(c => '0x' + parseInt(c.split(':')[1], 10).toString(16))
  }

  const result = {}
  for (const chainHex of chains || []) {
    result[chainHex] = { atomic: { status: 'unsupported' } }
  }
  return result
}

export const isWalletConnectPattern = (uri = '') => {
  if (uri && uri.startsWith('wc:')) {
    return true
  } else {
    return false
  }
}

// getConnectorV2 runs on every cold start, so reporting the same failure every time
// would flood the remote debug log. Report each distinct step+message once per session.
const reportedInitErrors = new Set()

const reportInitError = (from, step, error) => {
  const message = error?.message || 'no error message'
  const key = `${step}|${message}`

  if (reportedInitErrors.has(key)) {
    return
  }
  reportedInitErrors.add(key)

  const stack = String(error?.stack || '-').slice(0, 500)
  ReduxService.remoteDebugLog(
    'getConnectorV2-catch-error',
    `[from=${from}][step=${step}] ${message} | stack: ${stack}`
  )
}

export const getConnectorV2 = async (from = '?') => {
  // Which init step we reached, reported on failure. Release builds are minified, so
  // the stack alone can't say where it died — this marker is a plain string and survives.
  let step = 'core'

  try {
    const core = getWalletConnectCore()

    if (!walletKit) {
      step = 'init'

      // Build into a local and publish the singleton only once every listener is
      // attached. Assigning walletKit up front means a throw further down leaves a
      // connector that still pairs but never emits session_request — the dApp then
      // waits forever while the wallet shows no popup, and no further error is logged
      // because the next call sees a truthy walletKit and skips this whole block.
      const kit = await WalletKit.init({
        core,
        metadata: DEFAULT_WC_APP_METADATA
      })

      step = 'listeners'

      kit.on('session_delete', (session) => {
        // The WalletConnect screen is a reactive list bound to walletConnectRedux,
        // so removing the session here updates the UI in place — no navigation needed.
        ReduxService.disconnectWalletConnectV2(session.topic, true)
      })

      kit.on('session_request', async (requestEvent) => {
        const method = requestEvent?.params?.request?.method

        // Always respond so the dApp's pending promise resolves — otherwise dApp blocks its own queue
        if (method === WC_GET_CAPABILITIES_METHOD) {
          try {
            const result = buildGetCapabilitiesResult(requestEvent)
            const response = formatJsonRpcResult(requestEvent.id, result)
            await kit.respondSessionRequest({ topic: requestEvent.topic, response })
          } catch (err) {
            // do nothing
          }
          return
        }

        if (WC_UNSUPPORTED_EIP5792_METHODS.includes(method)) {
          try {
            await kit.respondSessionRequest({
              topic: requestEvent.topic,
              response: {
                id: requestEvent.id,
                jsonrpc: '2.0',
                error: { code: -32601, message: `Method not supported: ${method}` }
              }
            })
          } catch (err) {
            // do nothing
          }
          return
        }

        try {
          ReduxService.addCallRequestWalletConnectV2(requestEvent)
        } catch (e) {
          // do nothing
        }
      })

      step = 'onTokenRefresh'

      // Keeping the relay's device token fresh is a bonus — it must never abort init,
      // so it gets its own guard and its own log key.
      try {
        messaging().onTokenRefresh(async (token) => {
          try {
            await kit.registerDeviceToken({
              token, // device token, already provided by the event
              clientId: await kit.core.crypto.getClientId(), // your instance clientId
              notificationType: 'fcm', // notification type
              enableEncrypted: true // flag that enabled detailed notifications
            })
          } catch (e) {
            ReduxService.remoteDebugLog('onTokenRefresh-register-error', e?.message || 'no error message')
          }
        })
      } catch (e) {
        ReduxService.remoteDebugLog('onTokenRefresh-listen-error', e?.message || 'no error message')
      }

      step = 'ready'
      walletKit = kit
    }

    return walletKit
  } catch (error) {
    // walletconnectV2Core is deliberately left in place: building a fresh Core on every
    // retry would leak the previous relay socket.
    reportInitError(from, step, error)
    return null
  }
}

/**
 * Read the request inside a WalletConnect push with the session key on this device.
 * @param {{ topic: string, message?: string }} data - push data
 * @returns {Promise<{ hasSession: boolean, payload?: object }>} `payload` is missing when the
 *   message could not be read; `hasSession` is false only when the key is surely gone
 */
const readWcPushRequest = async ({ topic, message }) => {
  if (!message) {
    return { hasSession: true }
  }

  try {
    const core = getWalletConnectCore()
    await core.crypto.init()

    // An empty keychain means it could not be loaded, not that the session is gone.
    const hasAnyKey = core.crypto.keychain.keychain.size > 0
    if (hasAnyKey && !core.crypto.hasKeys(topic)) {
      return { hasSession: false }
    }

    const payload = await core.crypto.decode(topic, message)
    return { hasSession: true, payload }
  } catch (_e) {
    return { hasSession: true }
  }
}

/**
 * A request of this JS context's WalletKit, if it started (the app was running).
 * @param {number} [id] - JSON-RPC request id
 * @returns {{ isAnswered: boolean, isPending: boolean }}
 */
const getRequestStateInThisRun = (id) => {
  if (!walletKit || id === undefined) {
    return { isAnswered: false, isPending: false }
  }

  const record = walletKit.core?.history?.records?.get(id)
  const pendingRequests = walletKit.getPendingSessionRequests() || []
  const isPending = pendingRequests.some((pending) => String(pending?.id) === String(id))
  return { isAnswered: record?.response !== undefined, isPending }
}

/**
 * Show "New Request from <dApp>" for a session.
 * @param {string} topic - session topic
 */
const showWcRequestNotification = async (topic) => {
  const walletConnectRedux = getDataFromSecureStorage(KEYSTORE.SET_WALLET_CONNECT)
  const findWalletconnect = (walletConnectRedux || []).filter((item) => {
    return item?.session?.topic === topic
  })

  const dappName = findWalletconnect?.[0]?.session?.peer?.metadata?.name || 'Dapp'

  // Create a channel (required for Android)
  const channelId = await notifee.createChannel({
    id: 'walletConnect-signature-requests',
    name: 'New Requests'
  })

  await notifee.displayNotification({
    title: 'KEYRING PRO',
    body: `New Request from ${dappName}`,
    android: {
      channelId,
      smallIcon: 'ic_stat_name',
      // pressAction is needed if you want the notification to open the app when pressed
      pressAction: {
        id: 'default'
      }
    }
  })
}

/**
 * WalletConnect push received in the background (data only: topic, tag, encrypted request).
 * Shows the notification and counts the request on the app icon badge, unless the request
 * no longer needs the user (see getWcPushAction).
 * @param {object} remoteMessage - FCM message
 */
export const handleWCv2PushNotifications = async (remoteMessage) => {
  try {
    const data = remoteMessage?.data || {}
    const { hasSession, payload } = await readWcPushRequest(data)
    const { isAnswered, isPending } = getRequestStateInThisRun(payload?.id)

    const { notify, countBadge } = getWcPushAction({
      appState: AppState.currentState,
      tag: data.tag,
      hasSession,
      payload,
      isAnswered,
      isCounted: isPending,
      isRelayConnected: isWalletKitRelayConnected()
    })

    if (countBadge) {
      await notifee.incrementBadgeCount()
    }
    if (notify) {
      await showWcRequestNotification(data.topic)
    }
  } catch (error) {
    // do nothing
  }
}

/**
 * Send the answer of a request to the dApp.
 * @param {string} topic - session topic
 * @param {object} response - JSON-RPC result or error
 * @returns {Promise<boolean>} sent; false when it did not reach the relay (no network, request gone…)
 */
export const respondWcRequest = async (topic, response) => {
  try {
    const kit = await getConnectorV2()
    await kit.respondSessionRequest({ topic, response })
    return true
  } catch (_e) {
    return false
  }
}

/**
 * Whether the dApp still waits for this request: WalletKit still holds it and it has not
 * expired. Unknown (WalletKit could not start) counts as answerable.
 * @param {{ id: number }} request - item of callRequestRedux
 * @returns {Promise<boolean>}
 */
export const isWcRequestAnswerable = async (request) => {
  const kit = await getConnectorV2()
  if (!kit) {
    return true
  }

  const pendingRequests = kit.getPendingSessionRequests() || []
  const sdkRequest = pendingRequests.find((pending) => String(pending?.id) === String(request?.id))
  if (!sdkRequest) {
    return false
  }
  return !isWcRequestExpired(sdkRequest)
}

/**
 * Set the app icon badge to the number of pending requests (the exact count).
 */
export const syncWcBadgeWithPendingRequests = () => {
  const callRequestRedux = ReduxService.getReduxDataByKey('callRequestRedux', [])
  const pendingCount = (callRequestRedux || []).flat().length
  notifee.setBadgeCount(pendingCount)
}

/**
 * Keep the badge exact each time the app comes back to the foreground: a push handled in
 * the background only adds to it. Call once, after the stored requests are loaded.
 * @returns {Function} unsubscribe
 */
export const listenWcBadgeSync = () => {
  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      syncWcBadgeWithPendingRequests()
    }
  })
  return () => subscription.remove()
}

export const getUrlIconWalletConnect = (urlIcon, urlSite) => {
  if (!urlIcon && isURL(urlSite)) {
    // get site icon from google favicon service
    // https://miletadulovic.me/blog/get-any-website-favicon-using-free-google-api
    const url = new URL(urlSite)
    return `https://www.google.com/s2/favicons?domain=${url.hostname}&sz=64`
  }

  if (isURL(urlIcon)) {
    return urlIcon
  }

  if (urlIcon?.startsWith('ipfs://')) {
    return urlIcon.replace('ipfs://', 'https://ipfs.io/ipfs/')
  }

  if (typeof urlIcon === 'string' && isURL(urlSite)) {
    const url = new URL(urlSite)
    if (urlIcon?.startsWith('/')) {
      return url.origin + urlIcon
    } else {
      return url.origin + '/' + urlIcon
    }
  }

  return urlIcon
}

export const redirectBackToDapp = async (showAlertRefFunc, delayForRedirect = 1000) => {
  if (ISIOS && parseInt(Platform.Version) >= 17) {
    setTimeout(() => {
      showAlertRefFunc && showAlertRefFunc(I18n.t('WalletConnect.pleaseReturnToWebsite'), '', { type: 'toast', timeout: 4000 })
    }, 3000)
  } else {
    setTimeout(() => {
      Minimizer.goBack()
    }, delayForRedirect)
  }
}
