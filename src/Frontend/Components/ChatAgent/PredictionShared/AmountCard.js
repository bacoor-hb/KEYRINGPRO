import React from 'react'
import { View, StyleSheet } from 'react-native'

import MyText from 'frontend/Components/UI/MyText'
import MyIcon from 'frontend/Components/UI/MyIcon'
import images from 'assets/Image'
import AutoFitAmountInput from 'frontend/Screen/TokenDetailScreen/Component/Exchange/Components/AutoFitAmountInput'
import { Colors, getSizeImgSquare, pixelByHeight, pixelByWidth, sizeImageSquare } from 'common/styles'
import OptionButton from './OptionButton'

const ROW = getSizeImgSquare('large')

const styles = StyleSheet.create({
  // Swap's "Sell" card (Exchange's containerItem): one bordered, rounded box.
  card: {
    marginTop: pixelByHeight(12),
    borderWidth: 1,
    backgroundColor: Colors.BG_INPUT_FIELD,
    borderColor: Colors.BG_BOX_SMALL,
    borderRadius: 16,
    gap: pixelByWidth(14),
    paddingVertical: pixelByHeight(12),
    paddingHorizontal: pixelByWidth(12)
  },
  // Label on the left, the presets on the right, one button high.
  head: {
    height: ROW,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: pixelByWidth(12)
  },
  presets: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: pixelByWidth(12)
  },
  // The unit's icon, then the big amount.
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: pixelByWidth(12)
  },
  // Exchange's amountFlex: AutoFitAmountInput lays its TextInput out 5000px wide
  // (the fit is a transform), so the row must not take that as its minimum.
  amount: {
    flex: 1,
    minWidth: 0
  },
  // Color only: AutoFitAmountInput owns the size and the (locale's bold) font.
  amountText: {
    color: Colors.WHITE
  },
  // The amount's unit (the token symbol), at the row's right end: never squeezed by a long amount.
  unit: {
    flexShrink: 0
  },
  // The "$" line on the left, what is available on the right.
  foot: {
    minHeight: ROW,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: pixelByWidth(12)
  },
  footLeft: {
    flex: 1,
    minWidth: 0
  },
  footRight: {
    flexShrink: 1,
    textAlign: 'right'
  },
  // Swap's arrow between its two cards: a round button straddling the gap.
  // Same spacing as Swap: its column gap (2) + a 10px row + gap (2) ≈ 14px.
  arrowRow: {
    height: sizeImageSquare(10),
    marginVertical: pixelByHeight(2),
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1
  },
  arrow: {
    position: 'absolute',
    width: ROW,
    height: ROW,
    borderRadius: ROW / 2,
    borderWidth: 1,
    borderColor: Colors.BG_BOX_SMALL,
    backgroundColor: Colors.BG_INPUT_FIELD,
    justifyContent: 'center',
    alignItems: 'center'
  }
})

/**
 * Swap's arrow between "Sell" and "Buy": a round ↓ straddling the two cards,
 * spaced as Swap spaces them (~14px) — what goes in (the card above) becomes what comes out
 * (the card below).
 */
export const CardArrow = () => (
  <View style={styles.arrowRow}>
    <View style={styles.arrow}>
      <MyIcon variant='title' uri={images.UIV2.icons.goArrowDownMedium} />
    </View>
  </View>
)

/**
 * An amount the way Swap shows one (its "Sell" / "Buy" cards): a rounded box
 * with the label and round buttons on top (`presets`: `[{ key, label | icon,
 * onPress, selected, testID }]` — 50% / Max, or Swap's network / token
 * pickers), the unit's icon (`icon`: a token logo, or UsdIcon for dollars)
 * beside the big auto-fitting amount (`unit`, e.g. the token symbol, on its
 * right), and a bottom row: `footLeft` (e.g. the
 * editable "$" line, UsdAmountInput) and `footRight` (e.g. "Balance: 1.2 ETH").
 * `readOnly` shows an amount that is computed, not typed (the "Buy" side).
 * Used by the prediction deposit and withdraw drawers.
 */
const AmountCard = ({ label, icon, unit, value, onChangeText, placeholder = '0', disabled, readOnly, presets, footLeft, footRight, style }) => (
  <View style={[styles.card, style]}>
    <View style={styles.head}>
      <MyText selectable variant='subTitle' className='text-medium' fontWeight={700}>{label}</MyText>
      {Array.isArray(presets) && presets.length > 0 && (
        <View style={styles.presets}>
          {presets.map((p) => (
            <OptionButton key={p.key || p.label} disabled={disabled} selected={p.selected} onPress={p.onPress} testID={p.testID}>
              {p.icon
                ? <MyIcon uri={p.icon} variant='small' />
                : <MyText variant='small' className='text-brand'>{p.label}</MyText>}
            </OptionButton>
          ))}
        </View>
      )}
    </View>

    <View style={styles.amountRow}>
      {!!icon && <View>{icon}</View>}
      <View style={styles.amount}>
        <AutoFitAmountInput
          value={value}
          onChangeText={onChangeText}
          keyboardType='decimal-pad'
          // As Swap's: no readability floor, a long amount keeps shrinking to fit.
          minScale={0}
          placeholder={placeholder}
          placeholderTextColor={Colors.WHITE}
          textStyle={styles.amountText}
          disabled={disabled || readOnly}
        />
      </View>
      {!!unit && (
        <MyText selectable variant='subTitle' className='text-medium' fontWeight={700} style={styles.unit} numberOfLines={1}>{unit}</MyText>
      )}
    </View>

    {(!!footLeft || !!footRight) && (
      <View style={styles.foot}>
        <View style={styles.footLeft}>
          {typeof footLeft === 'string'
            ? <MyText selectable variant='small' className='text-medium' numberOfLines={1}>{footLeft}</MyText>
            : footLeft || null}
        </View>
        {!!footRight && (
          <MyText selectable variant='small' className='text-medium' style={styles.footRight} numberOfLines={1}>{footRight}</MyText>
        )}
      </View>
    )}
  </View>
)

export default AmountCard
