import BaseContainer from 'frontend/Container/BaseContainer'
import React from 'react'
import Page from './page'
import InfoAccountHeader from 'frontend/Components/UI/InfoAccountHeader'
import MyButton from 'frontend/Components/UI/MyButton'
import NfcManager, { Ndef } from 'react-native-nfc-manager'
import I18n from 'assets/Lang'
import ExportToNFC from './Components/ExportToNFC'
import { cloneData, lowerCase, makeRandomHash, sleep } from 'common/function'
import ReduxService from 'common/redux'
import { REDUX_KEY } from 'common/constants/redux'
import { getPrivateKeyByAddress, isPrivateKeyOfAddress, removePrivateKeyByAddress } from 'common/wallet'
import { cardHoldsPayload, isCardPayloadForKey } from './verifyCardExport'
import { NavigationActions } from 'src/navigation/NavigationService'
import { NAME_SCREEN } from 'common/constants/navigation'
import { Share, View } from 'react-native'
import * as RNFS from '@dr.pogodin/react-native-fs'
import { pickDirectory } from '@react-native-documents/picker'
import { AndroidScoped, FileSystem } from 'react-native-file-access'
import EnterPass from './Components/EnterPass'
import HowDoUse from './Components/HowDoUse'
import { ACCOUNT_TYPE } from 'common/constants/account'
import { pixelByHeight, pixelByWidth } from 'common/styles'

let isExportSuccess = false
// `{ address, cardPassword }` of the card that was written and read back with
// exactly the data written. The password-file step uses this card password, and
// the key is removed from the device only after that step.
let verifiedExport = null
// True while an export is being prepared (key read, card data built and
// checked), so a second tap on Next can't start another one.
let isPreparingExport = false
class ExportToNFCTagScreen extends BaseContainer {
  constructor (props) {
    super(props)
    this.page = Page
    isExportSuccess = false
    verifiedExport = null
    isPreparingExport = false
  }

  saveFileAnroid = async (fileName, fileContent) => {
    return new Promise(async (resolve, reject) => {
      try {
        const { uri } = await pickDirectory({
          requestLongTermAccess: false
        })

        const contentPath = AndroidScoped.appendPath(uri, fileName + '.txt')

        FileSystem.writeFile(contentPath, fileContent, 'utf8')
          .then(() => {
            resolve(true)
          }).catch(() => {
            reject(new Error('noPermission'))
          })
      } catch (err) {
        resolve(false)
      }
    })
  }

  saveFileIOS = async (fileName, fileContent) => {
    return new Promise((resolve) => {
      try {
        const filePath = `${RNFS.TemporaryDirectoryPath}/${fileName}.txt`

        // write the file
        RNFS.writeFile(filePath, fileContent, 'utf8')
          .then(async (success) => {
            try {
              const result = await Share.share({
                url: filePath,
                title: fileName
              })
              if (result && result.action === Share.sharedAction) {
                resolve(true)
              }
              resolve(false)
            } catch (error) {
              // console.log({ error1: error })
              resolve(false)
            }
          })
          .catch((_err) => {
            // console.log({ error2: _err })
            resolve(false)
          })
      } catch (err) {
        // console.log({ error3: err })
        resolve(false)
      }
    })
  }

  handleExportToNFC = async () => {
    if (isPreparingExport) return
    isPreparingExport = true
    try {
      await this.prepareAndWriteExport()
    } finally {
      isPreparingExport = false
    }
  }

