import { useCallback, useEffect, useRef, useState } from 'react'
import BigNumber from 'bignumber.js'
import { numberToHex, parseUnits, zeroAddress } from 'viem'

import I18n, { resolveLocale } from 'assets/Lang'
import AllChainServices from 'controller/AllChainServices'
import ViemWeb3, { TX_TRACK_REVERTED } from 'src/Web3/ViemWeb3'
import { refreshAccountTokens } from 'src/Services/TokenListV2'
import { TX_STATUS } from 'frontend/Hooks/useSendTx'
import { getPrivateKeyByAddress, isAccountFromKeyCard, remove0xFromPrivateKey } from 'common/wallet'
import { convertWeiToBalance, formatWeb3Error } from 'common/function'
import { getNativeTokenSymbolByChain, hasNativeTokenByChain, isFeeTokenByChain } from 'common/chain'

import { tt } from '../PredictionShared/ui'

// The deposit "From this wallet" is an ordinary send to the bridge's deposit
// address — an ERC-20 transfer, or a plain value transfer for the chain's
// native coin — so it is sent exactly as the Send Token screen sends one:
// the same fee check (SendToken's loadFee), the same key resolution, broadcast
// and receipt tracking (TokenDetailScreen.handleSubmitSend), and the same
// balance refresh afterwards. Only the statuses are useSendTx's, for the drawer.

// SendToken's receipt-poll timeout (TokenDetailScreen's SEND_TX_TRACK_TIMEOUT).
export const DEPOSIT_TX_TRACK_TIMEOUT = 90000
// SendToken's gas-limit fallbacks when the estimate fails (ERC-20 / native),
// and its 10% headroom on the fee.
const FALLBACK_TOKEN_GAS_LIMIT = 300000
const FALLBACK_NATIVE_GAS_LIMIT = 50000
const FEE_BUFFER = 1.1
// SendToken's Max hold-backs on a native send (see its getMaxSendable): one
// extra fee on a rollup (MAX_FEE_SAFETY = 2), and the chains that strand a
// near-total-balance transfer (CHAIN_MAX_RESERVE_RATIO).
const MAX_FEE_SAFETY = 2
const CHAIN_MAX_RESERVE_RATIO = {
  747474: 0.01 // Katana
}

const isNativeToken = (tokenAddress) => String(tokenAddress || '').toLowerCase() === zeroAddress

// How long a native Max's gas price / limit stay the ones the send is signed
// with; past it the send re-reads them (and may then ask for more fee).
export const MAX_GAS_TTL_MS = 60000

/**
 * SendToken's fee for the send, in the native coin: gas limit × gas price plus
 * the rollup L1 data fee, +10%. The limit is estimated on a transfer(self, 0) of
 * an ERC-20 (gas does not depend on its recipient), or on the native transfer
 * itself — to the deposit address `to`, with the `amount` when known: that
 * address may be a contract, which costs more than a plain 21,000. It falls
 * back to a fixed limit when the node won't estimate — never a fee of 0.
 * `fixed` ({ gasPrice, gasLimit }, a native Max's) is used as is instead.
 * → `{ fee: BigNumber, gasPrice, gasLimit, isRollup }`.
 */
export const estimateDepositFee = async ({ chainId, from, tokenAddress, to, amount, fixed }) => {
  const id = Number(chainId)
  const native = isNativeToken(tokenAddress)
  let limit = Number(fixed?.gasLimit) || 0
  if (!limit) {
    try {
      const value = native && amount ? parseUnits(String(amount), 18) : 0n
      const tx = native
        ? { to: to || from, from, data: '0x', ...(value > 0n ? { value: numberToHex(value) } : {}) }
        : { to: tokenAddress, from, data: AllChainServices.generateDataTx(id, tokenAddress, from) }
      limit = await AllChainServices.estimateGasTxs(id, tx)
    } catch (e) {
      limit = 0
    }
  }
  if (!(Number(limit) > 0)) limit = native ? FALLBACK_NATIVE_GAS_LIMIT : FALLBACK_TOKEN_GAS_LIMIT

  const gasPrice = fixed?.gasPrice || await AllChainServices.getGasPrice(id)
  let feeL1 = 0
  let isRollup = false
  try {
    isRollup = !!(await AllChainServices.hasL1DataFee(id))
    if (isRollup) {
      feeL1 = convertWeiToBalance(await AllChainServices.estimateL1DataFee(native, id, from, native ? null : tokenAddress), 18)
    }
  } catch (e) {
    feeL1 = 0
  }
  const fee = BigNumber(convertWeiToBalance(BigNumber(gasPrice).multipliedBy(limit).toFixed(0)))
    .plus(feeL1 || 0)
    .multipliedBy(FEE_BUFFER)
  return { fee, gasPrice, gasLimit: Number(limit), isRollup }
}

