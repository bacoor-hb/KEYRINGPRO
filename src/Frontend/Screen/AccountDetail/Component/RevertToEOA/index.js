import React, { useState } from 'react'
import { ScrollView, View } from 'react-native'
import { useSelector } from 'react-redux'
import I18n from 'assets/Lang'
import images from 'assets/Image'
import TitleDrawer from 'frontend/Components/UI/TitleDrawer'
import MyViewPage from 'frontend/Components/UI/MyViewPage'
import MyButton from 'frontend/Components/UI/MyButton'
import MyText from 'frontend/Components/UI/MyText'
import MyIcon from 'frontend/Components/UI/MyIcon'
import ChainIcon from 'frontend/Components/UI/ChainIcon'
import ScrollViewBlurHeader from 'frontend/Components/UI/ScrollViewBlurHeader'
import { useAccount7702 } from 'frontend/Hooks/useListAccount7702'
import styles from './styles'
import MyRowItem from 'frontend/Components/UI/MyRowItem'

// "Revert to EOA" drawer: lists the chains where the active account is
// EIP-7702 delegated (live from account7702Redux) and lets the user execute
// the revert on them. The list stays put while the revert runs and the reverted
// chains drop out together when all of them have settled, so after a partial run
// only the chains still delegated remain here and Execute retries just those.
const RevertToEOA = ({ _this }) => {
  const { handleRevertToEOA } = _this
  const account = useSelector(state => state.activeAccount?.account)
  // Read-only here — the AccountDetail screen already triggers the check.
  const { chainIds } = useAccount7702(account?.address, { enabled: false })
  const [isExecuting, setIsExecuting] = useState(false)

  const onExecute = async () => {
    if (isExecuting) return
    setIsExecuting(true)
    try {
      const isAllReverted = await handleRevertToEOA?.(chainIds)
      // Nothing left to revert -> close (the option row also disappears).
      if (isAllReverted) _this.closeDrawer?.()
    } finally {
      setIsExecuting(false)
    }
  }

  return (
    <MyViewPage isUseDrawer style={styles.container}>
      <TitleDrawer
        absolute
        hasBlur
        title={I18n.t('v2.accountDetail.revertToEOA')}
        leftIcon={images.UIV2.icons.revert}
        rightElement={(
          <MyButton
            disableLiquidGlass
            size='small'
            isDisable={!chainIds.length}
            isLoading={isExecuting}
            label={I18n.t('v2.accountDetail.execute')}
            onPress={onExecute}
          />
        )}
      />

      <ScrollViewBlurHeader
        isUseDrawer
        contentContainerStyle={styles.content}
        style={styles.body}
      >
        <MyRowItem
          lefIcon={(
            <View style={styles.chainRowIcon}>
              <MyIcon uri={images.UIV2.icons.network} variant='medium' />
            </View>
          )}

        >
          <View style={styles.chainRowInner}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chainIconsRow}
            >
              {chainIds.map((chainId, index) => (
                <ChainIcon
                  key={chainId}
                  chainId={chainId}
                  style={index === 0 ? null : styles.chainOverlap}
                />
              ))}
            </ScrollView>
          </View>
        </MyRowItem>
        <View style={styles.description}>
          <MyText className='text-medium'>{I18n.t('v2.accountDetail.revertToEOADesc1')}</MyText>
          <MyText className='text-medium'>{I18n.t('v2.accountDetail.revertToEOADesc2')}</MyText>
          <MyText className='text-medium'>{I18n.t('v2.accountDetail.revertToEOADesc3')}</MyText>
        </View>
      </ScrollViewBlurHeader>
    </MyViewPage>
  )
}

export default RevertToEOA
