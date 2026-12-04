// Pure rules for WalletConnect requests: expiry, and what a WalletConnect push shows.
// No WalletConnect SDK import, so it can run (and be tested) anywhere.

import {
  WC_AUTO_ANSWERED_METHODS,
  WC_SESSION_REQUEST_METHOD,
  WC_SESSION_REQUEST_TAG
} from './constants/walletConnect'

/**
 * Whether a request has passed its expiry (`params.request.expiryTimestamp`, in seconds,
 * set by the dApp's SDK). A request without one is never treated as expired.
 * @param {{ params?: { request?: { expiryTimestamp?: number } } }} request - decrypted
 *   JSON-RPC request or WalletKit pending request
 * @param {number} [now] - ms
 * @returns {boolean}
 */
export const isWcRequestExpired = (request, now = Date.now()) => {
  const expiryTimestamp = Number(request?.params?.request?.expiryTimestamp)
  if (!expiryTimestamp) {
    return false
  }
  return now >= expiryTimestamp * 1000
}

/**
 * What a WalletConnect push does: show "New Request from <dApp>" and/or add one to the app
 * icon badge. The push only says a request was sent. iOS can deliver it hours later, for
 * a request that has expired, that the app answers by itself or that was already answered.
 * @param {object} input
 * @param {string} input.appState - AppState.currentState
 * @param {string} [input.tag] - push tag
 * @param {boolean} input.hasSession - the session key is still on this device
 * @param {object} [input.payload] - decrypted JSON-RPC message; undefined when it could not be read
 * @param {boolean} input.isAnswered - answered already in this app run
 * @param {boolean} input.isCounted - already in the pending list, so already on the badge
 * @param {boolean} input.isRelayConnected - the relay socket is open: the request also comes
 *   through it and sets the exact badge
 * @param {number} [input.now] - ms
 * @returns {{ notify: boolean, countBadge: boolean }}
 */
export const getWcPushAction = ({
  appState,
  tag,
  hasSession,
  payload,
  isAnswered,
  isCounted,
  isRelayConnected,
  now = Date.now()
}) => {
  const skip = { notify: false, countBadge: false }

  // App on screen: the request comes through the relay socket and opens its own drawer.
  if (appState === 'active') {
    return skip
  }
  if (tag && String(tag) !== WC_SESSION_REQUEST_TAG) {
    return skip
  }
  // The dApp was disconnected: nothing left to answer.
  if (!hasSession) {
    return skip
  }

  // Unreadable message: keep the notification, so a real request is never missed.
  if (payload) {
    const requestMethod = payload.params?.request?.method
    if (payload.method !== WC_SESSION_REQUEST_METHOD) {
      return skip
    }
    if (WC_AUTO_ANSWERED_METHODS.includes(requestMethod)) {
      return skip
    }
    if (isWcRequestExpired(payload, now)) {
      return skip
    }
    if (isAnswered) {
      return skip
    }
  }

  const countBadge = !isRelayConnected && !isCounted
  return { notify: true, countBadge }
}
