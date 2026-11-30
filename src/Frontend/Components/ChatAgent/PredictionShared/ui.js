import React, { useState } from 'react'
import { View, Image, Text, TouchableOpacity, Linking } from 'react-native'

import MyText from 'frontend/Components/UI/MyText'
import GlassView from 'frontend/Components/UI/GlassView'
import MyButton from 'frontend/Components/UI/MyButton'
import MyDotsLoading from 'frontend/Components/UI/MyDotsLoading'
import images from 'assets/Image'
import { getSizeStyle } from 'frontend/Components/UI/GlassView/sizeStyle'
import I18n, { resolveLocale } from 'assets/Lang'

import { formatChance, formatChangePoints, isSafeLink, outcomeKey } from './format'
import styles from './styles'

/** chatAgent.* string in the conversation's language (not the app's). */
export const tt = (key, language, opts) =>
  I18n.t(`chatAgent.${key}`, { ...(opts || {}), locale: resolveLocale(language) })

/**
 * The app's inline loading: the white three dots (MyDotsLoading), as Send /
 * Withdraw show theirs beside a text or in a button. A drawer's opening load is
 * DrawerLoading's blue dots instead.
 */
export const DotsLoading = (props) => <MyDotsLoading source={images.threeDotsWhiteLoading} {...props} />

/**
 * A drawer's content loading as it opens, as the app's own drawers show it
 * (Select a token / Select a network): the default blue dots, large.
 */
export const DrawerLoading = () => <MyDotsLoading variant='large' />

/**
 * MyButton's `customLoading` for a busy button: the dots while `loading`, else
 * nothing — passed only then, as MyButton drops its press feedback whenever one is set.
 */
export const buttonDots = (loading) => (loading ? <DotsLoading /> : null)

/** "Yes"/"No" translated; any other outcome (a team, a candidate) is a name and kept. */
export const outcomeText = (label, language) => {
  const key = outcomeKey(label)
  return key ? tt(key, language) : label
}

/** An outcome on its button: a game's team by its short name ("GEA", "LAL"), as polymarket.com's are; else outcomeText. */
export const outcomeButtonText = (outcome, language) => outcome?.shortLabel || outcomeText(outcome?.label, language)

/** Opens polymarket.com / polygonscan.com links only — anything else is ignored. */
export const openLink = (url) => {
  if (!isSafeLink(url)) return
  Linking.openURL(url).catch(() => {})
}

/**
 * Opens a block-explorer page the app built itself from its chain list
 * (`getUrlExplorerHash`: basescan, arbiscan, …), which
 * `openLink`'s polymarket / polygonscan allow-list would drop. https only.
 */
