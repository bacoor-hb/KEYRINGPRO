import BigNumber from 'bignumber.js'
import BaseSwapService from './BaseSwapService'
import { AFFILIATE_FEE_PERENT, AFFILIATE_FEE_RECIPIENT, NULL_ADDRESS } from 'common/constants/app'
import { PLATFORM_EXCHANGE } from 'common/constants/swap'
import { isAddress } from 'viem'
import AllChainServices from 'controller/AllChainServices'
import Config from 'react-native-config'
import { REDUX_KEY } from 'common/constants/redux'
import ReduxService from 'common/redux'

// Key filter all data in relay
const REFERRER_KEY = 'bacoor.io'

const convertChainId = (chainId) => {
  if (chainId === 7565164) {
    return 792703809
  }
  return chainId
}

/**
 * Quote steps in the shape the app reads.
 * @param {Array} steps - `steps` of a quote response
 * @param {string} requestId - `requestId` of the same response
 * @returns {Array} steps with `items: [{ data, check }]` and a per-step `requestId`
 */
const normalizeStepsToV2 = (steps, requestId) => {
  if (!Array.isArray(steps)) {
    return steps
  }

  return steps.map((step) => ({
    ...step,
    requestId,
    items: [{
      status: step.status,
      data: step.data,
      check: step.check
    }]
  }))
}

/**
 * One fee component in the shape the app reads.
 * @param {object} component - a fee component ({ usd, amount, amountFormatted })
 * @param {object} currency - `fees.currency` of the same response
 * @returns {object} { currency, amount, amountFormatted, amountUsd }
 */
const toV2Fee = (component, currency) => ({
  currency,
  amount: component?.amount || '0',
  amountFormatted: component?.amountFormatted || '0',
  amountUsd: BigNumber(component?.usd || 0).abs().toFixed()
})

/**
 * Quote fees in the shape the app reads.
 * @param {object} res - a quote response
 * @returns {object} { gas, relayer, relayerGas, relayerService, app, subsidized }
 */
const normalizeFeesToV2 = (res) => {
  const fees = res?.fees || {}
  const currency = fees.currency
  const execution = toV2Fee(fees.execution, currency)
  const platform = toV2Fee(fees.platform, currency)

  // Whole relayer cost = execution + platform.
  const relayer = {
    currency,
    amount: BigNumber(execution.amount).plus(platform.amount).toFixed(),
    amountFormatted: BigNumber(execution.amountFormatted).plus(platform.amountFormatted).toFixed(),
    amountUsd: BigNumber(execution.amountUsd).plus(platform.amountUsd).toFixed()
  }

  return {
    // `originGas` is omitted when zero or when the solver pays origin gas.
    gas: {
      currency: res?.originGas?.currency,
      amount: res?.originGas?.amount || '0',
      amountFormatted: res?.originGas?.amountFormatted || '0',
      amountUsd: res?.originGas?.amountUsd || '0'
    },
    relayer,
    relayerGas: execution,
    relayerService: platform,
    app: toV2Fee(fees.app, currency),
    subsidized: toV2Fee(fees.sponsored, currency)
  }
}

/**
 * Fills in `amountFormatted` when the leg reports only the raw `amount`.
 * @param {object} amount - an amount object ({ currency, amount, amountFormatted, amountUsd })
 * @returns {object|undefined} the same amount with `amountFormatted` set
 */
const toV2Amount = (amount) => {
  if (!amount || amount.amountFormatted) {
    return amount
  }

  const decimals = amount.currency?.decimals

  if (!amount.amount || decimals === undefined || decimals === null) {
    return amount
  }

  return {
    ...amount,
    amountFormatted: BigNumber(amount.amount).shiftedBy(-Number(decimals)).toFixed()
  }
}

/**
 * One request in the shape the app reads.
 * @param {object} request - one item of the `requests` array
 * @returns {object} the same request with `requestId` and `data.metadata` filled in
 */
const normalizeRequestToV2 = (request) => {
  if (!request) {
    return request
  }

  const actual = request.data?.route?.actual
  // A cross-chain fill reports the destination leg; a same-chain swap has only the origin one.
  const currencyOut = actual?.destination?.outputCurrency || actual?.origin?.outputCurrency

  return {
    ...request,
    requestId: request.requestId || request.id,
    data: {
      ...request.data,
      metadata: request.data?.metadata || {
        currencyIn: toV2Amount(actual?.origin?.inputCurrency),
        currencyOut: toV2Amount(currencyOut)
      }
    }
  }
}

