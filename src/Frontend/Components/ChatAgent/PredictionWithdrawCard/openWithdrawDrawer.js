import React from 'react'
import { openFullHeightDrawer } from '../PredictionShared/drawer'

/**
 * Open the withdraw drawer at the screen level, full height (see
 * openFullHeightDrawer), for the card's withdrawal.
 *
 * `card`: the card's props ({ signer, wallet, recipient, cashUsd, destinations,
 * defaultDestination, prefillAmount }). `onDone(result)` runs once the pUSD is
 * sent. Returns false when it could not open (no screen to host it).
 */
export function openWithdrawDrawer ({ screenRef, card, language, onDone }) {
  if (typeof screenRef?.openDrawer !== 'function' || !card?.signer || !card?.wallet) return false
  // Loaded on first use, as the trade drawer is: the card renders without it.
  const WithdrawDrawerContent = require('./WithdrawDrawerContent').default
  return openFullHeightDrawer(screenRef, {
    // The sheet stays anchored at full height while the keyboard is up; the
    // content scrolls the amount field into view (see useKeyboardScroll).
    keyboardBehavior: 'extend',
    children: (
      <WithdrawDrawerContent
        {...card}
        language={language}
        // A keycard account signs off its card — the scan sheet stacks on this drawer.
        nfcProxy={screenRef?.nfcProxy}
        onDone={onDone}
        onClose={() => screenRef?.closeDrawer?.()}
        // The chat screen's (AISearch) active chain: without a destination named
        // in chat, the withdrawal starts on it, USDC first — as the deposit does.
        activeChainId={screenRef?.state?.selectedChainId ?? null}
        // Its network / token pickers stack on it, as Swap's do.
        screenRef={screenRef}
      />
    )
  })
}
