import React, { memo, useCallback, useMemo, useRef } from 'react'
import { View, TouchableOpacity } from 'react-native'

import MyText from 'frontend/Components/UI/MyText'
import GlassView from 'frontend/Components/UI/GlassView'
import { getPolymarketBuilderCredentials } from 'frontend/Services/keyringAgent'

import { CardButton, tt } from '../PredictionShared/ui'
import styles from '../PredictionShared/styles'
import { PHASE, restoreSetup, useSetupRun } from './setupState'
import { openSetupDrawer } from './openSetupDrawer'

/**
 * Offers the user's Polymarket account setup from the `PredictionSetupCard`
 * UIPayload of open-prediction-setup (or of any prediction tool that found no
 * account): create the Polymarket wallet, enable trading, approve the trading
 * tokens — gasless, signed once from the user's wallet (a keycard is scanned
 * once for the whole run; see setupAccount).
 *
 * The card only says where the setup stands and starts it: the run itself is
 * shown in the setup drawer (SetupDrawerContent), as a transaction timeline.
 *
 * Chat cards are persisted, not refreshed: mounting reads nothing from the
 * network, it restores the last state persisted in `txState` (or the payload's
 * snapshot). The account is only checked when the user taps the button — the
 * run skips every step already done, so a card that is behind the account
 * simply finishes as ready.
 *
 * props: { signer, wallet, walletKind, deployed, approved, txState? }
 */
const PredictionSetupCard = ({ props, language, onSend, onPersist, onStatusChange, screenRef }) => {
  const signer = props?.signer
  const builderReady = useMemo(() => !!getPolymarketBuilderCredentials(), [])
  // Host callbacks are recreated on every render of the bubble; read through a
  // ref. The run persists through it too, after this card may have unmounted.
  const hostRef = useRef({ onPersist, onStatusChange })
  hostRef.current = { onPersist, onStatusChange }

  const state = useSetupRun(signer, () => restoreSetup(props), {
    onSettle: () => hostRef.current.onStatusChange?.()
  })
  const { phase, errorKey } = state

  const open = useCallback(() => {
    if (!signer || !builderReady) return
    openSetupDrawer({
      screenRef,
      signer,
      wallet: props?.wallet,
      language,
      onSend,
      from: state,
      onPersist: (txState) => hostRef.current.onPersist?.(txState)
    })
  }, [signer, builderReady, screenRef, language, onSend, state, props?.wallet])

  if (!props || typeof signer !== 'string') return null

  const buttonKey = phase === PHASE.RUNNING
    ? 'predictionSetupViewProgress'
    : phase === PHASE.ERROR ? 'predictionSetupRetry' : 'predictionSetupButton'

  return (
    <View style={styles.container}>
      <MyText selectable fontWeight={700} style={styles.title}>
        {tt('predictionSetupTitle', language)}
      </MyText>
      <MyText selectable style={styles.meta}>
        {tt('predictionSetupGasless', language)}
      </MyText>

      {phase === PHASE.RUNNING && (
        <MyText selectable style={styles.note}>
          {tt('predictionSetupInProgress', language)}
        </MyText>
      )}
      {phase === PHASE.ERROR && errorKey && (
        <MyText selectable variant='small' style={styles.error}>
          {tt(errorKey, language)}
        </MyText>
      )}
      {!builderReady && phase !== PHASE.DONE && (
        <MyText selectable variant='small' style={styles.error}>
          {tt('predictionSetupUnavailable', language)}
        </MyText>
      )}

      {builderReady && phase !== PHASE.DONE && (
        <TouchableOpacity activeOpacity={0.8} style={styles.buttonWrap} onPress={open}>
          <GlassView interactive effect='clear' style={styles.button}>
            <MyText style={styles.buttonText} numberOfLines={1}>
              {tt(buttonKey, language)}
            </MyText>
          </GlassView>
        </TouchableOpacity>
      )}

      {phase === PHASE.DONE && (
        <>
          <MyText selectable fontWeight={700} style={styles.badge}>
            {tt('predictionSetupReady', language)}
          </MyText>
          <CardButton
            label={tt('predictionSetupDepositLabel', language)}
            prompt={tt('predictionSetupDepositPrompt', language)}
            onPress={(prompt) => typeof onSend === 'function' && onSend(prompt, language)}
          />
        </>
      )}
    </View>
  )
}

export default memo(PredictionSetupCard)