/**
 * What Max fills in: the whole balance of an ERC-20; for the native coin, the
 * balance less the fee (and SendToken's Max hold-backs), read on chain now.
 * → `{ amount, gas }`: for a native Max, `{ gasPrice, gasLimit, at }` — the gas
 * the amount was sized against, which the send must be signed with (a fresh,
 * higher gas price would no longer fit in what Max left; SendToken signs with
 * the price its Max used too). Null for an ERC-20.
 */
export const maxDepositAmount = async ({ chainId, from, tokenAddress, balance, to }) => {
  if (!isNativeToken(tokenAddress)) return { amount: BigNumber(balance).toFixed(), gas: null }
  const id = Number(chainId)
  const [{ fee, gasPrice, gasLimit, isRollup }, onChain] = await Promise.all([
    estimateDepositFee({ chainId: id, from, tokenAddress, to }),
    AllChainServices.getBalanceByChain(id, from)
  ])
  // No gas price read (estimateGasTxs / getGasPrice swallow failures as 0): a
  // fee of 0 would hand Max the whole balance, which no node accepts.
  if (!(BigNumber(gasPrice).gt(0))) throw new Error('No gas price')
  const held = BigNumber(onChain).isFinite() ? BigNumber(onChain) : BigNumber(balance)
  let sendable = held.minus(fee.multipliedBy(isRollup ? MAX_FEE_SAFETY : 1))
  const ratio = CHAIN_MAX_RESERVE_RATIO[id]
  if (ratio) sendable = sendable.minus(held.multipliedBy(ratio))
  const amount = sendable.gt(0) ? sendable.decimalPlaces(18, BigNumber.ROUND_DOWN).toFixed() : '0'
  return { amount, gas: { gasPrice, gasLimit, at: Date.now() } }
}

/**
 * SendToken's checks for the send, read on chain at the moment of sending: the
 * balance covers the amount, and the fee is covered by the balance that pays it
 * (the native coin — for a native send, the same balance as the amount; on a
 * chain without one, the token being sent).
 *
 * `to` is the deposit address; `fixed` a native Max's gas (see maxDepositAmount).
 *
 * Resolves to `{ error }` (a ready-to-show string) or `{ gasPrice }`, the price
 * the send is then signed with, as SendToken passes its loaded one.
 */
export const checkDepositSend = async ({ chainId, from, tokenAddress, decimals, amount, language, to, fixed }) => {
  const id = Number(chainId)
  const msg = (key, opts) => tt(key, language, opts)
  const { fee, gasPrice } = await estimateDepositFee({ chainId: id, from, tokenAddress, to, amount, fixed })
  const nativeSymbol = getNativeTokenSymbolByChain(id)
  const notEnoughFee = (have) => {
    const missing = fee.minus(have.isFinite() ? have : 0).decimalPlaces(8, BigNumber.ROUND_UP).toFixed()
    return {
      error: nativeSymbol
        ? msg('walletActionNotEnoughFee', { amount: missing, symbol: nativeSymbol })
        : msg('walletActionNotEnoughFeeNoSymbol', { amount: missing })
    }
  }

  // The native coin: amount and fee come out of the same balance.
  if (isNativeToken(tokenAddress)) {
    const nativeBalance = BigNumber(await AllChainServices.getBalanceByChain(id, from))
    if (!nativeBalance.isFinite() || BigNumber(amount).gt(nativeBalance)) return { error: msg('insufficientBalance') }
    if (nativeBalance.minus(amount).lt(fee)) return notEnoughFee(nativeBalance.minus(amount))
    return { gasPrice }
  }

  const chainHasNative = hasNativeTokenByChain(id)
  const feeFromSendToken = !chainHasNative && isFeeTokenByChain(id, tokenAddress)

  const tokenBalance = BigNumber(await AllChainServices.getTokenBalanceByChain(id, tokenAddress, from, decimals))
  const available = feeFromSendToken ? tokenBalance.minus(fee) : tokenBalance
  if (!tokenBalance.isFinite() || BigNumber(amount).gt(available)) return { error: msg('insufficientBalance') }

  if (chainHasNative) {
    const nativeBalance = BigNumber(await AllChainServices.getBalanceByChain(id, from))
    if (!nativeBalance.isFinite() || nativeBalance.lt(fee)) return notEnoughFee(nativeBalance)
  }
  return { gasPrice }
}

