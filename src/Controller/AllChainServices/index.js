import {
  convertWeiToBalance,
  convertBalanceToWei,
  generateDataToken,
  scientificToDecimal,
  isValidContract
} from 'common/function'
import { ethers } from 'ethers'
import BigNumber from 'bignumber.js'
import { LIST_ADDRESS_CONTRACT_POSITION_LIQUIDITY_POOL_UNISWAP, LIST_ADDRESS_CONTRACT_POSITION_LIQUIDITY_POOL_PANCAKESWAP, LIST_ADDRESS_CONTRACT_POSITION_MANAGER_UNISWAP_V4, typeLiquidityPool, CONTRACT_L1_GAS_PRICE_ORACLE } from 'common/constants/chain'
import { numberToHex, encodeFunctionData, decodeFunctionData, erc20Abi } from 'viem'

import ViemWeb3 from 'src/Web3/ViemWeb3'
import { privateKeyToAccount } from 'viem/accounts'

// OP-Stack GasPriceOracle predeploy — same address on every rollup built on the
// stack. See AllChainServices.hasL1DataFee.
// const L1_GAS_PRICE_ORACLE = '0x420000000000000000000000000000000000000F'
// chainId -> whether that predeploy exists. Module-level so the probe survives
// screen remounts; see hasL1DataFee for why only definitive answers land here.
const L1_DATA_FEE_CHAINS = new Map()

// Intrinsic gas charged per EIP-7702 authorization (PER_EMPTY_ACCOUNT_COST).
// Only used to pad the fallback estimate when the RPC can't estimate a type-4 tx.
const EIP7702_GAS_PER_AUTHORIZATION = 25000

// Upper-bound stand-ins for the fields of a transaction that is not built yet,
// used only to size the payload handed to getL1Fee. Rounded up so the estimate
// errs on the high side by a few bytes, never below the real transaction.
const L1_FEE_SIZING_PLACEHOLDER = {
  nonce: 0xffffffff,
  gasPrice: '0xe8d4a51000', // 1000 gwei
  gasLimit: '0xffffff',
  nativeValue: '0xd3c21bcecceda1000000' // 1e24 wei
}
// A well-formed dummy signature: r and s are full 32 bytes (no leading zeros to
// be trimmed by RLP) and s is in the low half of the curve order, which ethers
// requires.
const L1_FEE_SIZING_SIGNATURE = {
  r: '0x' + 'ff'.repeat(32),
  s: '0x' + '7f'.repeat(32)
}

/**
 * Where to setting all function which can used by all chain
 */
export default class AllChainServices {
  static async getBalanceByChain (chainTypeOrChainId, address, isFormatBalance = true) {
    try {
      const balanceRaw = await ViemWeb3.getPublicClient(chainTypeOrChainId).getBalance({ address })
      const balance = balanceRaw != null ? balanceRaw.toString() : '0'
      return isFormatBalance ? scientificToDecimal(convertWeiToBalance(balance)) : balance
    } catch (error) {
      return 0
    }
  }

  static async signTypedData (privateKey, message) {
    try {
      const ethWallet = new ethers.Wallet(privateKey)

      if (ethWallet) {
        const formatMessage = JSON.parse(message)

        const { domain, types, message: data } = formatMessage
        delete types.EIP712Domain

        const signedData = await ethWallet._signTypedData(domain, types, data)
        return signedData
      } else {
        return ''
      }
    } catch (e) {
      return ''
    }
  }

  static async signPersionalMessage (privateKey, message) {
    try {
      const ethWallet = new ethers.Wallet(privateKey)
      if (ethWallet) {
        const signature = await ethWallet.signMessage(
          ethers.utils.isHexString(message) ? ethers.utils.arrayify(message) : message
        )
        return signature
      } else {
        return ''
      }
    } catch (e) {
      return ''
    }
  }

  static async signTransaction (privateKey, payload, isWaitDone = false, chainId, isNeedSignTxOnly = false) {
    return new Promise(async (resolve, reject) => {
      try {
        const generateTxs = {
          to: payload.to,
          nonce: payload.nonce,
          gasLimit: payload.gasLimit,
          gasPrice: payload.gasPrice,
          data: payload.data
        }

        if (payload.chainId) {
          generateTxs.chainId = payload.chainId
        }

        if (payload.value) {
          generateTxs.valueNoConvert = payload.value
        }

        if (payload.percent) {
          generateTxs.percent = payload.percent
        }

        if (payload?.authorizationList) {
          generateTxs.authorizationList = payload.authorizationList
        }

        this.postBaseSendTxsForWalletConnect(chainId, privateKey, [generateTxs], false, null, null, isNeedSignTxOnly).then((result) => {
          resolve(result[0])
        }).catch(err => {
          reject(err)
        })
      } catch (error) {
        reject(error)
      }
    })
  }

