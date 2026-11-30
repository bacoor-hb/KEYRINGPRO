import { isAddress, zeroAddress, InsufficientFundsError } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import ReduxService from 'common/redux'
import { isEip7702DelegatedCode, lowerCase } from 'common/function'
import ViemWeb3 from 'src/Web3/ViemWeb3'
import { LIST_DEFAULT_CHAIN_ID } from 'common/constants/chain'

// Check policy: each account is fully checked ONCE per app launch, the first
// time it is shown (Home row expanded / Account Detail opened) — see
// checkAccount7702OnShow. After that it is not checked again until the app is
// restarted (no time-based re-check, no re-check on background -> foreground or
// on showing it again). A chain enabled later is checked on its own
// (checkAccount7702Chains), a disabled chain is removed (prune7702InactiveChains).

// One in-flight refresh per address — a second call joins it instead of
// re-sending every getCode.
const pendingRefresh = new Map()

// Chain-only checks (a chain just enabled, see checkAccount7702Chains):
// address -> { token, chainIds: Set } — a chain already being checked is not
// sent again; removeAccount7702 drops the entry so late results are ignored.
const pendingChainCheck = new Map()

// Addresses already fully checked during this app launch (in memory only, so a
// restart checks again). See checkAccount7702OnShow.
const checkedThisLaunch = new Set()

// Chains used for 7702 = LIST_DEFAULT_CHAIN_ID filtered by the active chains
// (in LIST_DEFAULT_CHAIN_ID order) — custom / API-added chains are skipped.
// `chainIds` defaults to the active EVM chains.
export const get7702CheckChainIds = (chainIds = ReduxService.getActiveEvmChainIds()) => {
  const activeSet = new Set((chainIds || []).map(Number))
  return LIST_DEFAULT_CHAIN_ID.map(Number).filter((chainId) => activeSet.has(chainId))
}

// Delegate (implementation) address encoded in 7702 code: 0xef0100 + 20 bytes.
const getDelegateAddress = (code) => `0x${String(code).slice(8)}`.toLowerCase()

// Read the account code on ONE chain. Returns the delegate address when the
// account is 7702-delegated there, null when it isn't. Throws on RPC error so
// the caller can tell "not delegated" from "unknown".
const getDelegateOnChain = async (chainId, address) => {
  if (!ViemWeb3.getListRpc(chainId).length) return null
  const code = await ViemWeb3.getPublicClient(chainId).getCode({ address })
  return isEip7702DelegatedCode(code) ? getDelegateAddress(code) : null
}

