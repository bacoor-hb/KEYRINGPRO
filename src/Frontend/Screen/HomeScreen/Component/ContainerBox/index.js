import { pixelByHeight, pixelByWidth } from 'common/styles'
import MyLinearGradient from 'frontend/Components/UI/MyLinearGradient'
import { View } from 'react-native'
import createStyles from './styles'
import * as Animatable from 'react-native-animatable'

// EIP-7702 delegated account box. Figma: solid #2E0509 base under
// linear-gradient(159.61deg, #380B10 13.58%, rgba(13, 3, 4, 0.196189) 86.49%).
// start/end = the CSS 159.61deg direction projected onto the unit box.
const GRADIENT_7702 = {
  baseColor: '#2E0509',
  colors: ['#380B10', 'rgba(13, 3, 4, 0.196189)'],
  locations: [0.1358, 0.8649],
  start: { x: 0.326, y: 0.031 },
  end: { x: 0.674, y: 0.969 }
}

// 7702 box border: 1px solid #FFFFFF1A (width already 1 from MyLinearGradient —
// only the colour changes, so toggling it never changes view flattening).
const BORDER_7702 = { borderColor: '#FFFFFF1A' }

const ContainerBox = ({ children, noAnimation, is7702 }) => {
  const styles = createStyles()

  return (
    // react-native-animatable defaults useNativeDriver to FALSE, which put this
    // fade on the JS thread. It was NOT the cause of the home-screen jank (that
    // was measured separately), but fadeIn only animates opacity — which the
    // native driver supports — so there is no reason to pay for it in JS.
    <Animatable.View
      easing='linear'
      duration={200}
      useNativeDriver
      animation={noAnimation ? undefined : 'fadeIn'}>
      <MyLinearGradient
        style={[styles.containerBox, is7702 && BORDER_7702]}
        gradient={is7702 ? GRADIENT_7702 : undefined}>
        <View style={{ paddingHorizontal: pixelByWidth(12), gap: pixelByHeight(0) }}>
          {children}
        </View>
      </MyLinearGradient>
    </Animatable.View>

  )
}

export default ContainerBox
