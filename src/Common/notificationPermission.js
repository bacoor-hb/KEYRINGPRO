// Permission to show notifications (iOS authorization / Android 13+ POST_NOTIFICATIONS).
// Without it the device still gets an FCM token and backends still send successfully,
// but nothing is shown. Reinstalling the app resets it to "not asked".
//
// react-native-permissions statuses: DENIED = can still ask, BLOCKED = only Settings can
// change it, GRANTED / LIMITED = notifications show, UNAVAILABLE = not supported.

import { Alert } from 'react-native'
import { RESULTS, openSettings, requestNotifications } from 'react-native-permissions'
import I18n from 'assets/Lang'

// iOS keeps the options of the first prompt: ask for all of them at once.
const NOTIFICATION_OPTIONS = ['alert', 'sound', 'badge']

let askedThisRun = false

/**
 * Refused or not answered yet (UNAVAILABLE is neither: nothing the user can change).
 * @param {string} status - react-native-permissions status
 */
export const isNotificationRefused = (status) => status === RESULTS.DENIED || status === RESULTS.BLOCKED

/**
 * Show the system prompt when the OS still allows asking; otherwise just read the
 * current status. Never throws.
 * @returns {Promise<string>} react-native-permissions status
 */
export const requestNotificationPermission = async () => {
  askedThisRun = true
  try {
    const { status } = await requestNotifications(NOTIFICATION_OPTIONS)
    return status
  } catch (_e) {
    return RESULTS.UNAVAILABLE
  }
}

/**
 * Same as requestNotificationPermission, at most once per app run (screens that ask on
 * their own, without a user action — Android lets an app ask again after one refusal).
 * @returns {Promise<string|null>} status, or null when already asked this run
 */
export const requestNotificationPermissionOnce = async () => {
  if (askedThisRun) return null
  return requestNotificationPermission()
}

/**
 * Notifications are refused → explain why they are needed and offer to open Settings.
 * @param {string} message - what the user misses without notifications
 */
export const showNotificationSettingsAlert = (message) => {
  Alert.alert(
    I18n.t('Permission.denied'),
    message,
    [
      { text: I18n.t('Initial.cancel'), style: 'cancel' },
      { text: I18n.t('KeyringOne.openSettings'), onPress: () => openSettings().catch(() => {}) }
    ]
  )
}

/**
 * Ask for the permission for a feature the user is starting: system prompt while the OS
 * still allows asking, then the Settings dialog when it is refused. Never throws.
 * @param {string} message - Settings dialog text: what the user misses without notifications
 * @returns {Promise<string>} react-native-permissions status
 */
export const askNotificationPermission = async (message) => {
  const status = await requestNotificationPermission()
  if (isNotificationRefused(status)) showNotificationSettingsAlert(message)
  return status
}