// Check whether `address` is EIP-7702 delegated on each active default chain
// (see get7702CheckChainIds) and write
// the result to account7702Redux[lowercased_address] (persisted, so the last
// verdict shows right away after a restart until this check lands). Always hits
// the chain.
// Same shape as the balance refresh: chains run in parallel and each one
// commits the moment it resolves, so a slow chain never hides a fast one.
// A failing chain keeps its previous verdict and is listed in failedChainIds.
export const refreshAccount7702 = (accountAddress, { chainIds } = {}) => {
  const address = lowerCase(accountAddress || '')
  if (!isAddress(address)) return Promise.resolve(null)

  const inFlight = pendingRefresh.get(address)
  if (inFlight) return inFlight

  const listChainId = get7702CheckChainIds(chainIds || undefined)
  const failedChainIds = []

  ReduxService.updateAccount7702(address, { isLoading: true })

  // Cleared by removeAccount7702 (account deleted mid-check): the late results
  // must not write the entry back.
  const token = {}
  const isCancelled = () => pendingRefresh.get(address)?.token !== token

  const checkChain = async (chainId) => {
    try {
      const delegate = await getDelegateOnChain(chainId, address)
      // Chain disabled while its getCode ran -> its 7702 info was already removed
      // (prune7702InactiveChains); don't write it back.
      if (isCancelled() || !get7702CheckChainIds().includes(chainId)) return
      const chains = { ...ReduxService.getAccount7702()[address]?.chains }
      if (delegate) chains[chainId] = delegate
      else delete chains[chainId]
      ReduxService.updateAccount7702(address, { chains })
    } catch (err) {
      failedChainIds.push(chainId)
      if (__DEV__) console.log('[refreshAccount7702] getCode failed', { chainId, message: err?.shortMessage || err?.message })
    }
  }

  const promise = Promise.all(listChainId.map(checkChain)).then(() => {
    if (isCancelled()) return null
    // Chains disabled while the refresh ran are not part of the result.
    const activeNow = get7702CheckChainIds()
    const checkedChainIds = listChainId.filter((chainId) => activeNow.includes(chainId))
    // Drop verdicts for chains that are no longer checked (inactive / not default).
    const chains = { ...ReduxService.getAccount7702()[address]?.chains }
    Object.keys(chains).forEach((chainId) => {
      if (!checkedChainIds.includes(Number(chainId))) delete chains[chainId]
    })
    // Chains confirmed NOT delegated any more lose their "I understood" — a later
    // re-delegation there must warn again.
    pruneAcknowledged7702(address, checkedChainIds.filter((chainId) => !failedChainIds.includes(chainId) && !chains[chainId]))
    ReduxService.updateAccount7702(address, {
      chains,
      checkedChainIds,
      failedChainIds: failedChainIds.filter((chainId) => checkedChainIds.includes(chainId)),
      isLoading: false,
      lastSyncedAt: Date.now()
    })
    pendingRefresh.delete(address)
    return ReduxService.getAccount7702()[address]
  })

  promise.token = token
  pendingRefresh.set(address, promise)
  return promise
}

// Active default chains (get7702CheckChainIds) the entry has never checked —
// i.e. chains the user enabled after the last check.
export const getUnchecked7702ChainIds = (entry, activeChainIds) => {
  const checked = (entry?.checkedChainIds || []).map(Number)
  return get7702CheckChainIds(activeChainIds).filter((chainId) => !checked.includes(chainId))
}

// Check ONLY `chainIds` (chains just enabled) for an account already checked, and
// merge the verdicts into its entry: chains / checkedChainIds /
// failedChainIds are updated per chain, the other chains and `lastSyncedAt`
// are untouched, `isLoading` is not set. A chain already being
// checked is skipped. A full refresh in flight is waited for first, then the
// account is synced again (that refresh used the old chain list).
export const checkAccount7702Chains = (accountAddress, chainIds = []) => {
  const address = lowerCase(accountAddress || '')
  if (!isAddress(address)) return Promise.resolve(null)

  const inFlight = pendingRefresh.get(address)
  if (inFlight) return inFlight.then((entry) => (entry ? syncAccount7702(address) : null))

  if (!pendingChainCheck.has(address)) pendingChainCheck.set(address, { token: {}, chainIds: new Set() })
  const pending = pendingChainCheck.get(address)
  const { token } = pending
  const isCancelled = () => pendingChainCheck.get(address)?.token !== token
  const listChainId = get7702CheckChainIds(chainIds).filter((chainId) => !pending.chainIds.has(chainId))
  listChainId.forEach((chainId) => pending.chainIds.add(chainId))

  const commit = (chainId, delegate, failed) => {
    // Account deleted, or the chain disabled again, while getCode ran -> drop.
    if (isCancelled() || !get7702CheckChainIds().includes(chainId)) return
    const current = ReduxService.getAccount7702()[address] || {}
    const chains = { ...current.chains }
    if (!failed) {
      if (delegate) chains[chainId] = delegate
      else delete chains[chainId]
    }
    const failedChainIds = (current.failedChainIds || []).filter((id) => id !== chainId)
    if (failed) failedChainIds.push(chainId)
    if (!failed && !delegate) pruneAcknowledged7702(address, [chainId])
    ReduxService.updateAccount7702(address, {
      chains,
      checkedChainIds: [...new Set([...(current.checkedChainIds || []), chainId])],
      failedChainIds
    })
  }

  const checkChain = async (chainId) => {
    try {
      commit(chainId, await getDelegateOnChain(chainId, address), false)
    } catch (err) {
      commit(chainId, null, true)
      if (__DEV__) console.log('[checkAccount7702Chains] getCode failed', { chainId, message: err?.shortMessage || err?.message })
    } finally {
      if (!isCancelled()) pending.chainIds.delete(chainId)
    }
  }

  return Promise.all(listChainId.map(checkChain)).then(() => (isCancelled() ? null : ReduxService.getAccount7702()[address]))
}