  static async estimateGasTxs (chainIdOrChainType, rawTransaction) {
    //  Priority: estimateGas when to have gasPrice > estimateGas when to not have gasPrice
    try {
      // option1: estimateGas when to have gasPrice
      const client = ViemWeb3.getPublicClient(chainIdOrChainType)

      // Normalize the raw tx (from + hex value/gasPrice) into the client's shape
      // (account + BigInt value/gasPrice). Callers may omit value/gasPrice — e.g.
      // gas is estimated WITHOUT gasPrice on purpose (see postBaseSendTxs) so the
      // node doesn't prepay gas and shrink the simulated balance.
      const { to, from, data, value, gasPrice } = rawTransaction || {}
      const params = {}
      if (to) params.to = to
      if (data) params.data = data
      if (from) params.account = from
      if (value != null && value !== '') params.value = BigInt(value)
      if (gasPrice != null) params.gasPrice = BigInt(gasPrice)

      const gas = await client.estimateGas(params)

      // Return a Number so BigNumber(...).multipliedBy(gas) works
      // (BigNumber can't multiply by a BigInt).
      return Number(gas)
    } catch (err) {
      try {
        // option2: estimateGas when to not have gasPrice
        const client = ViemWeb3.getPublicClient(chainIdOrChainType)

        // Normalize the raw tx (from + hex value/gasPrice) into the client's shape
        // (account + BigInt value/gasPrice). Callers may omit value/gasPrice — e.g.
        // gas is estimated WITHOUT gasPrice on purpose (see postBaseSendTxs) so the
        // node doesn't prepay gas and shrink the simulated balance.
        const { to, from, data, value } = rawTransaction || {}
        const params = {}
        if (to) params.to = to
        if (data) params.data = data
        if (from) params.account = from
        if (value != null && value !== '') params.value = BigInt(value)

        const gas = await client.estimateGas(params)
        // Return a Number so BigNumber(...).multipliedBy(gas) works
        // (BigNumber can't multiply by a BigInt).
        return Number(gas)
      } catch (error) {
        // The 0 return tells the caller nothing about WHY (revert vs unreachable
        // RPC vs a malformed param), so log the real reason in dev — every
        // "this transaction cannot be completed" traces back to here.
        if (__DEV__) console.log('[estimateGasTxs] failed', { chainIdOrChainType, rawTransaction, message: err?.shortMessage || err?.message, err })
        return 0
      }
    }
  }

  static async postBaseSendTxsForWalletConnect (chainTypeOrChainId, privateKey, arrSend, isWaitDone, callback, isNeedConvertBanlanceToWei = false, isNeedSignTxOnly = false) {
    return new Promise(async (resolve, reject) => {
      const ethWallet = new ethers.Wallet(privateKey)

      const promise = arrSend.map(async (item, index) => {
        return new Promise(async (resolve, reject) => {
          try {
            const { authorizationList, to, data, value, valueNoConvert, nonce, gasPrice, gasLimit, percent } = item

            let gasPriceCustom
            const nonceFinal = await this.getTransactionCount(chainTypeOrChainId, ethWallet.address)

            if (!gasPrice) {
              gasPriceCustom = await this.getGasPrice(chainTypeOrChainId)
              gasPriceCustom = `0x${gasPriceCustom.toString(16)}`
            }

            const rawTransaction = {
              nonce: nonceFinal >= 0 ? `0x${nonceFinal.toString(16)}` : nonce,
              to,
              from: ethWallet.address,
              gasPrice: gasPrice || gasPriceCustom,
              data
            }

            if (percent) {
              rawTransaction.gasPrice = new BigNumber(rawTransaction.gasPrice * percent).decimalPlaces(0, 1)
              rawTransaction.gasPrice = '0x' + (rawTransaction.gasPrice).toString(16)
            }

            if (value) {
              if (isNeedConvertBanlanceToWei) {
                rawTransaction.value = convertBalanceToWei(value)
              } else {
                rawTransaction.value = numberToHex(BigInt(valueNoConvert || convertBalanceToWei(value)))
              }
            } else if (valueNoConvert) {
              rawTransaction.value = valueNoConvert
            }

            const hasAuthorizationList = Array.isArray(authorizationList) && authorizationList.length > 0

            if (gasLimit) {
              rawTransaction.gasLimit = gasLimit
            } else if (!hasAuthorizationList) {
              const gasLimitResult = await this.estimateGasTxs(chainTypeOrChainId, rawTransaction)
              rawTransaction.gasLimit = '0x' + gasLimitResult.toString(16)
            }

            rawTransaction.chainId = Number(chainTypeOrChainId)

            delete rawTransaction.from

            // EIP-7702 (type-4) txs carry an authorizationList that ethers v5
            // can't serialize -> sign those with viem; everything else stays on ethers.
            const signedTransaction = hasAuthorizationList
              ? await this.signEip7702Transaction(chainTypeOrChainId, privateKey, rawTransaction, authorizationList)
              : await ethWallet.signTransaction(rawTransaction)

            if (isNeedSignTxOnly) {
              callback && callback(signedTransaction)
              resolve(signedTransaction)
              return
            }

            // Use new retry mechanism
            this.sendSignedTransactionWithRetry(chainTypeOrChainId, signedTransaction, isWaitDone, callback)
              .then(result => resolve(result))
              .catch(err => reject(err))
          } catch (error) {
            reject(error)
          }
        })
      })

      Promise.all(promise).then(result => {
        resolve(result)
      }).catch(err => {
        reject(err)
      })
    })
  }