  prepareAndWriteExport = async () => {
    const activeAccount = ReduxService.getReduxDataByKey(REDUX_KEY.activeAccount)
    const { account } = activeAccount
    const address = account.address
    const privateKey = getPrivateKeyByAddress(address)
    verifiedExport = null

    // Nothing is written unless the card data holds this account's key and
    // decrypts back to it (an empty key means the vault is locked or the key
    // can't be read). The card password belongs to this attempt only.
    let nfcData = ''
    let cardPassword = ''
    if (isPrivateKeyOfAddress(privateKey, address)) {
      cardPassword = makeRandomHash()
      const payload = {
        data: privateKey,
        address
      }
      nfcData = await this.nfcProxy.createExportDataNfc(payload, cardPassword)
    }
    const isPayloadValid = await isCardPayloadForKey({
      payload: nfcData,
      address,
      privateKey,
      cardPassword,
      decrypt: this.nfcProxy.decryptDataNfc
    })
    if (!isPayloadValid) {
      await this.closeDrawer()
      this.showAlert(I18n.t('GlobalError.somethingWrongErr'), '', { type: true })
      return
    }

    await this.closeDrawer()
    await sleep(600)

    const callback = async () => {
      try {
        const bytes = Ndef.encodeMessage([Ndef.textRecord(nfcData)])
        await NfcManager.ndefHandler.writeNdefMessage(bytes)
        // Read the card back while it is still connected. The flow goes on (and
        // later removes the key from the device) only if it holds exactly the
        // data written.
        const writtenMessage = await NfcManager.ndefHandler.getNdefMessage()
        if (!cardHoldsPayload(writtenMessage, nfcData)) {
          this.nfcProxy.handleReadingError(I18n.t('v2.keyCard.somethingError'))
          return
        }
        verifiedExport = { address, cardPassword }
        this.openDrawer({
          children: (
            <EnterPass _this={this} />
          ),
          onClose: () => {
            if (!isExportSuccess) {
              this.nfcProxy.handleReadingError(I18n.t('GlobalError.somethingWrongErr'))
            }
          }
        })
      } catch (error) {
        this.nfcProxy.handleReadingError(I18n.t('GlobalError.somethingWrongErr'))
      }
    }
    NfcManager.cancelTechnologyRequest().finally(() => {
      this.nfcProxy.handleReadNfcCard(callback, {
        allowEmptyCard: true,
        allowHasDataCard: true,
        allowReadOnlyCard: false
      })
    })
  }

  handleSaveFilBackupPasscode = async (password) => {
    const activeAccount = ReduxService.getReduxDataByKey(REDUX_KEY.activeAccount)
    const { account, indexAccount } = activeAccount
    const address = account.address
    // Only the card verified for this account, with its own card password.
    const exportedCard = verifiedExport
    if (!exportedCard || lowerCase(exportedCard.address) !== lowerCase(address)) {
      this.nfcProxy.handleReadingError(I18n.t('v2.keyCard.somethingError'))
      return
    }
    try {
      let isSaveFile = false
      const accountListRedux = ReduxService.getReduxDataByKey(REDUX_KEY.accountListRedux)

      const activeAccountTemp = cloneData(activeAccount)
      const accountListReduxTemp = cloneData(accountListRedux)

      const fileName = (address.substring(0, 6)) + '-NFC-KeyCard-File-' + Date.now()
      const payload = {
        data: exportedCard.cardPassword,
        address
      }

      const fileContent = await this.nfcProxy.createExportDataNfc(payload, password)

      if (ISIOS) {
        isSaveFile = await this.saveFileIOS(fileName, fileContent)
      } else {
        isSaveFile = await this.saveFileAnroid(fileName, fileContent)
      }
      if (isSaveFile) {
        isExportSuccess = true
        activeAccountTemp.account.isFromKeyCard = true
        activeAccountTemp.account.accountType = ACCOUNT_TYPE.COLD
        activeAccountTemp.account.passwordFile = exportedCard.cardPassword
        activeAccountTemp.account.passwordFileEncode = fileContent
        accountListReduxTemp[indexAccount] = activeAccountTemp.account
        ReduxService.setActiveAccount(activeAccountTemp.account)
        ReduxService.setAccountList(accountListReduxTemp)
        // Delete the on-device key the moment the account becomes COLD, in the same
        // step that marks it so — not in the alert's callback, which does not run
        // when another alert is already showing (alertWithType ignores the new one,
        // callback and all) or when the app is killed while the alert is up.
        removePrivateKeyByAddress(address)

        await this.closeDrawer()
        await sleep(400)

        this.showAlert(
          I18n.t('v2.exportNfc.privateKeyDeleted'),
          '',
          {
            callback: () => {
              NavigationActions.reset(NAME_SCREEN.home)
            },
            closable: true,
            autoClose: false
          })
      } else {
        this.nfcProxy.handleReadingError(I18n.t('GlobalError.somethingWrongErr'))
      }
    } catch (error) {
      if (error?.message === 'noPermission') {
        this.nfcProxy.handleReadingError(I18n.t('v2.exportNfc.permissionDenied'))
      } else {
        this.nfcProxy.handleReadingError(I18n.t('GlobalError.somethingWrongErr'))
      }
    }
  }