// Bring ONE shown account up to date after the active chains changed (used by
// useAccount7702; showing the account itself always runs a full refresh):
// - never checked -> refreshAccount7702 (every chain);
// - else, chains enabled since the last check -> checkAccount7702Chains (only
//   those chains);
// - else nothing (cached result).
// Disabled chains are handled by prune7702InactiveChains, not here.
// Account shown (useAccount7702 gate open, or the active chains changed while
// shown):
// - first time this app launch -> full refreshAccount7702 (every chain);
// - already checked this launch -> only chains enabled since its last check
//   (syncAccount7702), usually nothing.
export const checkAccount7702OnShow = (accountAddress) => {
  const address = lowerCase(accountAddress || '')
  if (!isAddress(address)) return Promise.resolve(null)
  if (checkedThisLaunch.has(address)) return syncAccount7702(address)
  checkedThisLaunch.add(address)
  return refreshAccount7702(address)
}

export const syncAccount7702 = (accountAddress) => {
  const address = lowerCase(accountAddress || '')
  if (!isAddress(address)) return Promise.resolve(null)
  const inFlight = pendingRefresh.get(address)
  if (inFlight) return inFlight.then((entry) => (entry ? syncAccount7702(address) : null))
  const entry = ReduxService.getAccount7702()[address]
  if (!entry?.lastSyncedAt) return refreshAccount7702(address)
  const unchecked = getUnchecked7702ChainIds(entry)
  if (unchecked.length) return checkAccount7702Chains(address, unchecked)
  return Promise.resolve(entry)
}

// After a WalletConnect eth_sendTransaction: wait for `hash` to succeed, then
// read the account code on `chainId` ONCE. Delegated -> write that chain into
// account7702Redux right away (the Caution shows if not acknowledged). Not
// delegated / reverted tx / RPC error -> nothing is written (a lagging node may
// still return the old code). Fire-and-forget: never throws, the caller must
// not await it.
export const check7702AfterTx = async (accountAddress, chainId, hash) => {
  try {
    const address = lowerCase(accountAddress || '')
    const id = Number(chainId)
    if (!isAddress(address) || !hash || typeof hash !== 'string') return
    if (!get7702CheckChainIds().includes(id) || !ViemWeb3.getListRpc(id).length) return
    const receipt = await ViemWeb3.getPublicClient(id).waitForTransactionReceipt({ hash })
    if (receipt?.status !== 'success') return
    const delegate = await getDelegateOnChain(id, address)
    // Account deleted or chain disabled while waiting -> drop.
    if (!delegate || !get7702CheckChainIds().includes(id)) return
    if (!(ReduxService.getAccountList() || []).some((account) => lowerCase(account?.address || '') === address)) return
    const current = ReduxService.getAccount7702()[address] || {}
    ReduxService.updateAccount7702(address, {
      chains: { ...current.chains, [id]: delegate },
      checkedChainIds: [...new Set([...(current.checkedChainIds || []), id])],
      failedChainIds: (current.failedChainIds || []).filter((chain) => Number(chain) !== id)
    })
  } catch (err) {
    if (__DEV__) console.log('[check7702AfterTx] failed', { chainId, message: err?.shortMessage || err?.message })
  }
}

