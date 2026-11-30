import React, { useRef, useState } from 'react'
import { Keyboard, View } from 'react-native'
import Keys from 'react-native-keys'
import I18n from 'assets/Lang'
import images from 'assets/Image'
import MyViewPage from 'frontend/Components/UI/MyViewPage'
import TitleDrawer from 'frontend/Components/UI/TitleDrawer'
import MyButton from 'frontend/Components/UI/MyButton'
import MyText from 'frontend/Components/UI/MyText'
import InputCustom from 'frontend/Components/UI/InputCustom'
import { isDevMode, isDevModeUnlocked, setDevMode, unlockDevMode } from 'common/devMode'
import styles from './styles'

// Key of this drawer in SettingScreen.handleMenu.
export const DEV_MODE_MENU_KEY = 'devMode'

const STEP = {
  CONFIRM: 'confirm',
  PASSWORD: 'password'
}

// Empty when the build has no password → developer mode cannot be turned on.
const isDevModePassword = (value) => {
  const expected = Keys.secureFor('DEV_MODE_PASSWORD') || ''
  return !!expected && value === expected
}

/**
 * Turn developer mode on / off (see common/devMode).
 * Turning it on asks for the developer password until it has been entered once on
 * this device; turning it off never does.
 * @param {object} props
 * @param {object} props._this - SettingScreen (closeDrawer, showAlert)
 */
const DevMode = ({ _this }) => {
  // State when the drawer opened — the copy must not flip while the drawer closes.
  const [devMode] = useState(isDevMode)
  const done = useRef(false)
  const [step, setStep] = useState(STEP.CONFIRM)
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')

  const finish = async (enabled) => {
    done.current = true
    Keyboard.dismiss()
    await _this.closeDrawer()
    _this.showAlert(I18n.t(enabled ? 'DevMode.on' : 'DevMode.off'))
  }

  const onConfirm = () => {
    if (done.current) return
    if (devMode) {
      setDevMode(false)
      finish(false)
      return
    }
    if (isDevModeUnlocked()) {
      setDevMode(true)
      finish(true)
      return
    }
    setStep(STEP.PASSWORD)
  }

  const onChangePassword = (value) => {
    setPassword(value)
    if (error) setError('')
  }

  const onSubmitPassword = () => {
    if (done.current || !password) return
    if (!isDevModePassword(password)) {
      setError(I18n.t('v2.password.incorrectPassword'))
      return
    }
    unlockDevMode()
    finish(true)
  }

  if (step === STEP.PASSWORD) {
    return (
      <MyViewPage style={styles.container}>
        <TitleDrawer
          title={I18n.t('NFC.enterPass')}
          leftIcon={images.UIV2.icons.enterPrivateKey}
          rightElement={(
            <MyButton
              variant='primary'
              size='small'
              disableLiquidGlass
              isDisable={!password}
              onPress={onSubmitPassword}
              label={I18n.t('Initial.confirm')}
            />
          )}
        />
        <View style={styles.content}>
          <InputCustom
            value={password}
            onChangeText={onChangePassword}
            placeholder={I18n.t('NFC.enterPass')}
            typeInput='password'
            leftIcon={images.UIV2.icons.password}
            autoCapitalize='none'
            autoCorrect={false}
            spellCheck={false}
            returnKeyType='done'
            onSubmitEditing={onSubmitPassword}
            isError={!!error}
            errMessage={error}
            inputWrapperConfig={{ style: styles.passwordInput }}
          />
        </View>
      </MyViewPage>
    )
  }

  return (
    <MyViewPage style={styles.container}>
      <TitleDrawer
        title={I18n.t('DevMode.label')}
        leftIcon={images.UIV2.icons.settings.devMode}
        rightElement={(
          <MyButton
            size='small'
            disableLiquidGlass
            onPress={onConfirm}
            label={I18n.t(devMode ? 'DevMode.turnOff' : 'DevMode.turnOn')}
          />
        )}
      />
      <View style={styles.content}>
        <MyText className='text-medium text-center'>
          {I18n.t(devMode ? 'DevMode.confirmTurnOff' : 'DevMode.confirmTurnOn')}
        </MyText>
      </View>
    </MyViewPage>
  )
}

export default DevMode