async function formatFees (fees, srcChainId, currencyIn) {
  const result = {}
  const priceCurrencyIn = BigNumber(currencyIn.amountUsd).dividedBy(currencyIn.amountFormatted).toFixed()

  Object.entries(fees).forEach(async ([key, item]) => {
    // Skip native gas fees
    if (key === 'gas' || key === 'relayerGas' || key === 'relayerService' || key === 'subsidized') return

    let symbol = item.currency?.symbol

    let amount = BigNumber(item.amountFormatted || 0)

    if (!symbol || amount.isZero()) return

    if (key === 'app' || key === 'relayer') {
      if (currencyIn?.currency.symbol?.toLowerCase() !== item.currency?.symbol.toLowerCase()) {
        if (isAddress(currencyIn?.currency?.address) && currencyIn?.currency?.address !== NULL_ADDRESS) {
          symbol = await AllChainServices.getTokenSymbol(srcChainId, currencyIn?.currency?.address)
        }
        symbol = symbol || currencyIn?.currency?.symbol

        amount = BigNumber(item.amountUsd).dividedBy(priceCurrencyIn)
        result[symbol] = BigNumber(result[symbol] || 0).plus(amount || 0).toFixed()
        return
      }
    }

    result[symbol] = BigNumber(result[symbol] || 0).plus(amount || 0).toFixed()
  })

  return result
}

/**
 * Relay.link adapter implementation
 * Relay provides integrated approval handling in the quote
 */
export default class RelayAdapter extends BaseSwapService {
  constructor (config) {
    super(config)
    this.apiBaseUrl = config.apiBaseUrl || Config.RELAY_API
    this.apiKey = config.apiKey
  }