export const openExplorerLink = (url) => {
  if (typeof url !== 'string' || !/^https:\/\//.test(url)) return
  Linking.openURL(url).catch(() => {})
}

/**
 * The submit-a-prompt pill. Renders nothing without BOTH a label and a prompt:
 * a button that cannot say what it does, or cannot do anything, is worse than
 * none. The label falls back to the app's own translation when the agent
 * supplied none.
 */
export const CardButton = ({ label, prompt, onPress }) => {
  if (!label || !prompt) return null
  return (
    <TouchableOpacity activeOpacity={0.8} style={styles.buttonWrap} onPress={() => onPress(prompt)}>
      <GlassView interactive effect='clear' style={styles.button}>
        <MyText style={styles.buttonText} numberOfLines={1}>
          {label}
        </MyText>
      </GlassView>
    </TouchableOpacity>
  )
}

/** The same pill as CardButton, for an action that stays in the app (opens a drawer) rather than sending a prompt. */
export const PillButton = ({ label, onPress, style }) => {
  if (!label || typeof onPress !== 'function') return null
  return (
    <TouchableOpacity activeOpacity={0.8} style={[styles.buttonWrap, style]} onPress={onPress}>
      <GlassView interactive effect='clear' style={styles.button}>
        <MyText style={styles.buttonText} numberOfLines={1}>
          {label}
        </MyText>
      </GlassView>
    </TouchableOpacity>
  )
}

/** The event's image, or nothing when there is none or it fails to load. */
export const EventImage = ({ uri }) => {
  const [failed, setFailed] = useState(false)
  if (typeof uri !== 'string' || !/^https:\/\//.test(uri) || failed) return null
  return <Image source={{ uri }} style={styles.image} resizeMode='cover' onError={() => setFailed(true)} />
}

/**
 * A title that opens its polymarket.com page when it has one, and stays
 * long-press selectable either way. RN only honours `selectable` on the outer
 * Text, and a selectable Text inside a Touchable swallows its taps on Android —
 * so the link is a nested Text with its own onPress (as MessageBubble's
 * selectable Markdown keeps links tappable).
 */
export const LinkedTitle = ({ title, url, variant = 'default' }) => {
  const linked = isSafeLink(url)
  return (
    <MyText selectable fontWeight={700} variant={variant} numberOfLines={3} style={linked ? styles.link : styles.title}>
      {linked ? <Text onPress={() => openLink(url)}>{title}</Text> : title}
    </MyText>
  )
}

/**
 * The outcomes a market row offers to buy: its priced ones, else — a market
 * still tradable but without a displayed price (spread over 10¢ and no trade
 * yet, polymarket.com's rule) — its tradable ones with no chance
 * (`chancePercent: null`): the trade drawer prices them live from the book, as
 * polymarket.com's Buy buttons do. [] when neither.
 */
export const buyableOutcomes = (market) => {
  if (Array.isArray(market?.outcomes) && market.outcomes.length > 0) return market.outcomes
  const tradable = Array.isArray(market?.trade?.outcomes) ? market.trade.outcomes : []
  return tradable.map((o) => ({ label: o.label, shortLabel: o.shortLabel, chancePercent: null }))
}

/** The glass variant of an outcome: Yes green, No red, a name (a team, a candidate) neutral. */
export const outcomeVariant = (label) => {
  const key = outcomeKey(label)
  if (key === 'predictionYes') return 'success'
  if (key === 'predictionNo') return 'dangerous'
  return 'default'
}

/**
 * A tone button's content: the label, cut with "…" when the room runs out, and
 * the `value` (a price, a chance) beside it, never cut — a long name (a team, a
 * candidate) must not push the price out of sight.
 */
const ToneLabel = ({ label, value, textStyle }) => (
  <View style={styles.toneContent}>
    <MyText fontWeight={700} numberOfLines={1} style={[styles.toneLabel, textStyle]}>{label}</MyText>
    {value != null && value !== '' && (
      <MyText fontWeight={700} style={[styles.toneValue, textStyle]}>{value}</MyText>
    )}
  </View>
)

/**
 * The app's liquid-glass button (MyButton), toned and sharing its row with its
 * siblings — an outcome (Yes / No), a Buy / Sell: `variant` colors it (success /
 * dangerous / default) and `active: false` leaves it plain — the side not picked.
 * `value` sits beside the label and always shows in full (see ToneLabel).
 * Without `onPress` it is the same surface, only not tappable.
 */
export const ToneButton = ({ label, value, variant = 'default', active = true, onPress, disabled }) => {
  const textStyle = active ? styles.outcomeButtonText : styles.outcomeButtonTextIdle
  if (typeof onPress !== 'function') {
    return (
      <GlassView variant={active ? variant : 'default'} style={[getSizeStyle({ noMinWidth: true }), styles.outcomeSurface, styles.outcomeStatic]}>
        <ToneLabel label={label} value={value} textStyle={textStyle} />
      </GlassView>
    )
  }
  return (
    <MyButton
      className='flex-1'
      noMinWidth
      variant={active ? variant : 'default'}
      isDisable={disabled}
      onPress={onPress}
      style={styles.outcomeSurface}
    >
      <ToneLabel label={label} value={value} textStyle={textStyle} />
    </MyButton>
  )
}

/**
 * A binary market's outcomes side by side as glass buttons: [Yes 62%] [No 38%].
 * With `onPress` each one is tappable (opens the trade drawer on that outcome).
 */
export const OutcomeChips = ({ outcomes, language, onPress }) => (
  <View style={styles.chipRow}>
    {outcomes.map((o, idx) => (
      <ToneButton
        key={`${o.label}-${idx}`}
        label={outcomeButtonText(o, language)}
        // No chance yet: the button names the outcome alone (the drawer prices it).
        value={typeof o.chancePercent === 'number' ? formatChance(o.chancePercent) : null}
        variant={outcomeVariant(o.label)}
        onPress={onPress ? () => onPress(idx) : undefined}
      />
    ))}
  </View>
)

/**
 * One option of a multi-option event: label, its chance, and its 24 h move when
 * known.
 */
export const OptionRow = ({ label, chancePercent, changePoints }) => {
  const change = formatChangePoints(changePoints)
  return (
    <View style={styles.outcomeRow}>
      <MyText selectable style={styles.outcomeLabel} numberOfLines={2}>
        {label}
      </MyText>
      <MyText selectable fontWeight={700} style={styles.outcomeChance}>
        {formatChance(chancePercent)}
      </MyText>
      {change !== null && (
        <MyText selectable variant='small' style={[styles.change, changePoints > 0 ? styles.up : styles.down]}>
          {change}
        </MyText>
      )}
    </View>
  )
}