// A chain was disabled (Settings -> Network, or any other place that changes
// activeEvmChainIdsRedux): remove every 7702 info of the chains that are no
// longer active default chains, for EVERY account — `chains`,
// `checkedChainIds`, `failedChainIds` in account7702Redux and the "I understood"
// snapshot in account7702AcknowledgedRedux. Enabling the chain again re-checks it
// from scratch (see syncAccount7702), and a delegation there warns again.
// No-op (no dispatch) when nothing has to be removed, and when the active list
// is empty (not hydrated yet — the hooks already hide every chain then).
export const prune7702InactiveChains = (activeChainIds) => {
  if (!activeChainIds?.length) return
  const active = get7702CheckChainIds(activeChainIds)
  const isActive = (chainId) => active.includes(Number(chainId))
  const pickActive = (chains = {}) => Object.keys(chains).reduce((next, chainId) => {
    if (isActive(chainId)) next[chainId] = chains[chainId]
    return next
  }, {})

  const all = ReduxService.getAccount7702()
  let changed = false
  const nextAll = Object.keys(all).reduce((next, address) => {
    const entry = all[address] || {}
    const chains = pickActive(entry.chains)
    const checkedChainIds = (entry.checkedChainIds || []).filter(isActive)
    const failedChainIds = (entry.failedChainIds || []).filter(isActive)
    if (
      Object.keys(chains).length !== Object.keys(entry.chains || {}).length ||
      checkedChainIds.length !== (entry.checkedChainIds || []).length ||
      failedChainIds.length !== (entry.failedChainIds || []).length
    ) {
      changed = true
      next[address] = { ...entry, chains, checkedChainIds, failedChainIds }
    } else next[address] = entry
    return next
  }, {})
  if (changed) ReduxService.setAccount7702(nextAll)

  const acknowledged = ReduxService.getAccount7702Acknowledged()
  Object.keys(acknowledged).forEach((address) => {
    const current = acknowledged[address] || {}
    const next = pickActive(current)
    if (Object.keys(next).length !== Object.keys(current).length) ReduxService.setAccount7702AcknowledgedFor(address, next)
  })
}

// Chain ids (numbers) where the entry's address is 7702-delegated.
export const getAccount7702ChainIds = (entry) => Object.keys(entry?.chains || {}).map(Number)

// Account deleted: drop its entry in account7702Redux AND its "I understood"
// snapshot in account7702AcknowledgedRedux, and cancel an in-flight refresh so
// it can't write the entry back. Re-adding the same address later starts clean
// (fresh check, caution shown again).
export const removeAccount7702 = (accountAddress) => {
  const address = lowerCase(accountAddress || '')
  if (!address) return
  pendingRefresh.delete(address)
  pendingChainCheck.delete(address)
  checkedThisLaunch.delete(address)
  ReduxService.removeAccount7702(address)
  if (ReduxService.getAccount7702Acknowledged()[address]) ReduxService.setAccount7702AcknowledgedFor(address, null)
}

// ---------------------------------------------------------------------------
// Caution / "I understood" (persisted in account7702AcknowledgedRedux)
// ---------------------------------------------------------------------------

// Delegated chains the user has NOT acknowledged yet: a chain missing from the
// snapshot, or delegated to a different contract than when acknowledged.
// Non-empty -> the account shows the 7702 caution (red box + popup).
export const getUnacknowledged7702ChainIds = (chains = {}, acknowledged = {}) =>
  Object.keys(chains || {})
    .filter((chainId) => lowerCase(acknowledged?.[chainId] || '') !== lowerCase(chains[chainId] || ''))
    .map(Number)

// "I understood": snapshot the current delegations of `accountAddress`, so the
// caution stays hidden until a NEW delegation (chain / delegate) appears.
export const acknowledgeAccount7702 = (accountAddress) => {
  const address = lowerCase(accountAddress || '')
  if (!address) return
  const chains = ReduxService.getAccount7702()[address]?.chains || {}
  ReduxService.setAccount7702AcknowledgedFor(address, {
    ...ReduxService.getAccount7702Acknowledged()[address],
    ...chains
  })
}

