import React, { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'

import images from 'assets/Image'
import MyText from 'frontend/Components/UI/MyText'
import MyButton from 'frontend/Components/UI/MyButton'
import MyDotsLoading from 'frontend/Components/UI/MyDotsLoading'
import TxStepIcon from 'frontend/Components/UI/TxStepIcon'
import StatusMessage from 'frontend/Components/UI/StatusMessage'

import timelineStyles from '../TxStatusTimeline/styles'
import { buttonDots, tt } from '../PredictionShared/ui'
import { PHASE, STEPS, useSetupRun } from './setupState'
import { readDepositCard } from '../PredictionDepositCard/readDepositCard'
import { openDepositDrawer } from '../PredictionDepositCard/openDepositDrawer'
import DrawerFrame from '../PredictionShared/DrawerFrame'
import styles from './styles'

const STEP_ICON = {
  deploy: images.predictionSetupCreate,
  enable_trading: images.predictionSetupEnable,
  approve: images.UIV2.icons.approve
}

/**
 * The account setup in a full-height drawer (DrawerFrame, like the app's other
 * full drawers), drawn as a transaction timeline:
 * a node per step as it is reached (dots on the one running), then the
 * success / failure result. Same anatomy and stylesheet as TxStatusTimeline
 * and the Supply / Swap timelines.
 *
 * Follows the run the card started (`run`), and any retry started from here;
 * with no run (shown in place of the trade form), it waits on "Set up account".
 * With `onDone` (inside the trade drawer), a finished setup offers "Done", which
 * calls it — back to the trade form. Otherwise "Deposit funds" opens the deposit
 * drawer in place of this one — its data read first, the chat only as a fallback.
 */
const SetupDrawerContent = ({ signer, wallet, screenRef, from, run, language, onSend, onClose, onRetry, onDone }) => {
  const state = useSetupRun(signer, () => ({ ...from, phase: run ? PHASE.RUNNING : from?.phase || PHASE.IDLE }), { run })
  const { phase, status, activeStep, failedStep, errorKey } = state
  // Steps already done when the drawer opened are history: no pop-in for them.
  const doneAtOpen = useRef(from?.status || {}).current

  const running = phase === PHASE.RUNNING
  const nodes = STEPS.filter((s) => status[s.flag] === true || activeStep === s.id || failedStep === s.id)

  const done = phase === PHASE.DONE

  const mounted = useRef(true)
  useEffect(() => () => {
    mounted.current = false
  }, [])
  const [depositing, setDepositing] = useState(false)
  const deposit = async () => {
    if (depositing) return
    const fallback = () => {
      onClose?.()
      if (typeof onSend === 'function') onSend(tt('predictionSetupDepositPrompt', language), language)
    }
    if (!wallet || typeof screenRef?.openDrawer !== 'function') return fallback()
    setDepositing(true)
    try {
      const card = await readDepositCard({ wallet, owner: signer })
      if (!mounted.current) return
      if (!openDepositDrawer({ screenRef, card, language })) fallback()
    } catch (e) {
      if (mounted.current) fallback()
    } finally {
      if (mounted.current) setDepositing(false)
    }
  }

  // The drawer's one action, in the header's right slot as Send / Withdraw do.
  const doneButton = onDone
    ? <MyButton variant='primary' label={tt('predictionTradeDone', language)} onPress={onDone} />
    : <MyButton variant='primary' label={tt('predictionSetupDepositLabel', language)} isLoading={depositing} customLoading={buttonDots(depositing)} onPress={deposit} />
  const action = done
    ? doneButton
    : (
      <MyButton
        variant='primary'
        label={tt(phase === PHASE.ERROR ? 'predictionSetupRetry' : 'predictionSetupButton', language)}
        isLoading={running}
        customLoading={buttonDots(running)}
        onPress={() => onRetry?.(state)}
      />
    )

  return (
    <DrawerFrame icon={images.predictionSetup} title={tt('predictionSetupTitle', language)} action={action}>
      <MyText selectable style={styles.meta}>
        {tt(running ? 'predictionSetupInProgress' : 'predictionSetupGasless', language)}
      </MyText>

      <View style={timelineStyles.statusWrap}>
        {nodes.map((step) => (
          <View key={step.id}>
            {/* Head — the marker and the step it labels. */}
            <View style={timelineStyles.stepHeadRow}>
              <View style={timelineStyles.stepLeft}>
                <TxStepIcon uri={STEP_ICON[step.id]} animate={doneAtOpen[step.flag] !== true} />
              </View>
              <View style={timelineStyles.stepBodyLast}>
                <View style={timelineStyles.titleRow}>
                  <MyText selectable fontWeight={700}>{tt(step.label, language)}</MyText>
                  {running && activeStep === step.id && (
                    <MyDotsLoading style={timelineStyles.titleDots} source={images.threeDotsWhiteLoading} />
                  )}
                </View>
              </View>
            </View>
            {/* Trail — the connector down to the next node or the result. */}
            <View style={timelineStyles.stepTrailRow}>
              <View style={[timelineStyles.stepLeft, timelineStyles.trailLeft]}>
                <View style={timelineStyles.trailConnector} className='bg-box-small' />
              </View>
            </View>
          </View>
        ))}

        {(phase === PHASE.DONE || phase === PHASE.ERROR) && (
          <StatusMessage
            variant={phase === PHASE.DONE ? 'success' : 'error'}
            title={tt(phase === PHASE.DONE ? 'statusSuccess' : 'statusFailed', language)}
            titleConfig={{ className: phase === PHASE.DONE ? 'text-green' : 'text-red' }}
            message={tt(phase === PHASE.DONE ? 'predictionSetupReady' : errorKey || 'predictionSetupFailed', language)}
            style={timelineStyles.statusResult}
          />
        )}
      </View>
    </DrawerFrame>
  )
}

export default SetupDrawerContent
