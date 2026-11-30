// Recognise the "Connect KEYRING ONE trading" sign request.
//
// KEYRING ONE asks for a plain `personal_sign` over an EIP-4361 (SIWE) message. The
// connect sheet does not show the message text, so it is used only when the request
// really is that message from a KEYRING ONE origin — anything else keeps the normal
// signature screen that shows the raw message.

import { hexToString, isHex } from 'viem'
import { KEYRING_ONE_CONNECT_STATEMENT } from './constants/keyringOne'

const SIWE_HEADER_SUFFIX = ' wants you to sign in with your Ethereum account:'
const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/

// "Chain ID" → chainId, "Expiration Time" → expirationTime …
const toFieldKey = (label) => label
  .toLowerCase()
  .replace(/\s+(\w)/g, (_m, c) => c.toUpperCase())
  .replace(/\s/g, '')

/**
 * Parse an EIP-4361 message (lines separated by `\n`).
 * @param {string} text
 * @returns {object|null} { domain, address, statement, uri, version, chainId, nonce, issuedAt, expirationTime, … }
 */
export const parseSiweMessage = (text) => {
  if (typeof text !== 'string') return null
  const lines = text.split('\n')

  const header = lines[0] || ''
  if (!header.endsWith(SIWE_HEADER_SUFFIX)) return null
  const domain = header.slice(0, -SIWE_HEADER_SUFFIX.length)
  if (!domain || /\s/.test(domain)) return null

  const address = lines[1]
  if (!ADDRESS_RE.test(address || '')) return null
  if (lines[2] !== '') return null

  // Optional statement: "<statement>" followed by an empty line.
  let index = 3
  let statement = null
  if (lines[index] !== undefined && !/^[A-Za-z ]+: /.test(lines[index])) {
    statement = lines[index]
    if (lines[index + 1] !== '') return null
    index += 2
  }

  const fields = {}
  for (; index < lines.length; index++) {
    const line = lines[index]
    if (line === '') continue
    const separator = line.indexOf(': ')
    if (separator <= 0) return null
    fields[toFieldKey(line.slice(0, separator))] = line.slice(separator + 2)
  }

  if (!fields.uri || !fields.version || !fields.chainId || !fields.nonce || !fields.issuedAt) return null

  return { domain, address, statement, ...fields }
}

/**
 * The "Connect KEYRING ONE trading" message (EIP-4361), same fields as the web builds.
 * @param {object} params
 * @param {string} params.domain - web host
 * @param {string} params.address - checksum address
 * @param {string} params.nonce - from `GET /auth/sign`
 * @param {number} [params.chainId=1]
 * @param {Date} [params.issuedAt]
 * @param {number} [params.expiresInMs=300000]
 * @returns {string}
 */
export const buildKeyringOneConnectMessage = ({ domain, address, nonce, chainId = 1, issuedAt = new Date(), expiresInMs = 5 * 60 * 1000 }) => [
  `${domain}${SIWE_HEADER_SUFFIX}`,
  address,
  '',
  KEYRING_ONE_CONNECT_STATEMENT,
  '',
  `URI: https://${domain}`,
  'Version: 1',
  `Chain ID: ${chainId}`,
  `Nonce: ${nonce}`,
  `Issued At: ${issuedAt.toISOString()}`,
  `Expiration Time: ${new Date(issuedAt.getTime() + expiresInMs).toISOString()}`
].join('\n')

/**
 * Host (host[:port]) of a URL.
 * @param {string} url
 * @returns {?string} null when not a URL
 */
export const hostOf = (url) => {
  try {
    return new URL(url).host
  } catch (_e) {
    return null
  }
}

export const isLocalhost = (domain) => /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(domain)

/**
 * @param {string} domain - SIWE domain (host[:port])
 * @param {object} options
 * @param {string[]} [options.hosts] - web hosts of the current KEYRING ONE environment
 * @param {boolean} [options.allowLocalhost] - accept localhost:* (dev builds in developer mode)
 */
export const isKeyringOneDomain = (domain, { hosts = [], allowLocalhost = false } = {}) => {
  if (!domain) return false
  if (hosts.includes(domain)) return true
  return allowLocalhost && isLocalhost(domain)
}

const decodeMessage = (raw) => {
  try {
    return isHex(raw) ? hexToString(raw) : raw
  } catch (_e) {
    return null
  }
}

/**
 * Return the connect details when `request` is the KEYRING ONE connect request, else null.
 * @param {object} request - WalletConnect session_request as stored in callRequestRedux
 * @param {object} options
 * @param {string} [options.peerUrl] - session.peer.metadata.url (self-declared by the dApp)
 * @param {string[]} [options.hosts] - web hosts of the current KEYRING ONE environment
 * @param {boolean} [options.allowLocalhost] - accept localhost:* (dev builds in developer mode)
 * @param {number} [options.now] - ms timestamp (tests)
 * @returns {{ address: string, chainId: number, domain: string, message: string }|null}
 *   `message` is the decoded SIWE text, exactly as signed (sent to the backend as is)
 */
export const getKeyringOneConnectRequest = (request, { peerUrl, hosts = [], allowLocalhost = false, now = Date.now() } = {}) => {
  if (request?.params?.request?.method !== 'personal_sign') return null
  const [rawMessage, signer] = request.params.request.params || []

  const message = decodeMessage(rawMessage)
  const siwe = parseSiweMessage(message)
  if (!siwe) return null
  if (siwe.statement !== KEYRING_ONE_CONNECT_STATEMENT) return null
  if (!isKeyringOneDomain(siwe.domain, { hosts, allowLocalhost })) return null

  // The message must come from the site it names. Prefer the origin WalletConnect
  // verified; fall back to the dApp's self-declared URL. A localhost message (dev web)
  // runs under the dev metadata URL, so it is only checked against the allowlist.
  if (!(allowLocalhost && isLocalhost(siwe.domain))) {
    const verified = request.verifyContext?.verified
    const origin = verified?.validation === 'VALID' && verified?.origin ? verified.origin : peerUrl
    if (hostOf(origin) !== siwe.domain) return null
  }

  if (!signer || siwe.address.toLowerCase() !== String(signer).toLowerCase()) return null

  if (siwe.expirationTime) {
    const expiresAt = Date.parse(siwe.expirationTime)
    if (!Number.isFinite(expiresAt) || expiresAt <= now) return null
  }

  return { address: siwe.address, chainId: Number(siwe.chainId), domain: siwe.domain, message }
}
