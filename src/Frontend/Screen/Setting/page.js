import React, { useEffect, useRef } from 'react'
import { Pressable, View } from 'react-native'
import ReactNativeHapticFeedback from 'react-native-haptic-feedback'
import MyIcon from 'frontend/Components/UI/MyIcon'
import MyText from 'frontend/Components/UI/MyText'
import MyViewPage from 'frontend/Components/UI/MyViewPage'
import { pixelByHeight, pixelByWidth } from 'common/styles'
import I18n from 'assets/Lang'
import createStyles from './styles'
import MyActionRow from 'frontend/Components/UI/MyActionRow'
import images from 'assets/Image'
import { NAME_SCREEN } from 'common/constants/navigation'
import MyLinearGradient from 'frontend/Components/UI/MyLinearGradient'
import TitleScreen from 'frontend/Components/UI/TitleScreen'
import ScrollViewBlurHeader from 'frontend/Components/UI/ScrollViewBlurHeader'
import { APP_VERSION } from 'common/constants/app'
import { useDevMode, useDevModeUnlocked } from 'common/devMode'
import { DEV_MODE_MENU_KEY } from './Component/DevMode'

// Hidden developer mode: exactly this many taps on "Version", each within TAP_GAP_MS of the
// last. The series ends when no tap follows within TAP_GAP_MS; only then is it checked, so
// fewer or more taps open nothing.
const DEV_MODE_TAPS = 10
const DEV_MODE_TAP_GAP_MS = 1000
// App-standard haptic options (matches the rest of the app).
const HAPTIC_OPTIONS = { enableVibrateFallback: true, ignoreAndroidSystemSettings: false }

const SettingPage = (_this) => {
  const { func } = _this
  const { handleMenu } = func
  const styles = createStyles()
  const devMode = useDevMode()
  const devModeUnlocked = useDevModeUnlocked()
  const versionTaps = useRef({ count: 0, timer: null })

  useEffect(() => () => clearTimeout(versionTaps.current.timer), [])

  const onVersionPress = () => {
    const taps = versionTaps.current
    taps.count += 1
    clearTimeout(taps.timer)
    // Light tap the moment the 10th tap lands: stop here (an 11th tap cancels).
    if (taps.count === DEV_MODE_TAPS) ReactNativeHapticFeedback.trigger('impactLight', HAPTIC_OPTIONS)

    taps.timer = setTimeout(() => {
      const isExact = taps.count === DEV_MODE_TAPS
      taps.count = 0
      if (isExact) handleMenu(DEV_MODE_MENU_KEY)
    }, DEV_MODE_TAP_GAP_MS)
  }

  const sections = [
    [
      {
        keyScreen: NAME_SCREEN.customRPC,
        icon: images.UIV2.icons.settings.customRPC,
        title: I18n.t('v2.customRpc.title')
        // isDisable: true
      },
      {
        keyScreen: NAME_SCREEN.changeLanguage,
        icon: images.UIV2.icons.settings.language,
        title: I18n.t('MenuScreen.ChangeLanguageScreen.titleHeader')
        // rightContent: upperCase(localeRedux)
      },
      {
        keyScreen: NAME_SCREEN.regionalCurrency,
        icon: images.UIV2.icons.settings.currency,
        title: I18n.t('RegionalCurrencyScreen.titleHeader')
        // rightContent: currencyRedux
      },
      {
        keyScreen: NAME_SCREEN.information,
        icon: images.UIV2.icons.settings.information,
        title: I18n.t('MenuScreen.InformationScreen.titleHeader'),
        noBorder: !devModeUnlocked
      },
      devModeUnlocked && {
        keyScreen: DEV_MODE_MENU_KEY,
        icon: images.UIV2.icons.settings.devMode,
        title: I18n.t('DevMode.label'),
        rightContent: I18n.t(devMode ? 'DevMode.statusOn' : 'DevMode.statusOff'),
        noBorder: true
      }
    ].filter(Boolean),
    [
      {
        keyScreen: NAME_SCREEN.resetWallet,
        icon: images.UIV2.icons.settings.reset,
        title: I18n.t('ResetWarningScreen.resetWallet'),
        noBorder: true
      }
    ]
  ]

  const handleRoutePage = (keyScreen) => {
    handleMenu(keyScreen)
  }

  const ItemOption = ({ rightContent, ...props }) => {
    return (
      <MyActionRow
        containerStyle={{ opacity: props.isDisable ? 0.5 : 1 }}
        onPress={() => props.isDisable ? null : handleRoutePage(props.keyScreen)}
        rightElement={(
          <View
            style={{
              display: 'flex',
              gap: pixelByWidth(12),
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
            <MyText className='text-low'>
              {rightContent}
            </MyText>
            <View style={[styles.iconArrow]}>
              <MyIcon
                variant='small'
                uri={images.UIV2.icons.arrowRightLow}
              />
            </View>
          </View>
        )}
        {...props}
      />
    )
  }

  const renderItem = (item, index) => {
    return (
      <ItemOption
        {...item}
        rightContent={item.rightContent}
        noBorder={item.noBorder}
        key={`render-item-${index}`}
        title={item.title}
        icon={item.icon}
        iconConfig={{ style: { alignItems: 'flex-end' } }}
      />
    )
  }

  return (
    <MyViewPage isSetHeightLayout style={styles.container}>
      <ScrollViewBlurHeader>
        <TitleScreen
          title={I18n.t('MenuScreen.AboutMenu.settings')}
        />

        <View
          style={styles.contentContainer}
          showsVerticalScrollIndicator={false}
        >
          {sections.map((section, sectionIndex) => (
            <MyLinearGradient key={`section-${sectionIndex}`}>
              {/* <View style={{ paddingHorizontal: pixelByWidth(12), gap: pixelByHeight(12) }}> */}
              <View style={{ paddingRight: pixelByWidth(12), gap: pixelByHeight(0) }}>
                {section.map((item, itemIndex) => renderItem(item, itemIndex))}

              </View>
            </MyLinearGradient>

          ))}
        </View>
      </ScrollViewBlurHeader>
      <Pressable
        style={styles.versionPress}
        onPress={onVersionPress}
        hitSlop={8}
      >
        <MyText variant='small' className='text-low text-center'>
          Version {APP_VERSION}
        </MyText>
      </Pressable>
    </MyViewPage>
  )
}

export default SettingPage
