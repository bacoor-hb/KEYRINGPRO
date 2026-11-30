import { isSamePrivateKey, resolveAccountType } from 'common/wallet'
import { lowerCase } from 'common/function'
import { ACCOUNT_TYPE } from 'common/constants/account'
import { chainType } from 'common/constants/chain'

// Accounts whose private key is compared after decrypting: hot EVM accounts.
// Keycard and view-only accounts hold no key on the device; legacy BTC / Solana
// entries are display-only.
const needsPrivateKey = (account) => (
  resolveAccountType(account) === ACCOUNT_TYPE.HOT &&
  account?.chain !== chainType.btc &&
  account?.chain !== chainType.solana
)

/**
 * Decrypt a backup that was just created and check it holds every account in
 * the same order, with the same key for each account that needs one.
 * @param {object} params
 * @param {string} params.content - backup file content
 * @param {string} params.password - backup password
 * @param {object[]} params.accounts - the accounts written into the backup
 * @param {Function} params.parse - `({ content, password }) => Promise<payload>`, e.g. `parseBackupV2`
 * @returns {Promise<boolean>}
 */
export const isBackupComplete = async ({ content, password, accounts, parse }) => {
  try {
    const payload = await parse({ content, password })
    const restored = Array.isArray(payload?.accounts) ? payload.accounts : []
    if (restored.length !== accounts.length) {
      return false
    }
    return accounts.every((account, index) => {
      const copy = restored[index]
      if (lowerCase(copy?.address) !== lowerCase(account.address)) {
        return false
      }
      return !needsPrivateKey(account) || isSamePrivateKey(copy.privateKey, account.privateKey)
    })
  } catch (error) {
    return false
  }
}
