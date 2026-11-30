import React from 'react'
import { StyleSheet } from 'react-native'
import { ScrollView } from 'react-native-gesture-handler'

import MyViewPage from 'frontend/Components/UI/MyViewPage'
import TitleDrawer from 'frontend/Components/UI/TitleDrawer'
import { getHeightHeaderDrawer, getSafeAreaValues, pixelByHeight, pixelByWidth, PADDING_TOP_CONTAINER_DRAWER } from 'common/styles'

// MyViewPage's side padding, moved inside the scroll (see `scrollView`).
const PAGE_PADDING = pixelByWidth(16)

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingTop: PADDING_TOP_CONTAINER_DRAWER
  },
  // Edge to edge, with the page's side padding inside the content instead: a
  // ScrollView clips what leaves its bounds, and a liquid-glass button swells
  // when pressed — flush against the edge, its press bounce was cut off.
  scrollView: {
    paddingTop: pixelByHeight(8),
    marginHorizontal: -PAGE_PADDING
  },
  // The content scrolls under the blurred header, so it starts below it.
  content: {
    paddingHorizontal: PAGE_PADDING,
    paddingTop: getHeightHeaderDrawer(),
    paddingBottom: getSafeAreaValues().bottom + pixelByHeight(16)
  }
})

/**
 * The frame of a full-height prediction drawer, the same as the app's other
 * full drawers (Send / Withdraw / Exchange on TokenDetailScreen): MyViewPage,
 * a blurred TitleDrawer with the drawer's icon and title and its one action in
 * the header's right slot (always reachable without scrolling), and the
 * content scrolling beneath it.
 *
 * `scrollProps` / `kbPad` come from useKeyboardScroll when the content has an
 * input: the sheet stays anchored and the content makes room for the keyboard.
 */
const DrawerFrame = ({ icon, title, action, scrollProps, kbPad = 0, children }) => (
  <MyViewPage style={styles.container}>
    <TitleDrawer
      absolute
      hasBlur
      leftIcon={icon}
      title={title}
      rightElement={action || undefined}
    />
    <ScrollView
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps='handled'
      {...scrollProps}
      style={styles.scrollView}
      contentContainerStyle={[styles.content, kbPad ? { paddingBottom: kbPad } : null]}
    >
      {children}
    </ScrollView>
  </MyViewPage>
)

export default DrawerFrame
