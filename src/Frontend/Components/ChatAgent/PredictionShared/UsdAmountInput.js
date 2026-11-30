import React, { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import BigNumber from 'bignumber.js'

import InputCustom from 'frontend/Components/UI/InputCustom'
import { Colors, getSizeImgSquare } from 'common/styles'

// Dollars carry cents: the fraction part is capped at 2 digits (as Swap's MAX_DECIMAL_2USD).
export const USD_DECIMALS = 2

const styles = StyleSheet.create({
  // Swap's token-IN USD row: one icon-height line under the big amount.
  row: {
    height: getSizeImgSquare('large'),
    flexDirection: 'row',
    alignItems: 'center'
  },
  full: {
    width: '100%'
  },
  text: {
    color: Colors.TEXT_MEDIUM
  }
})

/** A typed dollar amount: a comma is a dot, digits and one dot only, ≤ 2 decimals. */
export const sanitizeUsdText = (value) => {
  const out = String(value ?? '').replace(/\$/g, '').replace(/,/g, '.').replace(/[^0-9.]/g, '')
  const dot = out.indexOf('.')
  return dot === -1 ? out : `${out.slice(0, dot)}.${out.slice(dot + 1).replace(/\./g, '').slice(0, USD_DECIMALS)}`
}

/** "1234.5" → "1,234.50" for the blurred row (cut, never rounded up), '' when empty. */
const formatUsdText = (value) => {
  const bn = BigNumber(value)
  return value === '' || !bn.isFinite() ? '' : bn.decimalPlaces(USD_DECIMALS, BigNumber.ROUND_DOWN).toFormat(USD_DECIMALS)
}

/**
 * The editable "$" line under an amount, as Swap's token-IN USD row: muted, one
 * line high, "$" leading. While focused it shows the raw typed value (no
 * reformatting mid-keystroke); blurred, the same number with thousands and cents.
 * `value` is plain USD (a string, ≤ 2 decimals); `onChangeText` gets it sanitized.
 * Always USD, not the app's display currency: Polymarket cash, minimums and
 * quotes are all in dollars.
 */
export default function UsdAmountInput ({ value, onChangeText, disabled, testID = 'usd-amount' }) {
  const [focused, setFocused] = useState(false)
  const text = focused ? String(value ?? '') : formatUsdText(value)
  return (
    <View style={styles.row}>
      <View style={styles.full}>
        <InputCustom
          variant='empty'
          useNativePlaceholder
          testID={testID}
          isDisable={disabled}
          value={focused || text ? `$${text}` : ''}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChangeText={(v) => onChangeText?.(sanitizeUsdText(v))}
          keyboardType='decimal-pad'
          placeholder='$0'
          placeholderTextColor={Colors.TEXT_MEDIUM}
          inputConfig={{ style: styles.text }}
        />
      </View>
    </View>
  )
}
