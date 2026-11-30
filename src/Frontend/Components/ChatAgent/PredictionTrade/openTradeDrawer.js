import React from 'react'
import { openFullHeightDrawer } from '../PredictionShared/drawer'

/** The wallet that signs: the one the agent prepared the order for, else the active account. */
export const tradingSigner = (signer) => {
  if (typeof signer === 'string' && /^0x[0-9a-fA-F]{40}$/.test(signer)) return signer
  try {
    // Read lazily: the store is only needed when a trade is opened.
    const ReduxService = require('common/redux').default
    return ReduxService.getActiveAccount()?.account?.address || null
  } catch (e) {
    return null
  }
}

/**
 * Open the trade drawer at the screen level, full height (see
 * openFullHeightDrawer). The content is pushed once and owns its state (the
 * drawer snapshots its children).
 *
 * `order`: { eventTitle, marketLabel, image, market: { question, outcomes: [{ label, tokenId }] },
 *            outcomeIndex, side, amount, sellAll, signer? }
 * Returns false when it could not open (no screen, no wallet, nothing to trade).
 */
export function openTradeDrawer ({ screenRef, order, language, onSend }) {
  const signer = tradingSigner(order?.signer)
  if (typeof screenRef?.openDrawer !== 'function' || !signer || !(order?.market?.outcomes?.length > 0)) return false
  const close = () => screenRef?.closeDrawer?.()
  // Loaded on first use: the cards that offer a trade (detail, portfolio, order
  // card) render without pulling the drawer, its bottom-sheet input and the
  // live-book stream into their module graph.
  const TradeDrawerContent = require('./TradeDrawerContent').default
  return openFullHeightDrawer(screenRef, {
    // The sheet stays anchored at its full height while the keyboard is up
    // ('interactive' would lift the whole sheet over the screen header); the
    // content scrolls the amount field into view instead.
    keyboardBehavior: 'extend',
    children: (
      <TradeDrawerContent
        {...order}
        signer={signer}
        language={language}
        // A keycard account signs off its card — the scan sheet stacks on this drawer.
        nfcProxy={screenRef?.nfcProxy}
        onSend={onSend}
        onClose={close}
        // Its "Deposit" (short of cash) opens the deposit drawer on top of it.
        screenRef={screenRef}
      />
    )
  })
}
