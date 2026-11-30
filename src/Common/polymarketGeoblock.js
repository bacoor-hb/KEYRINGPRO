import storeRedux from 'controller/Redux/store/configureStore'
import PageReduxAction from 'controller/Redux/actions/pageAction'
import initState from 'controller/Redux/lib/initState'

// Polymarket geographic restriction for the CURRENT IP.
//
// Polymarket publishes no API with the list of restricted countries (the list
// lives in its help center / docs and changes over time). It does expose one
// endpoint that answers for the requesting IP — so it MUST be called from the
// device, never through a Keyring server (it would check the server's IP):
//   GET https://polymarket.com/api/geoblock
//   → { blocked: boolean, ip: string, country: 'US', region: 'NY' }
//
// When the IP is blocked, EVERY prediction feature is switched off: the
// prediction subagent is taken off the agent, its pills are dropped and its
// messages are hidden (see getAgentSubagents / applyPredictionGeoblock in
// frontend/Services/keyringAgent).
//
// Checked once at app start (App.js), with retries — on some networks the call
// is slow or fails outright (status 0 / "Network request failed"). The state
// lives in Redux `predictionGeoblockRedux`, a page reducer: in memory only, NOT
// persisted, so every app start checks again. AI Search reads it and, if every
// attempt failed, checks again when it opens (usePredictionGeoblock).
// Anything but a successful "not blocked" reads as blocked (fail-closed).
//
// Admin switch — settings others `keyring_PREDICTION_GEOBLOCK_CONFIG`:
//   { "enabled": false }  (object or its JSON string; a bare `false` works too)
// turns the whole IP block OFF (forced countries such as VN included), e.g. to
// let the team test prediction from Vietnam. Missing / anything else → ON (the
// fail-closed default). The check still runs while it is off, so switching it
// back on applies the latest result at once, with no new request.
//
// Redux shape (initState.predictionGeoblockInit):
//   { status: 'idle' | 'checking' | 'success' | 'failed',
//     blocked, country, region, attempt, checkedAt }

export const POLYMARKET_GEOBLOCK_URL = 'https://polymarket.com/api/geoblock'

// Settings others key of the admin on/off switch (see the header comment).
export const GEOBLOCK_SETTING_KEY = 'keyring_PREDICTION_GEOBLOCK_CONFIG'

// Countries treated as blocked whatever the endpoint says (ISO 3166-1 alpha-2).
export const FORCE_BLOCKED_COUNTRIES = ['VN']

export const GEOBLOCK_STATUS = {
  IDLE: 'idle',
  CHECKING: 'checking',
  SUCCESS: 'success',
  FAILED: 'failed'
}

// Attempts per check (first try included), timeout of each attempt, and the
// wait before retry n (n × RETRY_DELAY_MS: 1 s, 2 s, 3 s, 4 s).
export const MAX_ATTEMPTS = 5
const TIMEOUT_MS = 10000
const RETRY_DELAY_MS = 1000

// The running check, so concurrent callers (App start + AI Search) share it.
let inFlight = null

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// The geoblock slice of a Redux state (defaults when missing).
export const selectPredictionGeoblock = (state) => state?.predictionGeoblockRedux || initState.predictionGeoblockInit

// Blocked unless a check succeeded and answered "not blocked".
export const isGeoblockStateBlocked = (geoblock) => !(geoblock?.status === GEOBLOCK_STATUS.SUCCESS && geoblock.blocked === false)

// Whether the admin keeps the IP block on. Only an explicit `false` — the
// value itself or its `enabled` field, raw or as a JSON string — turns it off.
export const isGeoblockEnabled = (rawConfig) => {
  let config = rawConfig
  if (typeof config === 'string') {
    try {
      config = JSON.parse(config)
    } catch (_e) {
      return true
    }
  }
  if (config === false) return false
  return !(config && typeof config === 'object' && config.enabled === false)
}

// The admin switch of a Redux state (settings others).
export const selectGeoblockEnabled = (state) => isGeoblockEnabled(state?.settingsRedux?.others?.[GEOBLOCK_SETTING_KEY])

// Whether prediction must be off in a Redux state: the admin switch is on AND
// the IP check did not answer "not blocked". Use this (not
// isGeoblockStateBlocked) wherever prediction is gated.
export const selectPredictionGeoBlocked = (state) => selectGeoblockEnabled(state) && isGeoblockStateBlocked(selectPredictionGeoblock(state))

const getGeoblock = () => selectPredictionGeoblock(storeRedux.getState())

const setGeoblock = (patch) => {
  storeRedux.dispatch(PageReduxAction.setPredictionGeoblock({ ...getGeoblock(), ...patch }))
}

// Whether prediction must be off right now (sync, reads Redux).
export const isPredictionGeoBlocked = () => selectPredictionGeoBlocked(storeRedux.getState())

// Blocked when the endpoint says so, or the country is force-blocked.
export const isGeoblockResponseBlocked = (data) => {
  const country = typeof data?.country === 'string' ? data.country.toUpperCase() : ''
  return data?.blocked === true || FORCE_BLOCKED_COUNTRIES.includes(country)
}

// One request. Throws on anything that is not a usable answer — network error
// (status 0), timeout, non-2xx, or a body without a boolean `blocked` — so the
// caller retries it.
const requestOnce = async () => {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = setTimeout(() => controller?.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(POLYMARKET_GEOBLOCK_URL, { method: 'GET', signal: controller?.signal })
    if (!res.ok) throw new Error(`geoblock HTTP ${res.status}`)
    const data = await res.json()
    if (typeof data?.blocked !== 'boolean') throw new Error('geoblock: invalid response')
    return data
  } finally {
    clearTimeout(timer)
  }
}

// Check the current IP, up to MAX_ATTEMPTS attempts in total, writing progress
// and the result to Redux. Never throws; resolves with the Redux slice.
// Concurrent calls share one run.
export const checkPredictionGeoblock = () => {
  if (inFlight) return inFlight
  inFlight = (async () => {
    try {
      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        // Fail-closed while checking: a retry never re-opens prediction early.
        setGeoblock({ status: GEOBLOCK_STATUS.CHECKING, blocked: true, attempt })
        try {
          const data = await requestOnce()
          setGeoblock({
            status: GEOBLOCK_STATUS.SUCCESS,
            blocked: isGeoblockResponseBlocked(data),
            country: typeof data.country === 'string' ? data.country.toUpperCase() : '',
            region: typeof data.region === 'string' ? data.region : '',
            checkedAt: Date.now()
          })
          return getGeoblock()
        } catch (_e) {
          if (attempt < MAX_ATTEMPTS) await wait(attempt * RETRY_DELAY_MS)
        }
      }
      setGeoblock({ status: GEOBLOCK_STATUS.FAILED, blocked: true, checkedAt: Date.now() })
      return getGeoblock()
    } finally {
      inFlight = null
    }
  })()
  return inFlight
}
