import React, { useState } from 'react'
import { View } from 'react-native'
import I18n from 'assets/Lang'
import images from 'assets/Image'
import TitleDrawer from 'frontend/Components/UI/TitleDrawer'
import MyViewPage from 'frontend/Components/UI/MyViewPage'
import MyButton from 'frontend/Components/UI/MyButton'
import MyText from 'frontend/Components/UI/MyText'
import MyIcon from 'frontend/Components/UI/MyIcon'
import MyRowItem from 'frontend/Components/UI/MyRowItem'
import ChainIcon from 'frontend/Components/UI/ChainIcon'
import ScrollViewBlurHeader from 'frontend/Components/UI/ScrollViewBlurHeader'
import { useAccount7702 } from 'frontend/Hooks/useListAccount7702'
import { acknowledgeAccount7702 } from 'src/Services/Account7702'
import { revertToEOAWithAuth } from './revertToEOA'
import styles from './styles'
import { ScrollView } from 'react-native-gesture-handler'

// "Caution" drawer for an EIP-7702 delegated account whose delegation the user
// hasn't acknowledged yet. Opened instead of any feature of that account.
// - "I understood"         -> persist the acknowledgement (acknowledgeAccount7702)
//                             and close. The tapped feature does NOT run.
// - "Revert to EOA account" -> revert every delegated chain at once; closes when
//                             all are reverted, otherwise stays open with the
//                             chains still delegated.
// `container` = the BaseContainer that opened the drawer (alerts / NFC / close).
const Account7702Caution = ({ container, account }) => {
  // Read-only: the screen that opened this already ran the check.
  const { chainIds } = useAccount7702(account?.address, { enabled: false })
  const [isReverting, setIsReverting] = useState(false)

  const onPressUnderstood = async () => {
    if (isReverting) return
    acknowledgeAccount7702(account?.address)
    await container.closeDrawer?.()
  }

  const onPressRevert = async () => {
    if (isReverting) return
    setIsReverting(true)
    try {
      const isAllReverted = await revertToEOAWithAuth(container, account, chainIds)
      if (isAllReverted) container.closeDrawer?.()
    } finally {
      setIsReverting(false)
    }
  }

  return (
    <MyViewPage isUseDrawer style={styles.container}>
      <TitleDrawer
        absolute
        hasBlur
        title={I18n.t('v2.account7702Caution.title')}
        leftIcon={images.UIV2.icons.warning}
      />

      <ScrollViewBlurHeader
        isUseDrawer
        contentContainerStyle={styles.content}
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
          <MyText className='text-medium'>{I18n.t('v2.account7702Caution.desc1')}</MyText>
          <MyText className='text-medium'>{I18n.t('v2.account7702Caution.desc2')}</MyText>
          <MyText className='text-medium'>{I18n.t('v2.account7702Caution.desc3')}</MyText>
          <MyText className='text-medium'>{I18n.t('v2.account7702Caution.desc4')}</MyText>
        </View>

        <View style={styles.buttons}>
          <MyButton
            className='w-full'
            isDisable={isReverting}
            label={I18n.t('v2.account7702Caution.understood')}
            onPress={onPressUnderstood}
          />
          <MyButton
            className='w-full'
            isDisable={!chainIds.length}
            isLoading={isReverting}
            label={I18n.t('v2.account7702Caution.revertToEOA')}
            onPress={onPressRevert}
          />
        </View>
      </ScrollViewBlurHeader>
    </MyViewPage>
  )
}

export default Account7702Caution
