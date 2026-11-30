import React, { useMemo } from 'react'
import { zeroAddress } from 'viem'
import PoolList from '../PoolList'
import useGetMultisigPositions from 'frontend/Hooks/useMultisigLiquidity'
import useFetchMulticallDetailToken from 'frontend/Hooks/useFetchMulticallDetailToken'

// V4 pools can hold native ETH directly, as currency address 0x0. The token API answers
// that address with a row whose `address` is '' and `symbol` is lowercase ('eth'), so
// PoolList's address match would miss it (no icon) and the pair would read "eth/USDC".
// Give the native row the zero address and an upper-case ticker so it matches and reads
// like the other tokens.
const withNativeTokenRow = (tokens = []) => tokens.map((token) => (
  token?.address
    ? token
    : { ...token, address: zeroAddress, symbolOnchain: token?.symbolOnchain || token?.symbol?.toUpperCase() }
))

// Pool list for an address registered through the multisig flow. Owns its own data
// (multisig backend positions) and reuses the legacy PoolList for rendering — the
// positions are already normalized to the legacy field names. There's no coin-pool
// check in this flow, so no coin-pool list is passed.
const MultisigPoolList = ({ _this, listAddressRegisted, arrayAddressDeleted }) => {
  const { data: listLiquidityPool = [], isLoading: isLoadingPositions, refetch } = useGetMultisigPositions(listAddressRegisted)
  // Token icons + on-chain symbols, keyed per address like the legacy list.
  const { data: rawTokensDetail, isLoading: isLoadingTokensDetail } = useFetchMulticallDetailToken(listLiquidityPool, listAddressRegisted)
  const listTokensDetail = useMemo(() => withNativeTokenRow(rawTokensDetail), [rawTokensDetail])

  return (
    <PoolList
      _this={_this}
      isLoading={isLoadingPositions || isLoadingTokensDetail}
      listLiquidityPool={listLiquidityPool}
      listTokensDetail={listTokensDetail}
      dataListAddressCoinPoolChecked={[]}
      arrayAddressDeleted={arrayAddressDeleted}
      onRefresh={refetch}
      onOpenDetail={_this.handleOpenMultisigDetail}
      footerLabel='Uniswap V4'
    />
  )
}

export default MultisigPoolList
