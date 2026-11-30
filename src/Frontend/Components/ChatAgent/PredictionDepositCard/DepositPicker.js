import React, { useMemo, useState } from 'react'
import { View, TouchableOpacity, Keyboard } from 'react-native'

import images from 'assets/Image'
import I18n, { resolveLocale } from 'assets/Lang'
import MyText from 'frontend/Components/UI/MyText'
import MyIcon from 'frontend/Components/UI/MyIcon'
import ListActionRow from 'frontend/Components/UI/ListActionRow'
import MyInputSearch from 'frontend/Components/UI/MyInputSearch'
import BtnBack from 'frontend/Components/UI/BtnBack'
import { getChainIconByChain } from 'common/chain'
import { convertAddressArrToString } from 'common/function'
import { isNativeToken } from 'common/tokens'
import { LIST_DEFAULT_CHAIN_ID } from 'common/constants/chain'

import { bridgeMinUsd, formatTokenUnits, formatUsd } from '../PredictionShared/format'
import { tt } from '../PredictionShared/ui'
import DrawerFrame from '../PredictionShared/DrawerFrame'
import useKeyboardScroll from '../PredictionShared/useKeyboardScroll'
import { openFullHeightDrawer } from '../PredictionShared/drawer'
import { PICKER } from '../PredictionShared/TokenNetworkRow'
import styles from './styles'
import { byUsdValue, chainsOf, depositUsdValue, everyTokenOnChain, optionKey, sourceForChain, tokensOnChain } from './depositOptions'
import useDepositTokenIcons from './tokenIcons'

export { PICKER }

/** An app string (the Swap pickers' own) in the conversation's language. */
const appT = (key, language) => I18n.t(key, { locale: resolveLocale(language) })

const fmtToken = formatTokenUnits

/** Swap's network order: the app's default chains first, the rest as listed. */
const chainRank = (chainId) => {
  const i = LIST_DEFAULT_CHAIN_ID.indexOf(Number(chainId))
  return i === -1 ? LIST_DEFAULT_CHAIN_ID.length : i
}

/** A chain's icon as Swap's Select a network shows it: the app's own (Redux) first, else the Keyring API's (`icon`). */
const ChainLogo = ({ chainId, icon }) => (
  <View style={styles.listIcon}>
    <MyIcon uri={getChainIconByChain(Number(chainId)) || icon} uriDefault={images.UIV2.icons.unknowChain} isBorderIcon />
  </View>
)

/** A token's contract, shortened as elsewhere in the app (0x1234…abcdef) — "Native" for the chain's coin. */
const shortTokenAddress = (address, chainId, language) => isNativeToken(address, chainId)
  ? appT('v2.tokenDetail.native', language)
  : convertAddressArrToString([String(address)])

/**
 * A token row as Swap's Select a token shows it: logo, symbol and value, then
 * the token's short address under the symbol with the detail on the right.
 */
const TokenRow = ({ symbol, icon, value, detail, address, onPress }) => (
  <TouchableOpacity activeOpacity={1} onPress={onPress} style={styles.tokenRow}>
    <View style={styles.tokenIcon}>
      <View style={styles.tokenIconBg}>
        <MyIcon timeOutLoading={3000} uri={icon || images.UIV2.icons.noTokenOutExchange} uriDefault={images.UIV2.icons.unknowToken} variant='large' />
      </View>
    </View>
    <View style={styles.tokenInfo}>
      <View style={styles.tokenLine}>
        <MyText variant='subTitle'>{symbol}</MyText>
        {!!value && <MyText fontWeight={700}>{value}</MyText>}
      </View>
      {(!!address || !!detail) && (
        <View style={styles.tokenLine}>
          <MyText className='text-medium'>{address}</MyText>
          {!!detail && <MyText className='text-medium'>{detail}</MyText>}
        </View>
      )}
    </View>
  </TouchableOpacity>
)

/** Swap's empty list: the no-data icon and "No data". */
const EmptyList = ({ language }) => (
  <View style={styles.emptyList}>
    <MyIcon uri={images.UIV2.icons.noData} style={styles.emptyIcon} variant='extraLarge' resizeMode='contain' />
    <MyText variant='small' className='text-low'>{appT('v2.selectToken.noData', language)}</MyText>
  </View>
)

/**
 * The deposit drawer's network / token picker — Swap's Select a network /
 * Select a token, in a drawer of its own stacked on the deposit drawer.
 *
 * - **Network**: every chain of `rows`, in the app's order. Picking one keeps
 *   the current token when that chain has it, else takes its first token.
 * - **Token**: only the tokens of the current source's chain.
 *
 * `rows` are the wallet's sendable options (`withBalance`: value + balance), or
 * the bridge's assets / withdraw destinations (`detailFor(row)` under the
 * symbol — nothing when it returns null — the bridge minimum by default);
 * `onSelect(row)` reports the new
 * source, `onBack()` closes the picker.
 */
