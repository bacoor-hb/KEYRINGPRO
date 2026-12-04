// WalletConnect push `tag` of a dApp request (wc_sessionRequest). FCM data values are strings.
export const WC_SESSION_REQUEST_TAG = '1108'

// JSON-RPC method of a dApp request, inside the decrypted push.
export const WC_SESSION_REQUEST_METHOD = 'wc_sessionRequest'

export const WC_GET_CAPABILITIES_METHOD = 'wallet_getCapabilities'

// EIP-5792: answered with Method Not Found (the wallet does not implement send/status calls).
export const WC_UNSUPPORTED_EIP5792_METHODS = [
  'wallet_sendCalls',
  'wallet_getCallsStatus',
  'wallet_showCallsStatus'
]

// Requests the app answers by itself, with no screen for the user.
export const WC_AUTO_ANSWERED_METHODS = [
  WC_GET_CAPABILITIES_METHOD,
  ...WC_UNSUPPORTED_EIP5792_METHODS
]
