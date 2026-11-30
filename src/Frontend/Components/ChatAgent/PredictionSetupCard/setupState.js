import { useCallback, useEffect, useRef, useState } from 'react'
import { activeSetupRun, runAccountSetup, setupErrorKey, watchSetupRuns } from './setupAccount'

// The setup's view state, shared by the chat card and the setup drawer: both
// show the same run, so both derive their state the same way from it.
//
// Chat cards are persisted, not refreshed: the state is restored from the
// card's `txState` and nothing is read on mount. The account is only checked
// by a run, which only the user starts.

// The setup steps in the order the core runs them, keyed by its step ids.
export const STEPS = [
  { id: 'deploy', flag: 'deployed', label: 'predictionSetupStepWallet' },
  { id: 'enable_trading', flag: 'trading', label: 'predictionSetupStepTrading' },
  { id: 'approve', flag: 'approved', label: 'predictionSetupStepApprove' }
]
const DONE_STEP = 'done'

export const PHASE = {
  IDLE: 'idle',
  RUNNING: 'running',
  DONE: 'done',
  ERROR: 'error'
}

const allDone = (status) => STEPS.every((s) => status[s.flag] === true)

// A step reported as started means every step before it has finished.
export const statusAfterStep = (status, step) => {
  if (step === DONE_STEP) return { trading: true, deployed: true, approved: true }
  const index = STEPS.findIndex((s) => s.id === step)
  if (index <= 0) return status
  const next = { ...status }
  for (let i = 0; i < index; i++) next[STEPS[i].flag] = true
  return next
}

/**
 * The card's state as last persisted in `txState`
 * ({ deployed, trading, approved, completed?, failedStep?, errorKey? }), else
 * the payload's own snapshot. Trading is never in the payload: it lives on the
 * device (saved credentials), so it shows as pending until a run says.
 */
export const restoreSetup = (props) => {
  const saved = props?.txState || {}
  const status = saved.completed
    ? statusAfterStep({}, DONE_STEP)
    : {
      trading: saved.trading === true,
      deployed: saved.deployed === true || props?.deployed === true,
      approved: saved.approved === true || props?.approved === true
    }
  const phase = saved.completed || allDone(status) ? PHASE.DONE : saved.errorKey ? PHASE.ERROR : PHASE.IDLE
  const failed = phase === PHASE.ERROR
  return {
    phase,
    status,
    activeStep: null,
    failedStep: failed ? saved.failedStep || null : null,
    errorKey: failed ? saved.errorKey : null
  }
}

/** What the card persists into its `txState`. */
export const toTxState = (state) => ({
  ...state.status,
  ...(state.phase === PHASE.DONE ? { completed: true } : {}),
  ...(state.phase === PHASE.ERROR ? { failedStep: state.failedStep, errorKey: state.errorKey } : {})
})

/**
 * Follows `run` from the state `from`, calling `onChange(state)` on every
 * change until it settles. Returns the unsubscribe.
 */
export const followRun = (run, from, onChange) => {
  let active = true
  let state = { ...from, phase: PHASE.RUNNING, activeStep: null, failedStep: null, errorKey: null }
  const emit = (next) => {
    state = next
    if (active) onChange(next)
  }
  const listener = (step) => emit({ ...state, activeStep: step, status: statusAfterStep(state.status, step) })

  emit(state)
  run.listeners.add(listener)
  if (run.step) listener(run.step)
  run.promise.then(
    () => emit({ ...state, phase: PHASE.DONE, activeStep: null, status: statusAfterStep({}, DONE_STEP) }),
    (error) => {
      // The core names the failed step, which may never have been reported as
      // started: every step before it has finished all the same.
      const failed = error?.step || state.activeStep || null
      emit({
        ...state,
        phase: PHASE.ERROR,
        activeStep: null,
        failedStep: failed,
        errorKey: setupErrorKey(error),
        status: failed ? statusAfterStep(state.status, failed) : state.status
      })
    }
  ).finally(() => run.listeners.delete(listener))
  return () => {
    active = false
    run.listeners.delete(listener)
  }
}

/**
 * Start the setup for `signer` — or return the run already in flight. A new
 * run is persisted through `onPersist(txState)` at every step, independently of
 * whichever card or drawer is mounted: either may be gone before it ends.
 */
export const startSetup = ({ signer, nfcProxy, from, onPersist }) => {
  const running = activeSetupRun(signer)
  if (running) return running
  const run = runAccountSetup({ signer, nfcProxy })
  run.promise.catch((error) => {
    if (__DEV__) console.warn(`[PredictionSetup] failed at ${error?.step}: ${error?.message}`)
  })
  followRun(run, from, (state) => onPersist?.(toTxState(state)))
  return run
}

/**
 * The setup state of `signer`, starting from `init` (a state or a lazy
 * initializer) and following every run for it: the one in flight at mount (or
 * `run`, which may already have settled), and any started later.
 * `onSettle` is called when a followed run finishes or fails.
 */
export const useSetupRun = (signer, init, { run, onSettle } = {}) => {
  const [state, setState] = useState(init)
  const stateRef = useRef(state)
  const stopRef = useRef(null)
  const settleRef = useRef(onSettle)
  settleRef.current = onSettle
  const runRef = useRef(run)

  const follow = useCallback((target) => {
    stopRef.current?.()
    stopRef.current = followRun(target, stateRef.current, (next) => {
      const settled = next.phase !== stateRef.current.phase && (next.phase === PHASE.DONE || next.phase === PHASE.ERROR)
      stateRef.current = next
      setState(next)
      if (settled) settleRef.current?.()
    })
  }, [])

  useEffect(() => {
    if (!signer) return undefined
    const id = String(signer).toLowerCase()
    const current = activeSetupRun(signer) || runRef.current
    if (current) follow(current)
    const unwatch = watchSetupRuns((runSigner, started) => {
      if (runSigner === id) follow(started)
    })
    return () => {
      unwatch()
      stopRef.current?.()
    }
  }, [signer, follow])

  return state
}
