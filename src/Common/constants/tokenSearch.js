// Token search aliases — used by useGetTokenSearchByChain
// (src/Frontend/Hooks/useGetTokenSearchByChain.js).
//
// Some tokens are written in more than one way, e.g. Tether's USDT0 is listed
// as "USD₮0" (with the ₮ sign) on some chains and "USDT0" on others. The token
// list API only matches the exact text, so a user typing one spelling would
// never see the other one.
//
// Each entry below is ONE group of spellings for the same token. When the
// search text matches any spelling in a group (trimmed, case-insensitive,
// whole text only), the hook calls the search API for EVERY spelling in that
// group at the same time and merges the results. The spelling the user typed
// comes first in the list, then the other spellings in the order written here.
//
// To support another token, add a new group, e.g. ['USD₮', 'USDT'].
export const TOKEN_SEARCH_ALIAS_GROUPS = [
  ['USD₮0', 'USDT0'],
  ['USD₮', 'USDT'],
  ['aUSD₮', 'aUSDT'],
  ['tBTC', 'τBTC'],
  ['tDOGE', 'τDOGE']
]

const normalizeSearchKey = (text) => String(text || '').trim().toLowerCase()

/**
 * Returns the list of search keys for a search text.
 * - Text matches one or more alias groups → the typed text first, then the
 *   other aliases of EVERY matching group (in group order).
 * - Otherwise → just the typed text.
 * Each key appears only once (trimmed, case-insensitive), so a spelling listed
 * in several groups — or twice in one group — is never searched twice.
 * @param {string} searchText - what the user typed
 * @returns {string[]} keys to send to the search API, in display order
 */
export const getTokenSearchKeys = (searchText) => {
  const normalized = normalizeSearchKey(searchText)
  if (!normalized) return [searchText]

  const seen = new Set([normalized])
  const keys = [searchText]

  TOKEN_SEARCH_ALIAS_GROUPS.forEach(aliases => {
    const isMatch = aliases.some(alias => normalizeSearchKey(alias) === normalized)
    if (!isMatch) return

    aliases.forEach(alias => {
      const key = normalizeSearchKey(alias)
      if (!key || seen.has(key)) return
      seen.add(key)
      keys.push(alias)
    })
  })

  return keys
}