  // Sign an EIP-7702 (type-4) tx with viem. `rawTransaction` is the ethers-shaped
  // tx built by postBaseSendTxsForWalletConnect (hex nonce/gasPrice/gasLimit/value).
  // The dApp's authorizationList is used as given; only the tx itself is signed
  // here. If no gasLimit was given, gas is estimated WITH the authorizations.
  static async signEip7702Transaction (chainId, privateKey, rawTransaction, authorizationList) {
    const account = privateKeyToAccount(privateKey?.startsWith('0x') ? privateKey : `0x${privateKey}`)
    const txNonce = Number(rawTransaction.nonce)

    const signedAuthorizationList = authorizationList

    const { to, data, value, gasPrice, gasLimit } = rawTransaction
    // Type-4 txs only take EIP-1559 fees. maxFee = maxPriority = the gas price the
    // user approved, so the effective price matches the legacy path.
    const feePerGas = BigInt(gasPrice)

    let gas = gasLimit ? BigInt(gasLimit) : undefined
    if (!gas) {
      try {
        const client = ViemWeb3.getPublicClient(chainId)
        const params = { account: account.address, authorizationList: signedAuthorizationList }
        if (to) params.to = to
        if (data) params.data = data
        if (value != null && value !== '') params.value = BigInt(value)
        gas = await client.estimateGas(params)
      } catch (err) {
        if (__DEV__) console.log('[signEip7702Transaction] estimateGas failed', { chainId, message: err?.shortMessage || err?.message })
        // Fallback: estimate without the authorizations + their intrinsic cost.
        const gasWithoutAuth = await this.estimateGasTxs(chainId, { to, data, value, from: account.address })
        gas = BigInt(gasWithoutAuth) + BigInt(EIP7702_GAS_PER_AUTHORIZATION * signedAuthorizationList.length)
      }
    }

    const tx = {
      type: 'eip7702',
      chainId: Number(chainId),
      nonce: txNonce,
      to,
      gas,
      maxFeePerGas: feePerGas,
      maxPriorityFeePerGas: feePerGas,
      authorizationList: signedAuthorizationList
    }
    if (data) tx.data = data
    if (value != null && value !== '') tx.value = BigInt(value)

    // Signing only — account7702Redux is NOT touched here. The caller marks the
    // account once the tx is really broadcast (see the WalletConnect RequestCard):
    // a signature that is never sent (eth_signTransaction, a failed broadcast)
    // must not make the app believe the account became 7702.
    return account.signTransaction(tx)
  }

  static async getTokenDecimal (chain, contractAddress) {
    try {
      const decimals = await ViemWeb3.readContract(chain, {
        address: contractAddress,
        abi: [{ inputs: [], name: 'decimals', outputs: [{ type: 'uint8' }], stateMutability: 'view', type: 'function' }],
        functionName: 'decimals'
      })
      return decimals != null ? decimals.toString() : ''
    } catch (error) {
      return ''
    }
  }

  static async getTokenSymbol (chain, contractAddress) {
    try {
      const symbol = await ViemWeb3.readContract(chain, {
        address: contractAddress,
        abi: [{ inputs: [], name: 'symbol', outputs: [{ type: 'string' }], stateMutability: 'view', type: 'function' }],
        functionName: 'symbol'
      })
      return symbol ?? ''
    } catch (error) {
      return ''
    }
  }

  static async getTokenName (chain, contractAddress) {
    try {
      const name = await ViemWeb3.readContract(chain, {
        address: contractAddress,
        abi: [{ inputs: [], name: 'name', outputs: [{ type: 'string' }], stateMutability: 'view', type: 'function' }],
        functionName: 'name'
      })
      return name ?? ''
    } catch (error) {
      return ''
    }
  }

  static async getTokenDecimalByChain (chainTypeOrChainId, contractAddress) {
    try {
      const decimals = await ViemWeb3.readContract(chainTypeOrChainId, {
        address: contractAddress,
        abi: [{ inputs: [], name: 'decimals', outputs: [{ type: 'uint8' }], stateMutability: 'view', type: 'function' }],
        functionName: 'decimals'
      })
      return decimals != null ? Number(decimals) : 18
    } catch (error) {
      return 18
    }
  }

