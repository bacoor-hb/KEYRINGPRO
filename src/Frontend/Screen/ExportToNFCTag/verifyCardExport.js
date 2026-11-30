import { convertNFCPayloadTextToReadableText, getAddressFromNFCData, getPrivateKeyHashFromNFCData, lowerCase } from 'common/function'
import { isSamePrivateKey } from 'common/wallet'

/**
 * Check the card payload before it is written: it must carry `address` and
 * decrypt with `cardPassword` back to `privateKey`, the way a later card read
 * does (`NfcProxyV2.getPrivateKeyFromNFC`).
 * @param {object} params
 * @param {string} params.payload - text that will be written to the card
 * @param {string} params.address - account address
 * @param {string} params.privateKey - account private key
 * @param {string} params.cardPassword - password the payload is encrypted with
 * @param {Function} params.decrypt - `(content, password) => Promise<string>`, e.g. `NfcProxyV2.decryptDataNfc`
 * @returns {Promise<boolean>}
 */
export const isCardPayloadForKey = async ({ payload, address, privateKey, cardPassword, decrypt }) => {
  try {
    if (!payload || !privateKey || lowerCase(getAddressFromNFCData(payload)) !== lowerCase(address)) {
      return false
    }
    const decrypted = await decrypt(getPrivateKeyHashFromNFCData(payload), cardPassword)
    return isSamePrivateKey(decrypted, privateKey)
  } catch (error) {
    return false
  }
}

/**
 * Whether an NDEF message read back from the card holds exactly `payload` in
 * its first record.
 * @param {{ ndefMessage?: object[] }} message - result of `ndefHandler.getNdefMessage()`
 * @param {string} payload - text that was written
 * @returns {boolean}
 */
export const cardHoldsPayload = (message, payload) => {
  try {
    const record = message?.ndefMessage?.[0]
    return !!record && !!payload && convertNFCPayloadTextToReadableText(record) === payload
  } catch (error) {
    return false
  }
}
