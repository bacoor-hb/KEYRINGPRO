import React from 'react'
import { TouchableOpacity, StyleSheet } from 'react-native'

import { Colors, getSizeImgSquare } from 'common/styles'

const styles = StyleSheet.create({
  // Swap & Send's round option button (Exchange's btnOption).
  button: {
    borderColor: Colors.BG_BOX_SMALL,
    borderRadius: 100,
    borderWidth: 1,
    width: getSizeImgSquare('large'),
    height: getSizeImgSquare('large'),
    flexShrink: 0,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#1D1E24'
  },
  // Exchange's btnOptionSelected: the preset currently applied.
  selected: {
    backgroundColor: Colors.BG_BOX_SMALL
  }
})

/**
 * The round button Swap & Send use for their options — network / token
 * pickers, 50% / Max presets. One look for every round button of the
 * prediction drawers. `selected` highlights the preset currently applied.
 */
const OptionButton = ({ onPress, disabled, selected, testID, children }) => (
  // activeOpacity 1, as Swap's: the pressed state is the selection, not a flash.
  <TouchableOpacity
    activeOpacity={1}
    disabled={disabled}
    onPress={onPress}
    style={[styles.button, selected && styles.selected]}
    testID={testID}
  >
    {children}
  </TouchableOpacity>
)

export default OptionButton