  /*
  For contract just need decimal and address only *Only in send token*
  */
  //
  static async sendEthTokenTxs (chainTypeOrChainId, payload, privateKey, callback) {
    return new Promise(async (resolve, reject) => {
      try {
        const isSendToken = payload.contractAddress

        const generateTxs = {
          to: payload.contractAddress || payload.toAddress,
          gasPrice: payload.gasPrice,
          data: '0x'
        }

        // sending erc20 token
        if (isSendToken) {
          const amountConvert = convertBalanceToWei(payload.amount, payload.tokenDecimal)
          generateTxs.data = generateDataToken(amountConvert, payload.toAddress)
        } else {
          generateTxs.value = payload.amount
        }

        if (payload.percentGas) {
          generateTxs.percent = (payload.percentGas / 100)
        }

        // Optional: the caller's own gas limit, used as a FLOOR below (see
        // postBaseSendTxs). Callers that size an amount against a fee — "send max"
        // — must pass the limit they subtracted, or the limit charged here can be
        // the larger of the two and the node rejects the transaction.
        if (payload.gasLimit) {
          generateTxs.gasLimit = payload.gasLimit
        }

        this.postBaseSendTxs(chainTypeOrChainId, privateKey, [generateTxs], false, callback).then((result) => {
          resolve(result[0])
        }).catch(err => {
          reject(err)
        })
      } catch (error) {
        reject(error)
      }
    })
  }

  static async getGasPrice (chain, percent = 1.1) {
    try {
      const gasPrice = await ViemWeb3.getPublicClient(chain).getGasPrice()
      // viem returns a BigInt; keep the math in BigNumber (bigint * number throws)
      return new BigNumber(gasPrice.toString()).multipliedBy(percent).decimalPlaces(0, 1)
    } catch (err) {
      return 0
    }
  }

  static async getTransactionCount (chain, userAddress) {
    try {
      // viem returns a number for the nonce (blockTag defaults to 'latest')
      return await ViemWeb3.getPublicClient(chain).getTransactionCount({ address: userAddress })
    } catch (_error) {
      return -1
    }
  }

  static async getChainId (chainTypeOrChainId) {
    try {
      // viem returns a number chainId, which ethers accepts when signing
      return await ViemWeb3.getPublicClient(chainTypeOrChainId).getChainId()
    } catch (err) {
      return 0
    }
  }

  // Encode ERC20 transfer(recipient, 0) calldata. Pure ABI encoding — no RPC
  // (used only to size a tx for gas / L1-fee estimation). First arg kept for
  // call-site compatibility; not needed for encoding.
  static generateDataTx (chainTypeOrChainId, contractAddress, addressFrom) {
    try {
      return encodeFunctionData({
        abi: [
          {
            name: 'transfer',
            type: 'function',
            stateMutability: 'nonpayable',
            inputs: [
              { name: 'recipient', type: 'address' },
              { name: 'value', type: 'uint256' }
            ],
            outputs: [{ name: '', type: 'bool' }]
          }
        ],
        functionName: 'transfer',
        args: [addressFrom, 0n]
      })
    } catch (e) {
      return null
    }
  }

  static async checkAllowance (chain, coinContract, owner, spender) {
    try {
      const allowance = await ViemWeb3.readContract(chain, {
        address: coinContract,
        abi: [{ constant: true, inputs: [{ name: 'owner', type: 'address' }, { name: 'spender', type: 'address' }], name: 'allowance', outputs: [{ name: '', type: 'uint256' }], stateMutability: 'view', type: 'function' }],
        functionName: 'allowance',
        args: [owner, spender]
      })
      return allowance != null ? allowance.toString() : 0
    } catch (err) {
      return 0
    }
  }

  static async checkIsNeedApproveToken (chain, userAddress, tokenAddress, contractAddress, amount, tokenDecimals = 18) {
    const allowance = await this.checkAllowance(chain, tokenAddress, userAddress, contractAddress)
    return Number(allowance) < Number(convertBalanceToWei(amount, tokenDecimals))
  }