  handleShowExport = async () => {
    const callbackOnReadingDone = async (tagEvent, isClearAndWrite = false) => {
      try {
        if (tagEvent?.ndefMessage?.length > 0 && !isClearAndWrite) {
          callbackNFCHasData(tagEvent)
          return
        }

        // Case card has data => is valid card => show confirm popup
        if (tagEvent && tagEvent.ndefMessage && tagEvent.ndefMessage[0] && tagEvent.ndefMessage[0].tnf === 1) {
          setTimeout(() => {
            this.openDrawer({
              children: (
                <ExportToNFC _this={this} />
              )
            })
          }, 500)
        } else {
          setTimeout(() => {
            this.openDrawer({
              children: (
                <ExportToNFC _this={this} />
              )
            })
          }, 500)
        }
      } catch (ex) {
        this.nfcProxy.handleReadingError(I18n.t('GlobalError.somethingWrongErr'))
      }
    }

    const callbackNFCHasData = (tagEvent) => {
      this.showAlert(
        I18n.t('v2.exportNfc.nfcNotEmpty'),
        '',
        {
          overClickClose: false,
          autoClose: false,
          type: 'error',
          noAnimation: true,
          moreView: (
            <View style={{ gap: pixelByWidth(18), marginTop: pixelByHeight(6) }} className='flex relative flex-row justify-between items-center'>
              <View style={{ flex: 1 }}>
                <MyButton className='w-full' onPress={this.closeAlert} label={I18n.t('Initial.close')} />
              </View>
              <View style={{ flex: 1 }}>
                <MyButton
                  onPress={() => {
                    this.closeAlert()
                    setTimeout(() => {
                      // NfcManager.cancelTechnologyRequest().finally(() => {
                      //   this.nfcProxy.handleReadNfcCard(e => callbackOnReadingDone(e, true), { allowReadOnlyCard: false })
                      // })
                      callbackOnReadingDone(tagEvent, true)
                    }, 500)
                  }}
                  variant='dangerous'
                  className='w-full'
                  label={I18n.t('NFC.continue')} />
              </View>
            </View>
          )
        }
      )
    }
    NfcManager.cancelTechnologyRequest().finally(() => {
      this.nfcProxy.handleReadNfcCard(callbackOnReadingDone, { allowReadOnlyCard: false })
    })
  }

  handleHowDoUse = () => {
    this.openDrawer({
      children: (
        <HowDoUse _this={this} />
      )
    })
  }

  render () {
    const Template = this.view
    return (
      <Template
        headerBlur
        noFooter
        func={this}
        props={this.props}
        state={this.state}
        leftAction={this.onCancel}
        middleView={<InfoAccountHeader showAlert={this.showAlert} />}
        rightView={(
          <MyButton
            isUseHeader
            onPress={this.handleShowExport}
            size='small'
            label={I18n.t('v2.exportNfc.export')}
          />
        )}
      />
    )
  }
}

export default ExportToNFCTagScreen
