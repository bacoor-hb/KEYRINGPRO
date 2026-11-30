import React from 'react'
import LinearGradient from 'react-native-linear-gradient'
import { Colors } from 'common/styles'
import { View, StyleSheet } from 'react-native'
import { cn, mergeStyle } from 'common/tailwind'

const GRADIENT_COLORS = ['#212229', '#0F0F12']
const GRADIENT_LOCATIONS = [0.2358, 1]
const GRADIENT_START = { x: 0.5, y: 0 }
const GRADIENT_END = { x: 0.5, y: 1 }
const BG_FILL = { ...StyleSheet.absoluteFillObject, backgroundColor: '#1D1E24' }
const RADIUS = { default: 16, modal: 32 }

/**
 * @param {React.ReactNode} children - Content inside the gradient
 * @param {'default' | 'modal'} variant - Border radius preset
 * @param {boolean} disableClip - Use layered View mode for dynamically-mounted children (Fabric safety)
 * @param {object} gradient - Optional override `{ colors, locations, start, end, baseColor }`;
 *   omitted keys fall back to the default box gradient. Changing it only updates
 *   props on the same native views (no remount), so it is safe to toggle at runtime.
 */
const MyLinearGradient = ({ children, variant = 'default', disableClip = false, gradient, ...props }) => {
  const extraStyle = Array.isArray(props.style) ? [...props.style] : { ...props.style }
  const colors = gradient?.colors || GRADIENT_COLORS
  const locations = gradient?.locations || GRADIENT_LOCATIONS
  const start = gradient?.start || GRADIENT_START
  const end = gradient?.end || GRADIENT_END
  const baseFill = gradient?.baseColor ? { backgroundColor: gradient.baseColor } : null

  if (disableClip) {
    const radius = { borderRadius: RADIUS[variant] || RADIUS.default }
    return (
      <View
        {...props}
        // className={cn(variant === 'default' ? 'rounded-2xl' : 'rounded-[32px]')}
        // Base color lives on the container View itself so it always fills the rounded+bordered
        // shape perfectly (no transparent corner slivers). The gradient is just an overlay on top.
        style={[{
          borderRadius: variant === 'default' ? 16 : 32
        },
        styles.containerDefault, styles.noClip, styles.baseFill, baseFill, extraStyle]}>
        <LinearGradient
          colors={colors}
          locations={locations}
          start={start}
          end={end}
          style={[StyleSheet.absoluteFill, radius, mergeStyle(props?.configLinear?.style)]}
          pointerEvents='none'
        />
        {children}
      </View>
    )
  }

  return (
    <View
      {...props}
      className={cn(
        variant === 'default' ? 'rounded-2xl' : 'rounded-[32px]'
      )}
      style={[
        styles.containerDefault,
        extraStyle
      ]}>
      <View style={[BG_FILL, baseFill]} />
      <LinearGradient
        colors={colors}
        locations={locations}
        start={start}
        end={end}
      >
        {children}
      </LinearGradient>
    </View>
  )
}

export default MyLinearGradient

const styles = StyleSheet.create({
  containerDefault: {
    borderWidth: 1,
    position: 'relative',
    overflow: 'hidden',
    borderColor: Colors.BG_BOX_SMALL
  },
  noClip: {
    overflow: 'visible'
  },
  baseFill: {
    backgroundColor: '#1D1E24'
  }
})
