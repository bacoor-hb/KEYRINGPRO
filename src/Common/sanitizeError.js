// Error-text helpers, dependency-free so any module (and Jest) can import them
// without pulling in common/function.

// scheme://[userinfo@]host[/path][?query][#hash]. Only scheme and host are kept.
const URL_PATTERN = /\b([a-z][a-z0-9+.-]*:\/\/)([^\s/?#@"'`<>()]*@)?([^\s/?#"'`<>()]+)([/?#][^\s"'`<>()]*)?/gi

const shortenUrl = (match, scheme, userinfo, host, rest) => {
  const auth = userinfo ? '[REDACTED]@' : ''
  const tail = rest && rest !== '/' ? '/[REDACTED]' : (rest || '')
  return `${scheme}${auth}${host}${tail}`
}

/**
 * Scrub free text before it is shown, returned to a dApp or logged:
 * URLs are reduced to scheme + host, and key-shaped blobs are replaced.
 *
 * @param {string} text
 * @returns {string}
 */
export const removeSensitiveKeysFromString = (text) => {
  return (text || '')
    // URLs: keep scheme + host only
    .replace(URL_PATTERN, shortenUrl)
    // EVM private key: 0x + 64 hex chars OR standalone 64 hex chars
    .replace(/(?:0x)?[A-Fa-f0-9]{64,}/g, '[REDACTED]')
    // Solana secret key: base58, 87-88 chars
    .replace(/[1-9A-HJ-NP-Za-km-z]{87,}/g, '[REDACTED]')
    // Bitcoin WIF key: starts with L, K, or 5, 51-52 base58 chars
    .replace(/[LK5][1-9A-HJ-NP-Za-km-z]{50,}/g, '[REDACTED]')
}

/**
 * Short, user-facing text for an error coming out of the web3 stack.
 *
 * The raw `error.message` is not used for viem / ethers errors: both libraries
 * append request metadata to it (viem `metaMessages`, ethers v5 params).
 *
 * Picks, in order:
 * - `details`: viem, the node's own reason (e.g. "nonce too low")
 * - `shortMessage`: viem's one-line summary
 * - `reason`: ethers v5, the message without the appended params
 * - `message`: a plain Error, usually our own copy
 * - `error`: a string error field on API responses
 *
 * The result always goes through removeSensitiveKeysFromString.
 *
 * @param {any} error     a viem / ethers error, a plain Error, or a string
 * @param {string} fallback shown when nothing usable could be extracted
 * @returns {string}
 */
export const formatWeb3Error = (error, fallback = '') => {
  // String-only picks: removeSensitiveKeysFromString calls .replace and would
  // throw on a truthy non-string, and this runs inside catch blocks.
  const pick = (value) => (typeof value === 'string' ? value : '')

  if (typeof error === 'string') return removeSensitiveKeysFromString(error) || fallback

  const text = pick(error?.details) ||
    pick(error?.shortMessage) ||
    pick(error?.reason) ||
    pick(error?.message) ||
    pick(error?.error)

  return removeSensitiveKeysFromString(text) || fallback
}
