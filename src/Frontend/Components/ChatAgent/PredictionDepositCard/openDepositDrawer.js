import React from 'react'
import { openFullHeightDrawer } from '../PredictionShared/drawer'

/**
 * Open the deposit drawer at the screen level, full height (see
 * openFullHeightDrawer), for the card's deposit.
 *
 * `card`: { wallet, owner, depositAddress, options, assets, prefillAmount }.
 * `onSent(state)` runs once an in-app transfer confirms, `onCredited()` once
 * Polymarket credits it (the cash re-read). `stacked` opens it on
 * top of the drawer already open (the trade drawer's "Deposit"), closing back to
 * it. Returns false when it could not open (no screen to host it).
 */
export function openDepositDrawer ({ screenRef, card, language, onSent, onCredited, onCopy, initialTab, stacked = false }) {
  if (typeof screenRef?.openDrawer !== 'function' || !card?.depositAddress) return false
  // Loaded on first use, as the trade drawer is: the card renders without it.
  const DepositDrawerContent = require('./DepositDrawerContent').default
  return openFullHeightDrawer(screenRef, {
    addDrawer: stacked,
    // Anchored at full height while the keyboard is up; the content scrolls the
    // amount field into view (see useKeyboardScroll).
    keyboardBehavior: 'extend',
    children: (
      <DepositDrawerContent
        {...card}
        initialTab={initialTab}
        language={language}
        // A keycard account signs off its card — the scan sheet stacks on this drawer.
        nfcProxy={screenRef?.nfcProxy}
        onSent={onSent}
        onCredited={onCredited}
        onCopy={onCopy}
        onClose={() => screenRef?.closeDrawer?.()}
        // The chat screen's (AISearch) active chain: the deposit starts on it, USDC first.
        activeChainId={screenRef?.state?.selectedChainId ?? null}
        // Its network / token pickers stack on it, as Swap's do.
        screenRef={screenRef}
      />
    )
  })
}
