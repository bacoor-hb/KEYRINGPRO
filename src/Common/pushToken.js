// Device push token (FCM) helpers that must not depend on wallet / Redux code.

import messaging from '@react-native-firebase/messaging'

const DELETE_TIMEOUT_MS = 5000

/**
 * Invalidate this device's push token at FCM (Reset app). Every backend that still holds
 * it — KEYRING ONE, the WalletConnect push server — can no longer reach this device; the
 * next getToken() returns a new token. Never throws, never waits more than 5 s.
 */
export const deletePushToken = async () => {
  try {
    await Promise.race([
      messaging().deleteToken(),
      new Promise((resolve) => setTimeout(resolve, DELETE_TIMEOUT_MS))
    ])
  } catch (_e) {
    // Offline / FCM error: the reset goes on.
  }
}
