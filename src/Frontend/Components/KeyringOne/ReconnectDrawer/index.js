import React, { useState } from 'react'
import { View } from 'react-native'
import I18n from 'assets/Lang'
import images from 'assets/Image'
import { getSizeImgSquare } from 'common/styles'
import MyViewPage from 'frontend/Components/UI/MyViewPage'
import TitleDrawer from 'frontend/Components/UI/TitleDrawer'
import AvatarAccount from 'frontend/Components/UI/AvatarAccount'
import InfoAccountHeader from 'frontend/Components/UI/InfoAccountHeader'
import MyIcon from 'frontend/Components/UI/MyIcon'
import MyText from 'frontend/Components/UI/MyText'
import MyButton from 'frontend/Components/UI/MyButton'
import styles from './styles'

/**
 * "Connect KEYRING ONE trading" drawer for an account connected to KEYRING ONE but not
 * notified on this device: Reconnect signs the connect message again
 * (NFC card scan for a card account), Reject stops asking.
 * @param {object} account - accountListRedux entry
 * @param {Function} onReject
 * @param {Function} onReconnect - async; the buttons stay busy until it settles
 */
const KeyringOneReconnectDrawer = ({ account, onReject, onReconnect }) => {
  const [isReconnecting, setIsReconnecting] = useState(false)

  const handleReconnect = async () => {
    setIsReconnecting(true)
    try {
      await onReconnect()
    } finally {
      setIsReconnecting(false)
    }
  }

  return (
    <MyViewPage style={styles.container}>
      <TitleDrawer
        title={I18n.t('KeyringOne.connectTitle')}
        leftIcon={images.UIV2.icons.keyringOneLogo}
      />

      <View style={styles.body}>
        <View style={styles.accountRow}>
          <AvatarAccount
            noShowAccountType
            size={getSizeImgSquare('large')}
            account={account}
          />
          <View style={styles.accountInfo}>
            <InfoAccountHeader
              infoAccount={account}
              showContractBadge={false}
            />
          </View>
        </View>

        <View style={styles.warningRow}>
          <MyIcon
            uri={images.UIV2.icons.warning}
            variant='large'
          />
          <MyText
            className='text-medium'
            style={styles.warningText}
          >
            {I18n.t('KeyringOne.disconnectedWarning')}
          </MyText>
        </View>

        <View style={styles.buttons}>
          <MyButton
            size='small'
            variant='default'
            className='flex-1'
            label={I18n.t('Initial.reject')}
            onPress={onReject}
            isDisable={isReconnecting}
          />
          <MyButton
            size='small'
            variant='primary'
            className='flex-1'
            label={I18n.t('KeyringOne.reconnect')}
            onPress={handleReconnect}
            isLoading={isReconnecting}
            isDisable={isReconnecting}
          />
        </View>
      </View>
    </MyViewPage>
  )
}

export default KeyringOneReconnectDrawer
