import { Colors, PADDING_TOP_CONTAINER_DRAWER, pixelByWidth } from 'common/styles'
import { useLayoutEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import MyBgBlur from '../MyBlur'

const styles = StyleSheet.create({
  container: {
    // iOS: overlay pinned to the top, content scrolls underneath the blur.
    // Android: normal flow, content starts below the anchor.
    ...(ISIOS && {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0
    }),
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    overflow: 'hidden',
    zIndex: 2
  }
})

const ContainerAnchor = ({ defaultColor = 'transparent', fallbackColor = Colors.BLACK, children, style, onSetHeightContainer }) => {
  const [heightContainer, setHeightContainer] = useState(0)

  useLayoutEffect(() => {
    if (!ISIOS) {
      onSetHeightContainer?.(PADDING_TOP_CONTAINER_DRAWER)
    }
  }, [])

  const onLayout = (event) => {
    const { height } = event.nativeEvent.layout
    setHeightContainer(height)
    // Only the absolute (iOS) overlay needs the content below offset by its height
    if (ISIOS) onSetHeightContainer?.(height)
  }

  return (
    <View style={styles.container}>
      <View onLayout={onLayout} style={[{ position: 'relative' }, style]}>
        <MyBgBlur
          style={{
            borderTopLeftRadius: 34,
            borderTopRightRadius: 34,
            overflow: 'hidden'
          }}
          defaultColor={defaultColor}
          fallbackColor={fallbackColor}
          height={heightContainer} />
        <View style={{ paddingLeft: pixelByWidth(ISIOS ? 16 : 0), paddingRight: pixelByWidth(ISIOS ? 16 : 0) }} className='relative z-10'>
          {children}
        </View>
      </View>
    </View>
  )
}

export default ContainerAnchor
