import React from 'react'
import { View, StyleSheet } from 'react-native'

import images from 'assets/Image'
import MyText from 'frontend/Components/UI/MyText'
import MyIcon from 'frontend/Components/UI/MyIcon'
import MyRowItem from 'frontend/Components/UI/MyRowItem'
import TokenIconWithChain from 'frontend/Components/UI/TokenIconWithChain'
import OptionButton from './OptionButton'
import { getChainIconByChain } from 'common/chain'
import { pixelByHeight, pixelByWidth } from 'common/styles'

/** Which picker a row's button opens. */
export const PICKER = { CHAIN: 'chain', TOKEN: 'token' }

const styles = StyleSheet.create({
  content: {
    paddingVertical: pixelByHeight(8),
    marginVertical: pixelByHeight(8)
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  buttons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: pixelByWidth(14)
  }
})

const IconOption = ({ icon, onPress, disabled, testID }) => (
  <OptionButton disabled={disabled} onPress={onPress} testID={testID}>
    <MyIcon uri={icon} variant='small' />
  </OptionButton>
)

/**
 * A token on a network, the way the app shows one (Swap & Send): the token's
 * logo with its chain badge (the badge names the network — no chain name in
 * text), the symbol, an optional detail line underneath, and the
 * network / token buttons — `onOpen(PICKER.CHAIN | PICKER.TOKEN)` opens their
 * pickers. The badge is the app's chain icon (Redux), else `chainIcon` (the Keyring API's). Used by the prediction deposit and withdraw drawers.
 */
const TokenNetworkRow = ({ symbol, chainId, chainIcon, icon, detail, onOpen, disabled }) => (
  <MyRowItem
    containerContentStyle={styles.content}
    lefIcon={<TokenIconWithChain tokenIconUri={icon} chainId={chainId} chainIconUrl={getChainIconByChain(chainId) || chainIcon} />}
    bottomContent={detail ? <MyText selectable className='text-medium'>{detail}</MyText> : undefined}
  >
    <View style={styles.head}>
      <MyText selectable variant='subTitle' fontWeight={700}>{symbol}</MyText>
      <View style={styles.buttons}>
        <IconOption icon={images.UIV2.icons.network} disabled={disabled} onPress={() => onOpen?.(PICKER.CHAIN)} testID='pick-chain' />
        <IconOption icon={images.UIV2.icons.home.token} disabled={disabled} onPress={() => onOpen?.(PICKER.TOKEN)} testID='pick-token' />
      </View>
    </View>
  </MyRowItem>
)

export default TokenNetworkRow