const usdValueOf = (row) => {
  const usd = depositUsdValue(row.balance, row)
  return usd ? formatUsd(usd.toNumber()) : null
}

export default function DepositPicker ({ kind, rows = [], current, everyToken, withBalance, detailFor, owner, language, onSelect, onBack }) {
  // What is typed (`text`) vs the search applied (`search`): the list filters only on
  // Enter or the magnifier, not on every keystroke. Clearing the field shows everything again.
  const [text, setText] = useState('')
  const [search, setSearch] = useState('')
  const applySearch = () => {
    Keyboard.dismiss()
    setSearch(text)
  }
  const onChangeText = (value) => {
    setText(value)
    if (!String(value || '').trim()) setSearch('')
  }
  const { kbPad, scrollProps } = useKeyboardScroll()
  const isChain = kind === PICKER.CHAIN
  const tokens = useMemo(
    () => {
      if (isChain || !current) return []
      const onChain = everyToken ? everyTokenOnChain(rows, current.chainId) : tokensOnChain(rows, current.chainId)
      // The wallet's holdings: largest USD value first (the bridge's list: native, then A→Z).
      return withBalance ? byUsdValue(onChain) : onChain
    },
    [isChain, rows, current, everyToken, withBalance]
  )
  const iconFor = useDepositTokenIcons(tokens, owner)

  const query = search.trim().toLowerCase()
  const matches = (...values) => !query || values.some((v) => String(v ?? '').toLowerCase().includes(query))
  const chainRows = isChain
    ? chainsOf(rows)
      .filter((c) => matches(c.chainName, c.chainId))
      .sort((a, b) => chainRank(a.chainId) - chainRank(b.chainId))
      .map((c) => ({
        title: c.chainName,
        onPress: () => onSelect?.(sourceForChain(rows, c.chainId, current?.symbol)),
        leftElement: <ChainLogo chainId={c.chainId} icon={c.rows[0]?.chainIcon} />
      }))
    : []
  const tokenRows = tokens.filter((r) => matches(r.symbol, r.tokenAddress))
  const empty = isChain ? chainRows.length === 0 : tokenRows.length === 0

  return (
    <DrawerFrame
      icon={<BtnBack onPress={onBack} />}
      title={appT(isChain ? 'v2.selectChain.title' : 'Initial.selectAToken', language)}
      scrollProps={scrollProps}
      kbPad={kbPad}
    >
      <MyInputSearch
        value={text}
        onChangeText={onChangeText}
        returnKeyType='search'
        onSubmitEditing={applySearch}
        placeholder={appT(isChain ? 'v2.selectChain.searchPlaceholder' : 'ExchangeScreen.selectToken', language)}
        rightIcon={(
          <TouchableOpacity onPress={applySearch} activeOpacity={1} testID='picker-search'>
            <MyIcon uri={images.UIV2.icons.search} variant='small' />
          </TouchableOpacity>
        )}
      />
      {isChain && !empty && <ListActionRow data={chainRows} />}
      {!isChain && !empty && (
        <View style={styles.tokenList}>
          {withBalance && <MyText className='text-low'>{appT('v2.selectToken.tokensYouOwn', language)}</MyText>}
          {tokenRows.map((r) => (
            <TokenRow
              key={optionKey(r)}
              symbol={r.symbol}
              icon={iconFor(r.symbol, r.chainId, r.tokenAddress)}
              // The wallet's holding in USD, as Swap shows it: at the Token List's
              // price, every token alike (no price → no value).
              value={withBalance ? usdValueOf(r) : null}
              detail={withBalance
                ? `${fmtToken(r.balance)} ${r.symbol}`
                : detailFor ? detailFor(r) : tt('predictionDepositMinShort', language, { min: formatUsd(bridgeMinUsd(r.minUsd)) })}
              address={shortTokenAddress(r.tokenAddress, r.chainId, language)}
              onPress={() => onSelect?.(r)}
            />
          ))}
        </View>
      )}
      {empty && <EmptyList language={language} />}
    </DrawerFrame>
  )
}

/**
 * Open the picker as Swap does: a new drawer stacked on the deposit drawer
 * (`addDrawer`), so the deposit drawer stays mounted underneath with its state,
 * and closing the picker pops back to it. Returns false when it could not open.
 */
export function openDepositPicker ({ screenRef, onSelect, ...props }) {
  if (typeof screenRef?.openDrawer !== 'function') return false
  const close = () => screenRef?.closeDrawer?.()
  return openFullHeightDrawer(screenRef, {
    addDrawer: true,
    keyboardBehavior: 'extend',
    children: (
      <DepositPicker
        {...props}
        onBack={close}
        onSelect={(row) => {
          if (row) onSelect?.(row)
          close()
        }}
      />
    )
  })
}
