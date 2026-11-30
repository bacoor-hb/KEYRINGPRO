import React from 'react'
import { View } from 'react-native'
import I18n from 'assets/Lang'
import images from 'assets/Image'
import { KEYRING_ONE_ORDER_STATUS } from 'common/constants/keyringOne'
import useKeyringOneOrder from 'frontend/Hooks/useKeyringOneOrder'
import MyText from 'frontend/Components/UI/MyText'
import MyViewPage from 'frontend/Components/UI/MyViewPage'
import TitleDrawer from 'frontend/Components/UI/TitleDrawer'
import MyDotsLoading from 'frontend/Components/UI/MyDotsLoading'
import KeyringOneOrderCard from 'frontend/Components/KeyringOne/OrderCard'
import styles from './styles'

/**
 * Drawer opened by tapping a KEYRING ONE trading push: the executed limit order.
 * @param {string} orderId
 * @param {string} [address] - order owner
 * @param {object} [hint] - extra push fields (status, chainId)
 */
const KeyringOneOrderDetailDrawer = ({ orderId, address, hint }) => {
  const { data: order, isLoading, isError } = useKeyringOneOrder({ orderId, address, hint })
  // Filled but not withdrawn yet: remind the user to withdraw on the web.
  const showWithdrawNote = order?.status === KEYRING_ONE_ORDER_STATUS.FILLED && !order.withdrawn

  const renderOrder = () => {
    if (isLoading) {
      return (
        <View style={styles.placeholder}>
          <MyDotsLoading />
        </View>
      )
    }

    if (isError || !order) {
      return (
        <View style={styles.placeholder}>
          <MyText className='text-medium'>{I18n.t('KeyringOne.orderNotFound')}</MyText>
        </View>
      )
    }

    return <KeyringOneOrderCard order={order} />
  }

  return (
    <MyViewPage style={styles.container}>
      <TitleDrawer
        title={I18n.t('KeyringOne.name')}
        leftIcon={images.UIV2.icons.keyringOneLogo}
      />

      <View style={styles.body}>
        <MyText
          variant='subTitle'
          fontWeight={700}
          className='text-medium'
        >
          {I18n.t('KeyringOne.executionOfLimitOrder')}
        </MyText>

        {renderOrder()}

        {showWithdrawNote && (
          <MyText
            variant='small'
            style={styles.footer}
          >
            {I18n.t('KeyringOne.signInToWithdraw')}
          </MyText>
        )}
      </View>
    </MyViewPage>
  )
}

export default KeyringOneOrderDetailDrawer