  getSettingAffiliate = async (chainId) => {
    // Prefer Redux cache (populated by useGetSettingExchange) to avoid repeated API calls on each getQuote.
    const dataLocal = ReduxService.getReduxDataByKey(REDUX_KEY.settingExchangeRedux)

    if (dataLocal) {
      const current = dataLocal?.[PLATFORM_EXCHANGE.relay]
      return {
        affiliateFeePercent: current?.affiliateFeePercentCustom?.[chainId] || current?.affiliateFeePercent || 0,
        affiliateFeeRecipient: current?.affiliateRecipientCustom?.[chainId] || dataLocal?.affiliateRecipientDefault || AFFILIATE_FEE_RECIPIENT
      }
    }

    // Fallback: Redux not yet populated — fetch API once.
    try {
      const params = {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json'
        }
      }
      const res = await fetch(`${Config.EXCHANGE_API}/admin/setting?configs=others`, params)
      const responJson = await res.json()
      const settings = responJson?.others?.keyringV2
      if (settings) {
        const current = settings?.[PLATFORM_EXCHANGE.relay]
        return {
          affiliateFeePercent: current?.affiliateFeePercentCustom?.[chainId] || current?.affiliateFeePercent || 0,
          affiliateFeeRecipient: current?.affiliateRecipientCustom?.[chainId] || settings?.affiliateRecipientDefault || AFFILIATE_FEE_RECIPIENT
        }
      }
    } catch (e) {
      return {
        affiliateFeePercent: AFFILIATE_FEE_PERENT,
        affiliateFeeRecipient: AFFILIATE_FEE_RECIPIENT
      }
    }
  }

  getProviderName () {
    return 'Relay'
  }

  hasIntegratedApproval () {
    return true // Relay includes approval in quote transaction
  }

  /**
   * Get quote for swap/bridge via Relay
   * Relay API Reference: https://docs.relay.link/references/api
   */
  async getQuote (params) {
    const {
      srcChainId,
      srcTokenAddress,
      srcTokenAmount,
      dstChainId,
      dstTokenAddress,
      recipientAddress,
      senderAddress,
      slippage,
      tradeType = 'EXACT_INPUT'
    } = params

    try {
      let isHasAffiliate = false
      const { affiliateFeePercent, affiliateFeeRecipient } = await this.getSettingAffiliate(srcChainId)
      this.affiliateFeeRecipient = affiliateFeeRecipient
      this.affiliateFeePercent = affiliateFeePercent

      if (Number(this.affiliateFeePercent?.toString() || '0') > 0) {
        isHasAffiliate = true
      }

      // Relay uses the same endpoint for same-chain and cross-chain
      const quoteParams = {
        user: senderAddress,
        originChainId: convertChainId(srcChainId),
        destinationChainId: convertChainId(dstChainId),
        originCurrency: srcTokenAddress,
        destinationCurrency: dstTokenAddress,
        amount: srcTokenAmount,
        recipient: recipientAddress || senderAddress,
        referrer: REFERRER_KEY, // this is a any referrer text or domain string
        tradeType,
        appFees: isHasAffiliate ? [{
          recipient: this.affiliateFeeRecipient || AFFILIATE_FEE_RECIPIENT,
          fee: Math.floor(this.affiliateFeePercent * 100) || AFFILIATE_FEE_PERENT
        }] : []
      }

      // Add slippage if provided (in basis points: 1% = 100)
      if (slippage) {
        quoteParams.slippageTolerance = Math.floor(slippage * 100).toString()
      }

      // The API key is added by `_makeRelayRequest`
      const res = await this._makeRelayRequest('/quote/v3', quoteParams, {}, 'POST')

      // An error comes back as `errorCode` + `message`.
      if (!res || res.errorCode || res.error) {
        return {
          success: false,
          error: res?.errorCode || res?.error || 'Unknown error',
          errorMessage: res?.message || 'Failed to fetch quote from Relay'
        }
      }

      // Reshape the answer so everything below reads one format.
      res.steps = normalizeStepsToV2(res.steps, res.requestId)
      res.fees = normalizeFeesToV2(res)

      // Find approve and swap/deposit steps
      const approveStep = res.steps?.findLast(step => step.id === 'approve') ?? null

      const swapStep = res.steps?.find(step => step.id === 'swap' || step.id === 'deposit')

      // Extract transaction data from swap/deposit step
      const swapTxData = swapStep?.items?.[0]?.data

      // Check if this is a Solana transaction (has instructions array)
      const isSolanaTransaction = swapTxData?.instructions && Array.isArray(swapTxData.instructions)

      // totalFee = gas + relayer + app - subsidized
      const totalFee = BigNumber(res.fees?.gas?.amountFormatted || 0)
        .plus(res.fees?.relayer?.amountFormatted || 0)
        .plus(res.fees?.app?.amountFormatted || 0)
        .minus(res.fees?.subsidized?.amountFormatted || 0)
        .toFixed()

      // Map to format compatible with existing code
      return {
        provider: PLATFORM_EXCHANGE.relay,
        success: true,

        // Keep original Relay format
        steps: res.steps,
        fees: res.fees,
        details: res.details,

        // Map to deBridge-compatible format for backward compatibility
        tx: swapTxData ? (isSolanaTransaction ? {
          // For Solana: pass through instructions and lookup tables
          data: {
            instructions: swapTxData.instructions,
            addressLookupTableAddresses: swapTxData.addressLookupTableAddresses || []
          },
          chainId: swapTxData.chainId
        } : {
          // For EVM: standard transaction format
          from: swapTxData.from,
          to: swapTxData.to,
          data: swapTxData.data,
          value: swapTxData.value,
          chainId: swapTxData.chainId,
          maxFeePerGas: swapTxData.maxFeePerGas,
          maxPriorityFeePerGas: swapTxData.maxPriorityFeePerGas,
          gas: swapTxData.gas
        }) : null,

        estimation: {
          srcChainTokenIn: {
            address: res.details?.currencyIn?.currency?.address,
            symbol: res.details?.currencyIn?.currency?.symbol,
            decimals: res.details?.currencyIn?.currency?.decimals,
            amount: res.details?.currencyIn?.amount,
            // USD value straight from the quote — authoritative, avoids mismatched
            // per-token price sources on the client.
            amountUsd: res.details?.currencyIn?.amountUsd
          },
          dstChainTokenOut: {
            address: res.details?.currencyOut?.currency?.address,
            symbol: res.details?.currencyOut?.currency?.symbol,
            decimals: res.details?.currencyOut?.currency?.decimals,
            amount: res.details?.currencyOut?.amount,
            minAmount: res.details?.currencyOut?.minimumAmount,
            amountUsd: res.details?.currencyOut?.amountUsd
          }
        },

        // Additional fields
        tokenIn: {
          address: res.details?.currencyIn?.currency?.address,
          symbol: res.details?.currencyIn?.currency?.symbol,
          decimals: res.details?.currencyIn?.currency?.decimals,
          amount: res.details?.currencyIn?.amount
        },
        tokenOut: {
          address: res.details?.currencyOut?.currency?.address,
          symbol: res.details?.currencyOut?.currency?.symbol,
          decimals: res.details?.currencyOut?.currency?.decimals,
          amount: res.details?.currencyOut?.amount,
          minAmount: res.details?.currencyOut?.minimumAmount
        },

        // Approval data
        approveStep: approveStep,
        hasApprovalStep: !!approveStep,

        isCrossChain: srcChainId !== dstChainId,
        srcChainId,
        dstChainId,
        totalFee,

        // Keep raw response for advanced usage
        rawResponse: {
          ...res,
          requestId: swapStep.requestId
        },
        feeResponseQuote: await formatFees(res.fees, srcChainId, res.details?.currencyIn)
      }
    } catch (error) {
      // console.log('RelayAdapter getQuote error:', error)
      return {
        success: false,
        error: error,
        errorMessage: error.message || 'Failed to fetch quote'
      }
    }
  }

  /**
   * Check if approval is needed
   * For Relay, check if quote has approval step
   */
  async checkApproval (params) {
    const { quoteData } = params

    try {
      if (!quoteData) {
        return {
          isNeeded: false,
          error: 'Invalid quote data'
        }
      }

      // Check if quote has approval step
      const hasApprovalStep = quoteData.hasApprovalStep || false
      const approveStep = quoteData.approveStep

      if (hasApprovalStep && approveStep) {
        const approvalTxData = approveStep.items?.[0]?.data

        return {
          isNeeded: true,
          integrated: true, // Relay has integrated approval
          approvalData: approvalTxData,
          approvalStep: approveStep,
          contractAddress: approvalTxData?.to,
          message: 'Approval step is included in quote, will be executed first'
        }
      }

      return {
        isNeeded: false,
        integrated: true,
        message: 'No approval needed or already approved'
      }
    } catch (error) {
      // console.log('RelayAdapter checkApproval error:', error)
      return {
        isNeeded: false,
        error: error.message
      }
    }
  }

  /**
   * Execute swap/bridge transaction
   * For Relay, execute all steps in the quote
   */
  async executeSwap (params) {
    const {
      quoteData
    } = params

    try {
      if (!quoteData || !quoteData.steps) {
        return {
          success: false,
          error: 'Invalid quote data'
        }
      }

      // Relay execution logic will be implemented in the confirmation popup
      // This method provides the transaction steps
      return {
        success: true,
        provider: 'relay',
        steps: quoteData.steps,
        fees: quoteData.fees,
        details: quoteData.details,
        estimation: quoteData.estimation
      }
    } catch (error) {
      // console.log('RelayAdapter executeSwap error:', error)
      return {
        success: false,
        error: error.message
      }
    }
  }

  /**
   * Track transaction status
   * Relay tracking endpoint: GET /intents/status/v3?requestId=<requestId>
   */
  async trackTransaction (params) {
    const { requestIdOrTxHash } = params

    try {
      const requestId = requestIdOrTxHash

      // Relay tracking endpoint
      const res = await this._makeRelayRequest('/intents/status/v3', {
        requestId: requestId
      }, {}, 'GET')

      // Map Relay status to standard status
      let mappedStatus = 'PENDING'
      if (res.status === 'success' || res.status === 'refund' || res.status === 'refunded') {
        mappedStatus = 'COMPLETED'
      } else if (res.status === 'waiting' || res.status === 'pending' || res.status === 'depositing' || res.status === 'submitted') {
        mappedStatus = 'PENDING'
      } else if (res.status === 'failure' || res.status === 'expired') {
        mappedStatus = 'FAILED'
      }

      return {
        success: true,
        status: mappedStatus
      }
    } catch (error) {
      // console.log('RelayAdapter trackTransaction error:', error)
      return {
        success: false,
        error: error.message,
        status: 'ERROR'
      }
    }
  }

  /**
   * Helper method to make Relay API requests
   */
  async _makeRelayRequest (endpoint, params, headers = {}, method = 'POST') {
    const url = `${this.apiBaseUrl}${endpoint}`

    // Relay authenticates with the integrator API key.
    const authHeaders = this.apiKey ? { 'x-api-key': this.apiKey } : {}

    const options = {
      method: method,
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
        ...headers
      }
    }

    // Add body for POST requests
    if (method === 'POST' && params) {
      options.body = JSON.stringify(params)
    } else if (method === 'GET' && params) {
      // Build query string for GET requests
      const queryString = Object.keys(params)
        .map(key => `${encodeURIComponent(key)}=${encodeURIComponent(params[key])}`)
        .join('&')
      const fullUrl = `${url}?${queryString}`

      const response = await fetch(fullUrl, options)
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(errorData.message || `HTTP ${response.status}`)
      }
      return response.json()
    }

    const response = await fetch(url, options)

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      throw new Error(errorData.message || `HTTP ${response.status}`)
    }

    return response.json()
  }

  /**
   * Execute a single transaction step from Relay quote
   */
  async executeStep (stepData) {
    try {
      // This will be called from the confirmation popup
      // to execute each step in the Relay quote
      return {
        success: true,
        stepData
      }
    } catch (error) {
      // console.log('RelayAdapter executeStep error:', error)
      return {
        success: false,
        error: error.message
      }
    }
  }

  async indexingTransactions (requestId, chainId, hash, rawTransaction = {}) {
    try {
      const rawTxFormat = {
        ...rawTransaction,
        txHash: hash
      }

      delete rawTxFormat.noEstimateGas

      await Promise.allSettled([
        this._makeRelayRequest('/transactions/index', {
          chainId: `${chainId}`,
          txHash: hash
        }, {}, 'POST'),
        this._makeRelayRequest('/transactions/single', {
          requestId: requestId,
          chainId: `${chainId}`,
          referrer: REFERRER_KEY,
          tx: JSON.stringify(rawTxFormat)
        }, {}, 'POST')
      ])
    } catch (error) {
      // Silent catch
    }
  }

  async getInfoDetailTx (params, maxRequestAgain = 3, requestAgainStatus = 30) {
    try {
      const pollInterval = 1500

      const requestId = params?.requestId || params?.id
      const chainId = params?.chainId
      const hash = params?.hash
      const rawTransactionApi = params?.rawTransactionApi

      // Optional callback (`params.isCancelled`) so the caller can abort the poll the
      // moment the UI that owns it is gone (e.g. drawer closed). Checked before every
      // request and during every sleep, so the loop stops almost immediately.
      const isCancelled = params?.isCancelled
      const isPollCancelled = () => typeof isCancelled === 'function' && isCancelled()

      // indexing transaction when first call
      if (maxRequestAgain === 3 && requestAgainStatus === 30) {
        await this.indexingTransactions(requestId, chainId, hash, rawTransactionApi)
      }

      // Tracking transaction status when it is pending: 1 minutes
      if (requestId && requestAgainStatus > 0) {
        let requestAgain = requestAgainStatus
        let trackResult = await this.trackTransaction({ requestIdOrTxHash: requestId })
        let status = trackResult?.status

        while (status === 'PENDING' && requestAgain > 0) {
          if (isPollCancelled()) {
            return { data: null, status: 'CANCELLED' }
          }
          // sleep 2s when request again is small
          if (!await this.sleepCancellable(pollInterval + 500, isCancelled)) {
            return { data: null, status: 'CANCELLED' }
          }
          trackResult = await this.trackTransaction({ requestIdOrTxHash: requestId })
          status = trackResult?.status
          requestAgain--
        }

        if (status === 'FAILED') {
          return { data: null, status: 'FAILED' }
        }
      }

      if (!await this.sleepCancellable(pollInterval, isCancelled)) {
        return { data: null, status: 'CANCELLED' }
      }

      // Look the request up by its deposit tx hash.
      const res = await this._makeRelayRequest('/requests/v3', { depositTxHash: hash }, {}, 'GET')
      let data = res?.requests || null

      if (!data || (Array.isArray(data) && data.length === 0)) {
        if (maxRequestAgain >= 0) {
          if (!await this.sleepCancellable(pollInterval, isCancelled)) {
            return { data: null, status: 'CANCELLED' }
          }
          return this.getInfoDetailTx(params, maxRequestAgain - 1, 0)
        }
        return { data: null, status: 'COMPLETED' }
      }

      if (Array.isArray(data) && data.length > 0) {
        data = data[0]
      }

      data = normalizeRequestToV2(data)

      return {
        data,
        status: 'COMPLETED'
      }
    } catch (error) {
      return {
        error: error.message,
        status: 'FAILED'
      }
    }
  }
}