  static async approveTokenForSwap (chainId, privateKey, rawTransaction) {
    const { args } = decodeFunctionData({ abi: erc20Abi, data: rawTransaction.data })
    const spender = args[0]
    const allowance = await this.checkAllowance(chainId, rawTransaction.to, rawTransaction.from, spender)

    let simulateSuccess = false

    // check amount allowance
    if (BigInt(allowance) === 0n) {
      simulateSuccess = true
    } else {
      try {
        const client = ViemWeb3.getPublicClient(chainId)
        // Use `call` instead of `simulateContract` to skip viem's native
        // balance / gas preflight checks (simulateContract fails even when the
        // user actually has enough native balance). `call` only validates the
        // contract execution itself.
        await client.call({
          to: rawTransaction.to,
          data: rawTransaction.data,
          account: rawTransaction.from,
          from: rawTransaction.from
        })
        simulateSuccess = true
      } catch (error) {
        simulateSuccess = false
      }
    }

    // reset approve token
    // Docs: https://github.com/ethereum/EIPs/issues/20#issuecomment-263524729
    if (!simulateSuccess) {
      const resetData = encodeFunctionData({
        abi: erc20Abi,
        functionName: 'approve',
        args: [spender, 0n]
      })

      const resetTx = {
        ...rawTransaction,
        data: resetData
      }

      await this.postBaseSendTxs(chainId, privateKey, [resetTx], true)
    }

    return this.postBaseSendTxsForSwap(chainId, privateKey, rawTransaction)
  }

  static async postBaseSendTxsForSwap (chainId, privateKey, rawTransaction) {
    // return ViemWeb3.sendTransaction(chainId, privateKey, rawTransaction)
    const result = await this.postBaseSendTxs(chainId, privateKey, [rawTransaction], true, rawTransaction?.callback)

    return result[0]
  }

  static async sendSignedTransactionWithRetry (chain, signedTransaction, isWaitDone, callback) {
    // Broadcast an already-signed raw tx. The public client's fallback() transport
    // stops on deterministic tx rejections (insufficient funds, nonce too low, ...)
    // instead of failing over to another RPC and re-broadcasting; only genuine
    // network errors fall over (see shouldStopFailover in ViemWeb3).
    const client = ViemWeb3.getPublicClient(chain)

    const hash = await client.sendRawTransaction({ serializedTransaction: signedTransaction })

    if (!isWaitDone) {
      callback && callback(hash)
      return hash
    }

    const receipt = await client.waitForTransactionReceipt({ hash })
    callback && callback(receipt.transactionHash)
    return receipt.transactionHash
  }

  static async postBaseSendTxs (chainTypeOrChainId, privateKey, arrSend, isWaitDone, callback, isNeedConvertBanlanceToWei = false) {
    return new Promise(async (resolve, reject) => {
      const ethWallet = new ethers.Wallet(privateKey)

      const nonce = await this.getTransactionCount(chainTypeOrChainId, ethWallet.address)
      const promise = arrSend.map(async (item, index) => {
        return new Promise(async (resolve, reject) => {
          try {
            const { to, data, value, percent, valueNoConvert, gasPrice, gasLimit } = item

            const gasPriceFinal = gasPrice || await this.getGasPrice(chainTypeOrChainId)

            const rawTransaction = {
              nonce: nonce + index,
              to,
              from: ethWallet.address,
              gasPrice: gasPriceFinal,
              data
            }

            if (percent) {
              rawTransaction.gasPrice = new BigNumber(rawTransaction.gasPrice * percent).decimalPlaces(0, 1)
            }

            // Normalize gasPrice to a hex string so ethers can serialize it when
            // signing. getGasPrice / the percent bump produce a bignumber.js
            // instance, which ethers can't hexlify. Gas is estimated on a copy of
            // the tx, so normalize the shared rawTransaction explicitly here. Pass
            // through values that are already 0x-hex.
            if (rawTransaction.gasPrice != null &&
              !(typeof rawTransaction.gasPrice === 'string' && rawTransaction.gasPrice.startsWith('0x'))) {
              rawTransaction.gasPrice = numberToHex(BigInt(new BigNumber(rawTransaction.gasPrice).toFixed(0)))
            }

            if (value || valueNoConvert) {
              if (isNeedConvertBanlanceToWei) {
                rawTransaction.value = convertBalanceToWei(value)
              } else {
                rawTransaction.value = numberToHex(BigInt(valueNoConvert || convertBalanceToWei(value)))
              }
            }

            // eth_estimateGas without a `gas` field makes the node use the block
            // gas limit and PREPAY gas (= gasLimit × gasPrice) from the sender
            // BEFORE simulating the value transfer. On strict nodes (e.g. Celo)
            // that prepayment isn't recapped to the balance first, so block-limit ×
            // gasPrice can swallow almost the whole balance, leaving ~0 for the
            // actual transfer → reverts "transfer value exceeded balance of sender"
            // even for a tiny value. Estimating WITHOUT gasPrice makes the
            // prepayment 0, so the transfer simulates against the full balance. Gas
            // used is independent of gasPrice; we still sign/broadcast with it.
            const estimateTx = { ...rawTransaction }
            // delete estimateTx.gasPrice

            this.estimateGasTxs(chainTypeOrChainId, estimateTx).then(async (estimatedGasLimit) => {
              // Take whichever limit is HIGHER — the node's estimate or the one the
              // caller passed in. Never below the estimate, or the transaction
              // reverts out of gas; never below the caller's, or the fee charged
              // exceeds the fee its amount was sized against and the node rejects
              // the whole thing ("insufficient funds for gas * price + value").
              // This also covers estimateGasTxs resolving to 0 on failure, which
              // used to sign a transaction with a gas limit of 0x0.
              const gasLimitFinal = BigNumber.maximum(estimatedGasLimit || 0, gasLimit || 0)
              rawTransaction.gasLimit = numberToHex(BigInt(gasLimitFinal.toFixed(0)))

              rawTransaction.chainId = await this.getChainId(chainTypeOrChainId)

              // delete rawTransaction.chainId
              // delete rawTransaction.from

              const signedTransaction = await ethWallet.signTransaction(rawTransaction)

              // Use new retry mechanism
              this.sendSignedTransactionWithRetry(chainTypeOrChainId, signedTransaction, isWaitDone, callback)
                .then(result => resolve(result))
                .catch(err => reject(err))
            }).catch((err) => {
              reject(err)
            })
          } catch (error) {
            reject(error)
          }
        })
      })

      Promise.all(promise).then(result => {
        resolve(result)
      }).catch(err => {
        reject(err)
      })
    })
  }

