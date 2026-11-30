import React, { useRef, useState } from 'react'

import MyText from 'frontend/Components/UI/MyText'

import { PillButton, tt } from './ui'
import { tradingSigner } from '../PredictionTrade/openTradeDrawer'
import styles from './styles'

const CLAIM = { IDLE: 'idle', CLAIMING: 'claiming', DONE: 'done', ERROR: 'error' }

/**
 * Claims a resolved winner's pUSD now (redeem, gasless, one signature).
 * Polymarket's AutoRedeemer also does it on its own after resolution, so an
 * already-settled position answers "already claimed" rather than failing.
 * Signed by the active wallet, which must own `wallet` (the account shown).
 * Used by the portfolio's positions and the trade drawer's result panel.
 */
export default function ClaimButton ({ wallet, conditionId, language, nfcProxy }) {
  const [state, setState] = useState(CLAIM.IDLE)
  const [errorKey, setErrorKey] = useState(null)
  const busy = useRef(false)

  const claim = async () => {
    if (busy.current) return
    busy.current = true
    setState(CLAIM.CLAIMING)
    setErrorKey(null)
    // Loaded on first use, as the trade drawer is: the card renders without the
    // signing stack.
    const { claimErrorKey, claimWinnings, ownedAccountWallet } = require('./accountActions')
    try {
      const signer = tradingSigner()
      const owned = signer ? await ownedAccountWallet(signer) : null
      if (!owned || owned.toLowerCase() !== String(wallet).toLowerCase()) {
        setErrorKey('predictionClaimWrongWallet')
        setState(CLAIM.ERROR)
        return
      }
      await claimWinnings({ signer, wallet: owned, conditionId, nfcProxy })
      setState(CLAIM.DONE)
    } catch (error) {
      setErrorKey(claimErrorKey(error))
      setState(CLAIM.ERROR)
    } finally {
      busy.current = false
    }
  }

  if (state === CLAIM.DONE) {
    return (
      <MyText selectable fontWeight={700} style={[styles.badge, styles.claimNote]}>
        {tt('predictionClaimDone', language)}
      </MyText>
    )
  }
  if (state === CLAIM.CLAIMING) {
    return (
      <MyText selectable style={[styles.note, styles.claimNote]}>
        {tt('predictionClaiming', language)}
      </MyText>
    )
  }
  return (
    <>
      {state === CLAIM.ERROR && !!errorKey && (
        <MyText selectable variant='small' style={[styles.error, styles.claimNote]}>
          {tt(errorKey, language)}
        </MyText>
      )}
      <PillButton label={tt('predictionClaim', language)} onPress={claim} />
    </>
  )
}
