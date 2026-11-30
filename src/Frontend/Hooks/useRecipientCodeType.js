import { useQuery } from 'react-query'
import { useSelector } from 'react-redux'
import { getAddressCode, isEip7702DelegatedCode, isValidEVMAddressFormat } from 'common/function'
import { REACT_QUERY_KEY } from 'common/constants/reactQuery'

// Classifies a send recipient from its bytecode on `chainId` (one getCode call,
// cached per address + chain):
// - isContract: a real contract (code that is NOT an EIP-7702 delegation)
// - is7702: an EOA delegated via EIP-7702 on this chain (still an EOA, so the
//   normal EOA checks — history, GoPlus — keep running for it)
//
// The wallet's own accounts are read too (to detect 7702) but are never reported as
// loading or as a contract, so their "in this wallet" status is never delayed. For
// them the stored 7702 check (account7702Redux) also counts, so the note can show
// before getCode resolves.
const useRecipientCodeType = (address, chainId, { isOwnAccount = false } = {}) => {
  const account7702Redux = useSelector((s) => s.account7702Redux)

  const { data: code, isLoading } = useQuery(
    [REACT_QUERY_KEY.getRecipientCode, address, chainId],
    () => getAddressCode(chainId, address),
    { enabled: isValidEVMAddressFormat(address) && !!chainId }
  )

  const isDelegated = !!code && isEip7702DelegatedCode(code)
  const isStored7702 = isOwnAccount && !!address && !!account7702Redux?.[address.toLowerCase()]?.chains?.[chainId]

  return {
    isContract: !isOwnAccount && !!code && code !== '0x' && !isDelegated,
    is7702: isDelegated || isStored7702,
    isLoading: !isOwnAccount && isLoading
  }
}

export default useRecipientCodeType
