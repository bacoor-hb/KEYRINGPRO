import React, { useMemo } from 'react'
import { useSelector } from 'react-redux'
import ChainSelectorDropdown from 'frontend/Components/UI/ChainSelectorDropdown'
import { LIST_DEFAULT_CHAIN_ID } from 'common/constants/chain'
import { useKeyringOneChainIds, useKeyringOneChains, useKeyringOneOrders } from 'frontend/Hooks/useKeyringOneTrading'

// Same order as the app's other chain filters (buildChainItems): built-in chains in
// LIST_DEFAULT_CHAIN_ID order, then the user's other active chains in their order. Chains
// not active in the app go last, in the order KEYRING ONE returns them (stable sort).
const DEFAULT_CHAIN_ORDER = LIST_DEFAULT_CHAIN_ID.map(Number)

/**
 * Header chain filter of the limit order list: "All" + every chain KEYRING ONE trades on
 * (shown with no orders too) and the chains the orders are on — whether the app knows the
 * chain or not (name / icon: useKeyringOneChains).
 * @param {string} address - account whose orders are listed
 * @param {?number} selectedChainId - null = all chains
 * @param {(chainId: ?number) => void} onSelectChain
 */
const ChainFilter = ({ address, selectedChainId, onSelectChain }) => {
  const activeEvmChainIdsRedux = useSelector((state) => state.activeEvmChainIdsRedux)
  const { data: keyringOneChainIds } = useKeyringOneChainIds()
  const { data: orders } = useKeyringOneOrders(address)

  const chainIds = useMemo(() => {
    const appOrder = [...new Set([...DEFAULT_CHAIN_ORDER, ...(activeEvmChainIdsRedux || []).map(Number)])]
    const chainRank = (chainId) => {
      const index = appOrder.indexOf(chainId)
      return index === -1 ? appOrder.length : index
    }
    const ids = new Set([
      ...(keyringOneChainIds || []),
      ...(orders || []).map((order) => Number(order.chainId))
    ])
    return [...ids]
      .filter(Boolean)
      .sort((a, b) => chainRank(a) - chainRank(b))
  }, [keyringOneChainIds, orders, activeEvmChainIdsRedux])
  const chains = useKeyringOneChains(chainIds)

  if (chainIds.length === 0) return null

  return (
    <ChainSelectorDropdown
      isUseHeader
      showAll
      data={chains}
      previewFromData
      selectedChainId={selectedChainId}
      onSelectChain={onSelectChain}
    />
  )
}

export default ChainFilter
