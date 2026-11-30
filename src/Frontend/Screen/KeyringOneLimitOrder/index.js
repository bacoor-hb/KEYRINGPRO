import React from 'react'
import { connect } from 'react-redux'
import BaseContainer from 'frontend/Container/BaseContainer'
import InfoAccountHeader from 'frontend/Components/UI/InfoAccountHeader'
import KeyringOneReconnectDrawer from 'frontend/Components/KeyringOne/ReconnectDrawer'
import I18n from 'assets/Lang'
import { ANIMATION_DRAWER } from 'common/constants/drawer'
import { getKeyringOneEnv } from 'common/keyringOneEnv'
import { reconnectKeyringOneDevice } from 'common/keyringOneDevice'
import { saveKeyringOneReconnectRejected } from 'common/keyringOneCache'
import { getPrivateKeyByAddress, isAccountFromKeyCard } from 'common/wallet'
import { NAME_SCREEN } from 'common/constants/navigation'
import { NavigationActions } from 'src/navigation/NavigationService'
import Page from './page'
import ChainFilter from './Component/ChainFilter'

// KEYRING ONE limit orders of the active account (opened from its Home "Limit order" row).
// An NFC card account connected to KEYRING ONE but not notified on this device (e.g. imported
// on a new phone) is offered "Reconnect" (KeyringOneReconnectDrawer); other accounts register
// silently (see page.js).
class KeyringOneLimitOrderScreen extends BaseContainer {
  constructor (props) {
    super(props)
    this.page = Page
    this.state = { chainId: null }
  }

  handleSelectChainId = (chainId) => {
    this.setState({ chainId })
  }

  openReconnectDrawer = (account) => {
    // Content-fit drawer: no fixed height (null), unlike BaseContainer.openDrawer.
    this.drawer.current?.openDrawer({
      backdrop: true,
      enablePanDownToClose: true,
      closeOnBackdropPress: false,
      animation: ANIMATION_DRAWER.SLIDE_FROM_BOTTOM,
      children: (
        <KeyringOneReconnectDrawer
          account={account}
          onReject={() => this.handleRejectReconnect(account)}
          onReconnect={() => this.handleReconnect(account)}
        />
      )
    }, null)
  }

  /** Account unlinked on the KEYRING ONE web: toast here, then back to Home when it closes. */
  handleUnlinked = () => {
    this.showAlert(I18n.t('KeyringOne.unlinkedMessage'), '', {
      type: 'toast',
      callback: () => {
        if (NavigationActions.getCurrentScreen() === NAME_SCREEN.keyringOneLimitOrder) {
          NavigationActions.goBack()
        }
      }
    })
  }

  // Not asked again for this account until it is deleted (then imported) or the app is reset.
  handleRejectReconnect = (account) => {
    saveKeyringOneReconnectRejected(getKeyringOneEnv().name, account.address)
    this.closeDrawer()
  }

  handleReconnect = async (account) => {
    let privateKey = ''
    let cancelled = false
    if (isAccountFromKeyCard(account)) {
      // Scan for the root address with the entry's own card password (as Revert to EOA).
      privateKey = await this.nfcProxy.getPrivateKeyFromNFC(account?.rootAddress || account.address, account?.passwordFile || null, {
        callbackReject: () => { cancelled = true }
      })
    } else {
      privateKey = getPrivateKeyByAddress(account.address)
    }
    // Scan cancelled / wrong card (the NFC flow already explained it): the drawer stays open.
    if (cancelled || !privateKey) return

    const registered = await reconnectKeyringOneDevice(account.address, privateKey)
    privateKey = ''
    await this.closeDrawer()
    if (registered) {
      this.showAlert(I18n.t('KeyringOne.reconnectedMessage'), I18n.t('KeyringOne.success'))
    } else {
      this.showAlert(I18n.t('KeyringOne.connectFailed'), '', { type: true })
    }
  }

  render () {
    const Template = this.view
    const address = this.props.activeAccount?.account?.address

    return (
      <Template
        _this={this}
        noFooter
        func={this}
        props={this.props}
        state={this.state}
        leftAction={this.onCancel}
        middleView={<InfoAccountHeader showAlert={this.showAlert} />}
        rightView={(
          <ChainFilter
            address={address}
            selectedChainId={this.state.chainId}
            onSelectChain={this.handleSelectChainId}
          />
        )}
        headerBlur
      />
    )
  }
}

const mapStateToProps = (state) => ({
  activeAccount: state.activeAccount
})

export default connect(mapStateToProps)(KeyringOneLimitOrderScreen)
