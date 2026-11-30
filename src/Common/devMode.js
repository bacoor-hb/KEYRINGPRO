// Hidden developer mode. Integrations that have a test environment (KEYRING ONE) use it
// while it is on.
//
// - Tap "Version" at the bottom of Settings exactly 10 times (fewer or more opens nothing;
//   the series ends after 1 s without a tap). The first time, turning it on asks
//   for the developer password; after that the device is "unlocked": a Developer Mode row
//   stays in the Settings list and it turns on / off without the password.
// - Not sensitive → AsyncStorage. Read synchronously from memory after loadDevMode().

import { useSyncExternalStore } from 'react'
import { getDataFromAsyncStorage, storeDataToAsyncStorage } from './storage/asyncStorage'

const STORAGE_KEY = 'APP_DEV_MODE'
const UNLOCKED_STORAGE_KEY = 'APP_DEV_MODE_UNLOCKED'

let enabled = false
let unlocked = false
const listeners = new Set()

const emit = () => listeners.forEach((fn) => fn())

/** Load the saved flags. Call once at JS start-up (index.js). */
export const loadDevMode = async () => {
  const [savedEnabled, savedUnlocked] = await Promise.all([
    getDataFromAsyncStorage(STORAGE_KEY, false),
    getDataFromAsyncStorage(UNLOCKED_STORAGE_KEY, false)
  ])
  const nextEnabled = !!savedEnabled
  const nextUnlocked = !!savedUnlocked || nextEnabled
  if (nextEnabled !== enabled || nextUnlocked !== unlocked) {
    enabled = nextEnabled
    unlocked = nextUnlocked
    emit()
  }
}

export const isDevMode = () => enabled

/** Has the developer password been entered on this device? */
export const isDevModeUnlocked = () => unlocked

/** @param {boolean} value */
export const setDevMode = (value) => {
  enabled = !!value
  storeDataToAsyncStorage(STORAGE_KEY, enabled)
  emit()
}

/** Right password entered: remember the device and turn developer mode on. */
export const unlockDevMode = () => {
  unlocked = true
  storeDataToAsyncStorage(UNLOCKED_STORAGE_KEY, true)
  setDevMode(true)
}

/** Reset app: turn developer mode off and forget the password was entered. */
export const resetDevMode = async () => {
  enabled = false
  unlocked = false
  emit()
  await Promise.all([
    storeDataToAsyncStorage(STORAGE_KEY, false),
    storeDataToAsyncStorage(UNLOCKED_STORAGE_KEY, false)
  ])
}

export const subscribeDevMode = (fn) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** Re-renders when developer mode is switched. */
export const useDevMode = () => useSyncExternalStore(subscribeDevMode, isDevMode)

/** Re-renders when the device gets unlocked. */
export const useDevModeUnlocked = () => useSyncExternalStore(subscribeDevMode, isDevModeUnlocked)
