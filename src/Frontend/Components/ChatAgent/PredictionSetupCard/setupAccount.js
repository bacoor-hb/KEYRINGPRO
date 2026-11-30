import { ethers } from 'ethers'
import { runPolymarketOnboarding } from 'keyring-agent-core'
import { resolvePrivateKey } from 'frontend/Hooks/useSendTx'
import { getDataFromSecureStorage, initSecureStorage, storeDataToSecureStorage } from 'common/storage/secureStorage'
import { getPolymarketBuilderCredentials } from 'frontend/Services/keyringAgent'

// Polymarket account setup, run on the device: the core drives the steps
// (create the wallet → enable trading → approvals, all gasless) and asks for
// signatures; this file supplies them from the user's own key and keeps the
// trading credentials it gets back.
//
// One NFC tap per run, whatever the run needs: the key is read once, at the
// first signature the core asks for (not before — a run that fails on the
// network first never costs a tap), reused for the rest of that run, and
// dropped when it ends. The next run reads it again: there is no session key.

/** Encrypted-storage key of a signer's CLOB credentials. Per signer: they are bound to it. */
export const credentialsStorageKey = (signer) =>
  `polymarket_clob_credentials:${String(signer || '').toLowerCase()}`

const isCredentials = (value) =>
  !!value && ['key', 'secret', 'passphrase'].every((field) => typeof value[field] === 'string' && value[field])

/** Saved CLOB credentials of a signer — "trading enabled" — or null. */
export const loadCredentials = async (signer) => {
  await initSecureStorage()
  const saved = getDataFromSecureStorage(credentialsStorageKey(signer))
  return isCredentials(saved) ? saved : null
}

/** Encrypted (MMKV secure storage): they authenticate trades as this signer. */
export const saveCredentials = async (signer, credentials) => {
  if (!isCredentials(credentials)) return
  await initSecureStorage()
  const { key, secret, passphrase } = credentials
  storeDataToSecureStorage(credentialsStorageKey(signer), { key, secret, passphrase })
}

// ethers v5 cannot take a bigint; the core may send one for integer fields.
const withoutBigints = (value) =>
  JSON.parse(JSON.stringify(value, (_key, v) => (typeof v === 'bigint' ? v.toString() : v)))

// Empty domain fields are dropped, as in signX402: ethers treats a present but
// undefined field as part of the domain, where the server hashed it absent.
const cleanDomain = (domain) => Object.fromEntries(Object.entries(domain || {}).filter(([, v]) => v != null))

/**
 * The core's signer bridge for `address`, signing with a key obtained lazily
 * through `getPrivateKey` (called at most once). Each signature is recovered
 * and checked: a payload mismatch must fail here, by name, rather than as a
 * relayer or CLOB rejection nobody can read.
 */
export const createSignerBridge = (address, getPrivateKey) => {
  let walletPromise = null
  const wallet = () => {
    if (!walletPromise) {
      walletPromise = Promise.resolve(getPrivateKey()).then((privateKey) => {
        const signer = new ethers.Wallet(privateKey)
        if (signer.address.toLowerCase() !== String(address).toLowerCase()) {
          throw new Error('The key read does not belong to this wallet')
        }
        return signer
      })
      // A failed read (NFC cancelled) must not poison a retry within the run.
      walletPromise.catch(() => {
        walletPromise = null
      })
    }
    return walletPromise
  }

  return {
    address,
    async signTypedData (payload) {
      const { domain, types, message } = withoutBigints(payload)
      const signer = await wallet()
      const typedDomain = cleanDomain(domain)
      const signature = await signer._signTypedData(typedDomain, types, message)
      const recovered = ethers.utils.verifyTypedData(typedDomain, types, message, signature)
      if (recovered.toLowerCase() !== String(address).toLowerCase()) {
        throw new Error(`Polymarket signature recovers to ${recovered}, expected ${address}`)
      }
      return signature
    },
    async signMessage (message) {
      const signer = await wallet()
      return signer.signMessage(ethers.utils.isHexString(message) ? ethers.utils.arrayify(message) : message)
    },
    // Drops the cached wallet (and the key it holds) at the end of a run.
    release () {
      walletPromise = null
    }
  }
}

/** The builder credentials are missing from this build: setup cannot run at all. */
export class SetupUnavailableError extends Error {
  constructor () {
    super('Polymarket builder credentials are not configured')
    this.name = 'SetupUnavailableError'
  }
}

/** The chatAgent.* key explaining a failed setup to the user. */
export const setupErrorKey = (error) => {
  if (error instanceof SetupUnavailableError) return 'predictionSetupUnavailable'
  const message = String(error?.message || '')
  if (/restrict|region|geoblock|jurisdiction|not available in your/i.test(message)) return 'predictionRegionRestricted'
  if (/not confirmed on-chain yet/i.test(message)) return 'predictionSetupPending'
  if (/reject|denied|cancel/i.test(message)) return 'predictionSetupCancelled'
  return 'predictionSetupFailed'
}

// One run per signer at a time, shared by every card showing it: a card that
// remounts mid-run (the chat list recycles rows) re-attaches to the run in
// flight instead of being able to start a second one, which would submit a
// second wallet deployment.
const activeRuns = new Map()

/** The run in flight for a signer, if any (see {@link runAccountSetup}). */
export const activeSetupRun = (signer) => activeRuns.get(String(signer || '').toLowerCase()) || null

// Told of every run as it starts, so a card and the drawer showing the same
// signer both follow a run that either of them (or a retry) started.
const runWatchers = new Set()

/** Calls `watcher(signerLowercase, run)` for each run started; returns the unsubscribe. */
export const watchSetupRuns = (watcher) => {
  runWatchers.add(watcher)
  return () => runWatchers.delete(watcher)
}

/**
 * Start — or join — the setup run for `signer`: every unfinished step, in
 * order. Returns the run `{ promise, step, listeners }`: subscribe to step
 * changes by adding a listener to `listeners` (and remove it on unmount); each
 * step is reported as it starts (`deploy` | `enable_trading` | `approve` |
 * `done`), and `step` holds the latest for a card that joins late. `promise`
 * resolves with the core's result or rejects with its error (a
 * `PolymarketOnboardingError` names the step) — running again resumes there.
 */
export const runAccountSetup = ({ signer, nfcProxy }) => {
  const id = String(signer || '').toLowerCase()
  const existing = activeRuns.get(id)
  if (existing) return existing

  const run = { step: null, listeners: new Set(), promise: null }
  const report = (step) => {
    run.step = step
    run.listeners.forEach((listener) => listener(step))
  }

  run.promise = (async () => {
    const builder = getPolymarketBuilderCredentials()
    if (!builder) throw new SetupUnavailableError()
    const credentials = await loadCredentials(signer)
    const bridge = createSignerBridge(signer, () => resolvePrivateKey(signer, nfcProxy))
    try {
      return await runPolymarketOnboarding({
        signer: bridge,
        builder,
        credentials,
        onStep: report,
        // Saved before the approvals, so a later failure never costs a
        // second "enable trading" signature (a second tap).
        onCredentials: (fresh) => saveCredentials(signer, fresh)
      })
    } finally {
      bridge.release()
    }
  })()
  activeRuns.set(id, run)
  runWatchers.forEach((watcher) => watcher(id, run))
  const settle = () => {
    if (activeRuns.get(id) === run) activeRuns.delete(id)
  }
  run.promise.then(settle, settle)
  return run
}
