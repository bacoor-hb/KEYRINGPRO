import React from 'react'
import I18n from 'assets/Lang'
import { getChainNameByChain } from 'common/chain'
import { ACCOUNT_TYPE } from 'common/constants/account'
import { getPrivateKeyByAddress, isAccountFromKeyCard } from 'common/wallet'
import MyText from 'frontend/Components/UI/MyText'
import { getChainsToRevert7702, revertAccount7702 } from 'src/Services/Account7702'

// Show the Revert to EOA result on `container` (a BaseContainer):
// all reverted / all failed / partial "Success (x/y)" + red list of chains left.
export const showRevertToEOAResult = (container, { total, success, insufficientFee, failed }) => {
  const chainNames = (list) => list.map((chainId) => getChainNameByChain(chainId) || `#${chainId}`).join(', ')

  if (success.length === total) {
    container.showAlert(I18n.t('v2.accountDetail.revertSuccess'), I18n.t('v2.accountDetail.revertSuccessTitle'))
    return
  }

  if (!success.length) {
    const message = insufficientFee.length === total
      ? I18n.t('v2.accountDetail.revertNotEnoughFeeAll')
      : I18n.t('v2.accountDetail.revertFailedAll')
    container.showAlert(message, I18n.t('v2.accountDetail.revertFailTitle'), { type: true, closable: true, overClickClose: false, autoClose: false })
    return
  }

  const errors = []
  if (insufficientFee.length) errors.push(I18n.t('v2.accountDetail.revertNotEnoughFee', { chains: chainNames(insufficientFee) }))
  if (failed.length) errors.push(I18n.t('v2.accountDetail.revertFailed', { chains: chainNames(failed) }))

  container.showAlert('', I18n.t('v2.accountDetail.revertSuccessPartial', { success: success.length, total }), {
    moreView: (
      <MyText
        variant='default'
        className='text-red text-center'
      >{errors.join('\n')}</MyText>
    ),
    closable: true,
    overClickClose: false,
    autoClose: false
  })
}

// Revert `account` to a plain EOA on `chainIds` from any screen (`container` =
// its BaseContainer, used for the NFC scan and the result alert):
// fresh on-chain re-check (only chains still delegated are kept) -> private
// key (hot: secure storage, keycard: NFC scan; no password re-auth) ->
// revertAccount7702 (all chains in parallel) -> result alert.
// Resolves true when every chain was reverted (or none was left to revert);
// false on cancel / partial / fail.
export const revertToEOAWithAuth = async (container, account, chainIds = []) => {
  if (!account?.address || !chainIds.length || account?.accountType === ACCOUNT_TYPE.VIEW_ONLY) return false

  // The cached state may be stale (checked only once per app launch) — re-check
  // now and only send revoke txs for chains that are really still delegated.
  const chainsToRevert = await getChainsToRevert7702(account.address, chainIds)

  if (!chainsToRevert.length) {
    // Already a plain EOA everywhere: nothing to sign, no key needed.
    container.showAlert(I18n.t('v2.accountDetail.revertSuccess'), I18n.t('v2.accountDetail.revertSuccessTitle'))
    return true
  }

  let privateKey = ''
  let isErrorGetPrivateKey = false
  if (isAccountFromKeyCard(account)) {
    // Scan for the ROOT address with the entry's own passwordFile (same as delete).
    privateKey = await container.nfcProxy.getPrivateKeyFromNFC(account?.rootAddress || account.address, account?.passwordFile || null, {
      callbackReject: () => {
        isErrorGetPrivateKey = true
      }
    })
  } else {
    privateKey = getPrivateKeyByAddress(account.address)
  }
  if (isErrorGetPrivateKey || !privateKey) return false

  const result = await revertAccount7702(account.address, privateKey, chainsToRevert)

  privateKey = ''
  showRevertToEOAResult(container, result)
  return result.success.length === result.total
}