  static async getTokenBalanceByChain (chainTypeOrChainId, contractAddress, address, decimalToken, isFormatBalance = true) {
    try {
      const balanceRaw = await ViemWeb3.readContract(chainTypeOrChainId, {
        address: contractAddress,
        abi: [{ constant: true, inputs: [{ name: '_owner', type: 'address' }], name: 'balanceOf', outputs: [{ name: 'balance', type: 'uint256' }], stateMutability: 'view', type: 'function' }],
        functionName: 'balanceOf',
        args: [address]
      })
      const balance = balanceRaw != null ? balanceRaw.toString() : '0'

      if (!isFormatBalance) return balance

      const tokenDecimal = decimalToken || await this.getTokenDecimalByChain(chainTypeOrChainId, contractAddress)
      return scientificToDecimal(convertWeiToBalance(balance, tokenDecimal))
    } catch (error) {
      return 0
    }
  }

  static async getTokenOfOwnerByInitByChain (chainTypeOrChainId, contractAddress, address, index = 0) {
    try {
      const tokenId = await ViemWeb3.readContract(chainTypeOrChainId, {
        address: contractAddress,
        abi: [{ inputs: [{ internalType: 'address', name: 'owner', type: 'address' }, { internalType: 'uint256', name: 'index', type: 'uint256' }], name: 'tokenOfOwnerByIndex', outputs: [{ internalType: 'uint256', name: '', type: 'uint256' }], stateMutability: 'view', type: 'function' }],
        functionName: 'tokenOfOwnerByIndex',
        args: [address, BigInt(index)]
      })
      return tokenId != null ? tokenId.toString() : 0
    } catch (error) {
      return 0
    }
  }

  static async getTokenBalanceOfPositionByChain (chainTypeOrChainId, contractAddress, address) {
    try {
      const balance = await ViemWeb3.readContract(chainTypeOrChainId, {
        address: contractAddress,
        abi: [{ inputs: [{ internalType: 'address', name: 'owner', type: 'address' }], name: 'balanceOf', outputs: [{ internalType: 'uint256', name: '', type: 'uint256' }], stateMutability: 'view', type: 'function' }],
        functionName: 'balanceOf',
        args: [address]
      })
      return balance != null ? balance.toString() : 0
    } catch (error) {
      return 0
    }
  }

  static async getPositionsByChain (chainTypeOrChainId, contractAddress, tokenId) {
    return new Promise(async (resolve, reject) => {
      try {
        const minABI = [
          {
            inputs: [
              {
                internalType: 'uint256',
                name: 'tokenId',
                type: 'uint256'
              }
            ],
            name: 'positions',
            outputs: [
              {
                internalType: 'uint96',
                name: 'nonce',
                type: 'uint96'
              },
              {
                internalType: 'address',
                name: 'operator',
                type: 'address'
              },
              {
                internalType: 'address',
                name: 'token0',
                type: 'address'
              },
              {
                internalType: 'address',
                name: 'token1',
                type: 'address'
              },
              {
                internalType: 'uint24',
                name: 'fee',
                type: 'uint24'
              },
              {
                internalType: 'int24',
                name: 'tickLower',
                type: 'int24'
              },
              {
                internalType: 'int24',
                name: 'tickUpper',
                type: 'int24'
              },
              {
                internalType: 'uint128',
                name: 'liquidity',
                type: 'uint128'
              },
              {
                internalType: 'uint256',
                name: 'feeGrowthInside0LastX128',
                type: 'uint256'
              },
              {
                internalType: 'uint256',
                name: 'feeGrowthInside1LastX128',
                type: 'uint256'
              },
              {
                internalType: 'uint128',
                name: 'tokensOwed0',
                type: 'uint128'
              },
              {
                internalType: 'uint128',
                name: 'tokensOwed1',
                type: 'uint128'
              }
            ],
            stateMutability: 'view',
            type: 'function'
          }
        ]
        const r = await ViemWeb3.readContract(chainTypeOrChainId, {
          address: contractAddress,
          abi: minABI,
          functionName: 'positions',
          args: [BigInt(tokenId)]
        })

        // Multi-output results come back as an array; map them into a named
        // struct (callers read fields like `.liquidity`). Numeric fields are
        // stringified so callers receive string values.
        resolve({
          nonce: r[0]?.toString(),
          operator: r[1],
          token0: r[2],
          token1: r[3],
          fee: r[4]?.toString(),
          tickLower: r[5]?.toString(),
          tickUpper: r[6]?.toString(),
          liquidity: r[7]?.toString(),
          feeGrowthInside0LastX128: r[8]?.toString(),
          feeGrowthInside1LastX128: r[9]?.toString(),
          tokensOwed0: r[10]?.toString(),
          tokensOwed1: r[11]?.toString()
        })
      } catch (error) {
        resolve(0)
      }
    })
  }

