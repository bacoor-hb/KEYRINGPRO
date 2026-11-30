// Which KEYRING ONE environment the app talks to.
//
// Each web environment has its own backend (the connect nonce is issued by that
// backend), so the app's API and the web it connects to must be the same environment:
//   - default        → production backend; connect from the production web
//   - developer mode → test backend; connect from the test web (+ localhost:* in __DEV__ builds)
// The connect sheet is shown for the web of either environment; Connect from the
// other environment's web fails with an explanation (see SignatureRequestCard).
// URLs come from .env (see .env.example).

import { useMemo } from 'react'
import Config from 'react-native-config'
import { isDevMode, useDevMode } from './devMode'
import { isLocalhost } from './keyringOneConnect'
import { KEYRING_ONE_DOMAINS } from './constants/keyringOne'

export const KEYRING_ONE_ENV = {
  PRODUCTION: 'production',
  DEVELOPMENT: 'development'
}

const splitHosts = (value) => String(value || '').split(',').map((host) => host.trim()).filter(Boolean)

const trimSlash = (url) => String(url || '').replace(/\/+$/, '')

/**
 * @param {boolean} [devMode] - defaults to the current developer mode
 * @returns {{ name: string, apiUrl: string }}
 */
export const getKeyringOneEnv = (devMode = isDevMode()) => (devMode
  ? { name: KEYRING_ONE_ENV.DEVELOPMENT, apiUrl: trimSlash(Config.KEYRING_ONE_DEV_API_URL) }
  : { name: KEYRING_ONE_ENV.PRODUCTION, apiUrl: trimSlash(Config.KEYRING_ONE_API_URL) })

/** Current KEYRING ONE environment; re-renders when developer mode is switched. */
export const useKeyringOneEnv = () => {
  const devMode = useDevMode()
  return useMemo(() => getKeyringOneEnv(devMode), [devMode])
}

/**
 * Web host of the current environment — the domain of a connect message the app
 * builds itself (automatic registration in keyringOneDevice).
 * @returns {string} '' when not configured
 */
export const getKeyringOneWebHost = (devMode = isDevMode()) => (devMode
  ? splitHosts(Config.KEYRING_ONE_DEV_WEB_HOSTS)[0] || ''
  : KEYRING_ONE_DOMAINS[0])

/**
 * Web hosts whose connect request gets the connect sheet (both environments).
 * A localhost message skips the origin check, so it is never accepted in release builds.
 * @returns {{ hosts: string[], allowLocalhost: boolean }}
 */
export const getKeyringOneConnectHosts = () => ({
  hosts: [...KEYRING_ONE_DOMAINS, ...splitHosts(Config.KEYRING_ONE_DEV_WEB_HOSTS)],
  allowLocalhost: __DEV__
})

/**
 * Environment of a KEYRING ONE web, from its SIWE domain.
 * @param {string} domain - host[:port]
 * @returns {string|null} KEYRING_ONE_ENV value, or null when not a KEYRING ONE web
 */
export const getKeyringOneEnvOfDomain = (domain) => {
  if (!domain) return null
  if (KEYRING_ONE_DOMAINS.includes(domain)) return KEYRING_ONE_ENV.PRODUCTION
  if (splitHosts(Config.KEYRING_ONE_DEV_WEB_HOSTS).includes(domain)) return KEYRING_ONE_ENV.DEVELOPMENT
  if (__DEV__ && isLocalhost(domain)) return KEYRING_ONE_ENV.DEVELOPMENT
  return null
}
