import React from 'react'
import { openFullHeightDrawer } from '../PredictionShared/drawer'
import { startSetup } from './setupState'

/**
 * Start (or join) the account setup and show it in a drawer at the screen
 * level, full height (see openFullHeightDrawer).
 *
 * The run starts here, on the user's tap, whether or not a drawer can open:
 * the card follows it either way.
 *
 * `from`: the card's current setup state. `wallet` (the Polymarket account)
 * lets "Deposit funds" open the deposit drawer once ready. Returns the run.
 */
export function openSetupDrawer ({ screenRef, signer, wallet, language, onSend, from, onPersist }) {
  const nfcProxy = screenRef?.nfcProxy
  const run = startSetup({ signer, nfcProxy, from, onPersist })
  if (typeof screenRef?.openDrawer !== 'function') return run

  // Loaded on first use, as the trade drawer is: the card renders without it.
  const SetupDrawerContent = require('./SetupDrawerContent').default
  openFullHeightDrawer(screenRef, {
    children: (
      <SetupDrawerContent
        signer={signer}
        wallet={wallet}
        screenRef={screenRef}
        from={from}
        run={run}
        language={language}
        onSend={onSend}
        onClose={() => screenRef?.closeDrawer?.()}
        onRetry={(current) => startSetup({ signer, nfcProxy, from: current, onPersist })}
      />
    )
  })
  return run
}