  static async checkIsContractERC20 (chainTypeOrChainId, contractAddress) {
    const minAbi = [{
      inputs: [
        {
          internalType: 'bytes4',
          name: 'interfaceId',
          type: 'bytes4'
        }
      ],
      name: 'supportsInterface',
      outputs: [
        {
          internalType: 'bool',
          name: '',
          type: 'bool'
        }
      ],
      stateMutability: 'view',
      type: 'function'
    }]

    try {
      const isContract = await isValidContract(chainTypeOrChainId, contractAddress)
      if (!isContract) return false

      const chainId = chainTypeOrChainId
      try {
        // ERC721 (0x80ac58cd) or ERC1155 (0xd9b67a26) → not an ERC20
        const isERC721 = await ViemWeb3.readContract(chainId, { address: contractAddress, abi: minAbi, functionName: 'supportsInterface', args: ['0x80ac58cd'] })
        if (isERC721) return false
        const isERC1155 = await ViemWeb3.readContract(chainId, { address: contractAddress, abi: minAbi, functionName: 'supportsInterface', args: ['0xd9b67a26'] })
        if (isERC1155) return false
        return true
      } catch (e) {
        // supportsInterface reverts on plain ERC20s → fall back to decimals()
        const decimals = await AllChainServices.getTokenDecimalByChain(chainTypeOrChainId, contractAddress)
        return decimals >= 0
      }
    } catch (err) {
      return false
    }
  }

  /**
   * Does this chain charge an L1 data fee on top of L2 execution?
   *
   * True on every OP-Stack rollup — they all predeploy the same GasPriceOracle
   * at a fixed address — and false everywhere else, so the contract's bytecode
   * IS the test. Deliberately not a hard-coded chain list: the list was the bug
   * (only chainId 10 was ever charged the L1 fee, while Base, Ink, Katana and
   * the rest quietly went unpriced), and a new rollup added to the app would
   * have to be remembered here to avoid repeating it.
   *
   * The answer is cached per chain because a predeploy never appears or
   * disappears, and this sits on a 30s fee-refresh loop. Only a DEFINITIVE
   * answer is cached: an RPC failure returns false without caching, so a
   * transient outage can't permanently mark a rollup as fee-free.
   *
   * @param {number|string} chainId
   * @returns {Promise<boolean>}
   */
  static async hasL1DataFee (chainId) {
    const key = Number(chainId)
    if (L1_DATA_FEE_CHAINS.has(key)) return L1_DATA_FEE_CHAINS.get(key)
    try {
      const l1GasPriceOracleContract = CONTRACT_L1_GAS_PRICE_ORACLE[chainId] || CONTRACT_L1_GAS_PRICE_ORACLE.ALL
      const code = await ViemWeb3.getPublicClient(chainId).getCode({ address: l1GasPriceOracleContract })

      const has = !!code && code !== '0x'
      L1_DATA_FEE_CHAINS.set(key, has)
      return has
    } catch (error) {
      return false
    }
  }