/**
 * Sends `amount` of the token to `depositAddress` as the Send Token screen does,
 * with useSendTx's statuses: gating (checks) → signing → confirming → done | error.
 * A keycard scan the user calls off goes back to idle, as Send rewinds to its form.
 *
 * `preCheck()` runs first (an error string aborts). `onResult({ success, txHash })`
 * reports the outcome even after the drawer has closed: the receipt is still
 * followed so the deposit card hears about it.
 */
export default function useDepositSend ({ from, chainId, tokenAddress, decimals, depositAddress, nfcProxy, language, preCheck, onResult }) {
  const [status, setStatus] = useState(TX_STATUS.IDLE)
  const [txHash, setTxHash] = useState(null)
  const [error, setError] = useState(null)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const onResultRef = useRef(onResult)
  onResultRef.current = onResult

  // `gas`: only for a native Max amount — the gas price / limit it was sized
  // against (maxDepositAmount), so the broadcast never charges a bigger fee (as
  // SendToken). Older than MAX_GAS_TTL_MS → read afresh like any other send.
  const confirm = useCallback(async (amount, { gas } = {}) => {
    if (status === TX_STATUS.GATING || status === TX_STATUS.SIGNING || status === TX_STATUS.CONFIRMING) return
    const set = (fn) => mounted.current && fn()
    const locale = resolveLocale(language)
    const fallback = tt('txFailedDesc', language)
    setStatus(TX_STATUS.GATING)
    setTxHash(null)
    setError(null)

    let hash = null
    try {
      const preErr = await preCheck?.()
      if (preErr) throw new Error(preErr)
      const fixed = isNativeToken(tokenAddress) && gas && Date.now() - gas.at <= MAX_GAS_TTL_MS ? gas : null
      const checked = await checkDepositSend({ chainId, from, tokenAddress, decimals, amount, language, to: depositAddress, fixed })
      if (checked.error) throw new Error(checked.error)

      set(() => setStatus(TX_STATUS.SIGNING))
      // TokenDetailScreen.handleSubmitSend: a keycard account scans its card; no key
      // back means the scan was called off (the proxy has said why) — nothing was
      // signed, so back to the form rather than a failure.
      let privateKey = ''
      if (isAccountFromKeyCard(from)) {
        if (!nfcProxy) throw new Error(I18n.t('NFC.cardCannotBeOperated', { locale }))
        privateKey = await nfcProxy.getPrivateKeyFromNFC(from)
        if (!privateKey) {
          set(() => setStatus(TX_STATUS.IDLE))
          return
        }
      } else {
        privateKey = getPrivateKeyByAddress(from)
      }
      if (!privateKey) throw new Error(I18n.t('GlobalError.somethingWrongErr', { locale }))

      // The Send screen's own broadcast, with its payload at the default gas
      // (slider ×1): the fee check's gas price; an ERC-20 transfer, or a value
      // transfer for the native coin (no contract); a gas limit only for Max.
      hash = await AllChainServices.sendEthTokenTxs(
        Number(chainId),
        {
          toAddress: depositAddress,
          amount,
          gasPrice: checked.gasPrice,
          gasLimit: fixed ? fixed.gasLimit : undefined,
          contractAddress: isNativeToken(tokenAddress) ? null : tokenAddress,
          tokenDecimal: decimals,
          percentGas: 100
        },
        remove0xFromPrivateKey(privateKey)
      )
      if (!hash) throw new Error(fallback)
      set(() => {
        setTxHash(hash)
        setStatus(TX_STATUS.CONFIRMING)
      })

      // Its receipt poll: a revert is a failed transfer; a timeout or no RPC means
      // it could not be confirmed — said as such, never reported as sent.
      try {
        await ViemWeb3.trackingTx(Number(chainId), hash, DEPOSIT_TX_TRACK_TIMEOUT)
      } catch (e) {
        throw new Error(e?.message === TX_TRACK_REVERTED
          ? I18n.t('v2.sendToken.txFailed', { locale })
          : I18n.t('Initial.connectErr', { locale }))
      }

      set(() => setStatus(TX_STATUS.DONE))
      // As Send: the token and the native coin that paid the gas, once it has landed.
      setTimeout(() => refreshAccountTokens(from, { chainIds: [Number(chainId)], tokenAddress: [...new Set([String(tokenAddress).toLowerCase(), zeroAddress])] }), 1500)
      onResultRef.current?.({ success: true, txHash: hash })
    } catch (err) {
      const reason = formatWeb3Error(err, fallback)
      set(() => {
        setStatus(TX_STATUS.ERROR)
        setError(reason)
      })
      onResultRef.current?.({ success: false, error: reason, txHash: hash })
    }
  }, [status, from, chainId, tokenAddress, decimals, depositAddress, nfcProxy, language, preCheck])

  return { status, txHash, error, confirm }
}
