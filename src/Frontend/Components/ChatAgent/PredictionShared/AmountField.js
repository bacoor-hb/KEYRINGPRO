import React from 'react'
import { View, StyleSheet } from 'react-native'

import MyText from 'frontend/Components/UI/MyText'
import AutoFitAmountInput from 'frontend/Screen/TokenDetailScreen/Component/Exchange/Components/AutoFitAmountInput'
import { Colors, getSizeImgSquare, pixelByHeight, pixelByWidth } from 'common/styles'
import OptionButton from './OptionButton'

const CIRCLE = getSizeImgSquare('large')

const styles = StyleSheet.create({
  // Apart from what is above it (the outcomes, the token row).
  wrap: {
    marginTop: pixelByHeight(18)
  },
  // Send's amount field: [left icon] + an underlined section ([input] + [Max]).
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: pixelByWidth(12),
    marginTop: pixelByHeight(14)
  },
  side: {
    justifyContent: 'center'
  },
  fieldLine: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: pixelByWidth(12),
    paddingVertical: pixelByHeight(8),
    borderBottomWidth: 1.5,
    borderBottomColor: Colors.BG_BOX_SMALL
  },
  input: {
    flex: 1,
    justifyContent: 'center'
  },
  // Color only: AutoFitAmountInput owns the size and the (locale's bold) font.
  amountText: {
    color: Colors.WHITE
  },
  // Send's fiat icon: the "$" in a bordered circle.
  usd: {
    width: CIRCLE,
    height: CIRCLE,
    borderRadius: CIRCLE / 2,
    borderWidth: pixelByWidth(3),
    borderColor: Colors.TEXT_MEDIUM,
    justifyContent: 'center',
    alignItems: 'center'
  },
  usdText: {
    color: Colors.TEXT_MEDIUM
  },
  meta: {
    marginTop: pixelByHeight(10)
  },
  // `meta` on the left, `metaAction` on its right, on one line.
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: pixelByWidth(12),
    marginTop: pixelByHeight(10)
  },
  metaText: {
    flexShrink: 1
  }
})

/** Send's fiat icon, for an amount in US dollars. */
export const UsdIcon = () => (
  <View style={styles.usd}>
    <MyText variant='subTitle' fontWeight={700} style={styles.usdText}>$</MyText>
  </View>
)

/**
 * An amount field the way the app's Send drawer lays one out: the label, then
 * an underlined row with the value — large, left-aligned, auto-shrinking to
 * keep the whole number visible (AutoFitAmountInput) — and the round Max
 * button; underneath, what is available (`meta`), with an optional control on
 * its right (`metaAction`, e.g. the trade drawer's Deposit). `leftIcon` names
 * the unit (a token icon, or UsdIcon for dollars). `style` adjusts the outer
 * spacing — e.g. no top margin when the field opens the drawer.
 */
const AmountField = ({ label, leftIcon, value, onChangeText, placeholder = '0', disabled, meta, metaAction, maxLabel, onMax, style }) => (
  <View style={[styles.wrap, style]}>
    <MyText selectable variant='subTitle' className='text-medium' fontWeight={700}>{label}</MyText>
    <View style={styles.fieldRow}>
      {!!leftIcon && <View style={styles.side}>{leftIcon}</View>}
      <View style={styles.fieldLine}>
        <View style={styles.input}>
          <AutoFitAmountInput
            value={value}
            onChangeText={onChangeText}
            keyboardType='decimal-pad'
            // Always fit, as Send's amount fields: no floor, no overflow.
            minScale={0}
            placeholder={placeholder}
            placeholderTextColor={Colors.TEXT_LOW}
            textStyle={styles.amountText}
            disabled={disabled}
          />
        </View>
        {!!onMax && (
          <View style={styles.side}>
            <OptionButton disabled={disabled} onPress={onMax}>
              <MyText variant='small' className='text-brand'>{maxLabel}</MyText>
            </OptionButton>
          </View>
        )}
      </View>
    </View>
    {metaAction
      ? (
        <View style={styles.metaRow}>
          <MyText selectable variant='small' className='text-medium' style={styles.metaText}>{meta}</MyText>
          {metaAction}
        </View>
      )
      : !!meta && <MyText selectable variant='small' className='text-medium' style={styles.meta}>{meta}</MyText>}
  </View>
)

export default AmountField