  /**
   * Serialize a transaction at the size it will have once filled in and signed,
   * for pricing its L1 data fee before it exists.
   *
   * Some rollups (Scroll) charge the L1 fee in proportion to the raw byte length
   * of the signed transaction, so a bare `{ to, data }` payload — no nonce, gas,
   * value, chainId or signature — prices it at roughly a quarter of the real fee.
   * OP-Stack oracles apply a minimum transaction size and are unaffected either way.
   *
   * Falls back to the bare payload if the sized one cannot be built, so this can
   * never make the estimate fail where it used to succeed.
   *
   * @param {{ to: string, data?: string }} rawTx
   * @param {number|string} chainId
   * @param {boolean} isMainToken - native transfer (carries a value) vs token call
   * @returns {string} serialized transaction hex
   */
  static serializeForL1FeeSizing (rawTx, chainId, isMainToken) {
    try {
      const id = Number(chainId)
      if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Invalid chainId')
      return ethers.utils.serializeTransaction(
        {
          ...rawTx,
          nonce: L1_FEE_SIZING_PLACEHOLDER.nonce,
          gasPrice: L1_FEE_SIZING_PLACEHOLDER.gasPrice,
          gasLimit: L1_FEE_SIZING_PLACEHOLDER.gasLimit,
          value: isMainToken ? L1_FEE_SIZING_PLACEHOLDER.nativeValue : undefined,
          chainId: id
        },
        { ...L1_FEE_SIZING_SIGNATURE, v: id * 2 + 35 }
      )
    } catch (error) {
      return ethers.utils.serializeTransaction(rawTx)
    }
  }

  static async estimateL1DataFee (isMainToken, targetChainType, userAddress, tokenAddress, serializeTransactionCustom = null) {
    const gasPriceOracleContract = CONTRACT_L1_GAS_PRICE_ORACLE[targetChainType] || CONTRACT_L1_GAS_PRICE_ORACLE.ALL

    try {
      let rawTransactionForEstimateGas
      if (isMainToken) {
        rawTransactionForEstimateGas = {
          to: userAddress
        }
      } else {
        const dataTx = await AllChainServices.generateDataTx(targetChainType, tokenAddress, userAddress)
        rawTransactionForEstimateGas = {
          to: tokenAddress,
          data: dataTx
        }
      }
      const txDataSize = serializeTransactionCustom ?? AllChainServices.serializeForL1FeeSizing(rawTransactionForEstimateGas, targetChainType, isMainToken)

      const value = await ViemWeb3.readContract(targetChainType, {
        address: gasPriceOracleContract,
        abi: [{ inputs: [{ internalType: 'bytes', name: '_data', type: 'bytes' }], name: 'getL1Fee', outputs: [{ internalType: 'uint256', name: '', type: 'uint256' }], stateMutability: 'view', type: 'function' }],
        functionName: 'getL1Fee',
        args: [txDataSize]
      })
      return value != null ? value.toString() : 0
    } catch (error) {
      return 0
    }
  }

  static async getTickSpacing (chain, contractAddress) {
    try {
      const tickSpacing = await ViemWeb3.readContract(chain, {
        address: contractAddress,
        abi: [{ inputs: [], name: 'tickSpacing', outputs: [{ internalType: 'int24', name: '', type: 'int24' }], stateMutability: 'view', type: 'function' }],
        functionName: 'tickSpacing'
      })
      return tickSpacing != null ? tickSpacing.toString() : ''
    } catch (error) {
      return ''
    }
  }

  // Reads the on-chain NFT name for a Uniswap/Pancake V3 position by calling
  // tokenURI(tokenId) on the position-manager contract and decoding its
  // data:application/json;base64 payload. The name is the exact string the NFT
  // renders, e.g. "Uniswap - 0.3% - VIRTUAL/WETH - 2270.2<>3413.8". Returns '' on
  // any failure (unsupported chain, RPC error, unexpected URI shape).
  // protocol 'v4' reads the Uniswap V4 PositionManager instead — same tokenURI and name
  // format, except a hook pool's fee can read "Dynamic" instead of a percentage.
  static async getPositionNftName (chainId, tokenId, type = typeLiquidityPool.uniswap, protocol) {
    try {
      if (chainId == null || tokenId == null) return ''
      let addressMap = LIST_ADDRESS_CONTRACT_POSITION_LIQUIDITY_POOL_UNISWAP
      if (protocol === 'v4') {
        addressMap = LIST_ADDRESS_CONTRACT_POSITION_MANAGER_UNISWAP_V4
      } else if (type === typeLiquidityPool.pancakeswap) {
        addressMap = LIST_ADDRESS_CONTRACT_POSITION_LIQUIDITY_POOL_PANCAKESWAP
      }
      const positionManager = addressMap[Number(chainId)]
      if (!positionManager) return ''

      const uri = await ViemWeb3.readContract(chainId, {
        address: positionManager,
        abi: [{ inputs: [{ internalType: 'uint256', name: 'tokenId', type: 'uint256' }], name: 'tokenURI', outputs: [{ internalType: 'string', name: '', type: 'string' }], stateMutability: 'view', type: 'function' }],
        functionName: 'tokenURI',
        args: [BigInt(tokenId)]
      })
      if (!uri) return ''

      const base64Marker = 'base64,'
      const idx = uri.indexOf(base64Marker)
      if (idx === -1) return ''
      const jsonStr = Buffer.from(uri.slice(idx + base64Marker.length), 'base64').toString('utf-8')
      const meta = JSON.parse(jsonStr)
      return meta?.name || ''
    } catch (error) {
      return ''
    }
  }
}