// Forget the acknowledgement of `chainIds` (they are no longer delegated).
const pruneAcknowledged7702 = (address, chainIds = []) => {
  const current = ReduxService.getAccount7702Acknowledged()[address]
  if (!current || !chainIds.length) return
  const next = { ...current }
  chainIds.forEach((chainId) => { delete next[chainId] })
  if (Object.keys(next).length === Object.keys(current).length) return
  ReduxService.setAccount7702AcknowledgedFor(address, next)
}

// ---------------------------------------------------------------------------
// Revert to EOA
// ---------------------------------------------------------------------------

// Per-chain outcome of revertAccount7702.
export const REVERT_7702_STATUS = {
  SUCCESS: 'success',
  INSUFFICIENT_FEE: 'insufficientFee',
  FAILED: 'failed'
}

// Gas used when the RPC can't estimate the revoke tx: 21,000 base + 25,000 per
// authorization (PER_EMPTY_ACCOUNT_COST), with headroom.
const REVERT_FALLBACK_GAS = BigInt(60000)

const isInsufficientFundsError = (err) => {
  if (err?.message === REVERT_7702_STATUS.INSUFFICIENT_FEE) return true
  if (typeof err?.walk === 'function' && err.walk((e) => e instanceof InsufficientFundsError)) return true
  return /insufficient funds/i.test(`${err?.details || ''} ${err?.message || ''}`)
}

// Type-4 txs only take EIP-1559 fees. Chains without 1559 support fall back to
// the legacy gas price for both fields.
const getRevertFees = async (client) => {
  try {
    const { maxFeePerGas, maxPriorityFeePerGas } = await client.estimateFeesPerGas()
    if (maxFeePerGas) return { maxFeePerGas, maxPriorityFeePerGas: maxPriorityFeePerGas ?? maxFeePerGas }
  } catch (err) {
    // Not an EIP-1559 chain -> legacy gas price below.
  }
  const gasPrice = await client.getGasPrice()
  return { maxFeePerGas: gasPrice, maxPriorityFeePerGas: gasPrice }
}

// Remove `chainIds` from the account's delegated chains in account7702Redux in
// ONE commit. Called once, after every chain of a revert has settled, with only
// the chains that really reverted: committing per chain while the other chains
// were still running changed the delegated list under the run in progress (the
// drawer's chain list, the Home row and the option row all read it live, and the
// last chain dropping out made `is7702` false mid-run).
const commitChainsReverted = (address, chainIds = []) => {
  if (!chainIds.length) return
  const chains = { ...ReduxService.getAccount7702()[address]?.chains }
  chainIds.forEach((chainId) => { delete chains[chainId] })
  ReduxService.updateAccount7702(address, { chains })
  pruneAcknowledged7702(address, chainIds)
}

// Send the revoke tx on ONE chain: a self-sponsored type-4 tx to self whose
// authorization delegates to 0x0 (EIP-7702 "clear code"). The sender is the
// authority, so the auth nonce is tx nonce + 1 (see signEip7702Transaction).
// Success = the receipt came back (status not checked); no getCode
// confirmation (a lagging RPC node made that check report reverts that had
// landed as failed). Receipt timeout (viem default 180s) -> throws -> failed.
const revertOnChain = async (chainId, account) => {
  if (!ViemWeb3.getListRpc(chainId).length) throw new Error('NO_RPC')
  const client = ViemWeb3.getPublicClient(chainId)
  const address = account.address

  const [nonce, fees, balance] = await Promise.all([
    client.getTransactionCount({ address, blockTag: 'pending' }),
    getRevertFees(client),
    client.getBalance({ address })
  ])

  const authorization = await account.signAuthorization({ address: zeroAddress, chainId: Number(chainId), nonce: nonce + 1 })

  let gas
  try {
    const estimated = await client.estimateGas({ account: address, to: address, authorizationList: [authorization] })
    gas = (estimated * BigInt(12)) / BigInt(10)
  } catch (err) {
    if (isInsufficientFundsError(err)) throw err
    gas = REVERT_FALLBACK_GAS
  }

  // Not enough native token for the worst-case fee -> don't even broadcast.
  if (balance < gas * fees.maxFeePerGas) throw new Error(REVERT_7702_STATUS.INSUFFICIENT_FEE)

  const signed = await account.signTransaction({
    type: 'eip7702',
    chainId: Number(chainId),
    nonce,
    to: address,
    value: BigInt(0),
    gas,
    ...fees,
    authorizationList: [authorization]
  })
  const hash = await client.sendRawTransaction({ serializedTransaction: signed })
  await client.waitForTransactionReceipt({ hash })
  return hash
}

// Fresh on-chain check right before a revert: re-reads every active default chain
// (never trusts the cached verdict) and returns the chains of `chainIds` that are STILL
// delegated — chains already reverted (elsewhere / by a tx that landed late)
// are dropped so no useless revoke tx is sent. A chain whose check failed keeps
// its previous verdict, so it is still reverted when it was delegated before.
export const getChainsToRevert7702 = async (accountAddress, chainIds = []) => {
  const address = lowerCase(accountAddress || '')
  const entry = await refreshAccount7702(address)
  const delegated = entry?.chains || {}
  return [...new Set(chainIds.map(Number))].filter((chainId) => !!delegated[chainId])
}

// Revert `accountAddress` from EIP-7702 back to a plain EOA on every chain of
// `chainIds`, all chains in parallel. A chain counts as reverted once the
// receipt of its revoke tx is received. Redux is NOT touched while the chains run:
// when all have settled, the chains that reverted are removed from
// account7702Redux in one commit. No re-check right after: a lagging RPC node
// could still return the old code and put the delegation back.
// Never throws — returns `{ total, results: { [chainId]: status }, success,
// insufficientFee, failed }` (the last three are chainId arrays).
export const revertAccount7702 = async (accountAddress, privateKey, chainIds = []) => {
  const address = lowerCase(accountAddress || '')
  const listChainId = [...new Set(chainIds.map(Number))]
  const results = {}

  let account
  try {
    account = privateKeyToAccount(String(privateKey).startsWith('0x') ? privateKey : `0x${privateKey}`)
  } catch (err) {
    account = null
  }

  const runChain = async (chainId) => {
    if (!account || lowerCase(account.address) !== address) {
      results[chainId] = REVERT_7702_STATUS.FAILED
      return
    }
    try {
      await revertOnChain(chainId, account)
      results[chainId] = REVERT_7702_STATUS.SUCCESS
    } catch (err) {
      results[chainId] = isInsufficientFundsError(err) ? REVERT_7702_STATUS.INSUFFICIENT_FEE : REVERT_7702_STATUS.FAILED
      if (__DEV__) console.log('[revertAccount7702] failed', { chainId, message: err?.shortMessage || err?.message })
    }
  }

  await Promise.all(listChainId.map(runChain))

  const byStatus = (status) => listChainId.filter((chainId) => results[chainId] === status)
  const success = byStatus(REVERT_7702_STATUS.SUCCESS)

  // Every chain settled -> drop ONLY the chains that really reverted, in one
  // commit. A chain that failed / ran out of fee keeps its delegation, so the
  // drawer still lists it and Execute retries just those.
  commitChainsReverted(address, success)

  return {
    total: listChainId.length,
    results,
    success,
    insufficientFee: byStatus(REVERT_7702_STATUS.INSUFFICIENT_FEE),
    failed: byStatus(REVERT_7702_STATUS.FAILED)
  }
}
