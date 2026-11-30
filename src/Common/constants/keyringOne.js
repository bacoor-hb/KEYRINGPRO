// KEYRING ONE (web trading) ↔ KEYRING PRO integration constants.

// `data.type` of a push sent by the KEYRING ONE backend.
export const KEYRING_ONE_PUSH_TYPE = {
  TRADE: 'keyring_one_trade'
}

export const KEYRING_ONE_ORDER_STATUS = {
  PLACED: 'placed',
  FILLED: 'filled'
}

// Function selector of `withdraw(uint232 orderId, address to)`, the transaction the KEYRING ONE
// web sends to withdraw a filled order.
export const KEYRING_ONE_WITHDRAW_SELECTOR = '0xa23c0c34'

export const KEYRING_ONE_ORDER_SIDE = {
  SELL: 'sell',
  BUY: 'buy'
}

// SIWE statement of the "Connect KEYRING ONE trading" sign request (must match exactly).
export const KEYRING_ONE_CONNECT_STATEMENT = 'Connect KEYRING ONE trading to receive trade execution notifications.'

// SIWE domain of the production web. Test web hosts come from `KEYRING_ONE_DEV_WEB_HOSTS`
// (see common/keyringOneEnv).
export const KEYRING_ONE_DOMAINS = ['one.keyring.app']

// JSON-RPC error sent back to the web when the push registration fails after signing.
// Must differ from the "user rejected" error so the web shows "try again", not "denied".
export const KEYRING_ONE_REGISTER_FAILED_MESSAGE = 'Notification registration failed'

// JSON-RPC error sent back when Connect comes from the web of the other environment
// (developer mode on + production web, or off + test web). Nothing is signed.
export const KEYRING_ONE_WRONG_ENV_MESSAGE = 'KEYRING PRO is set to another KEYRING ONE environment'

// Quote token (USD stablecoin) of the trading pairs, by chain. The other token of a
// pool is the base: "Sell WETH" / "Buy WETH", priced in USD.
export const KEYRING_ONE_QUOTE_TOKENS = {
  1: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
  10: '0x0b2c639c533813f4aa9d7837caf62653d097ff85',
  56: '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d',
  130: '0x078d782b760474a361dda0af3839290b0ef57ad6',
  4663: '0x5fc5360d0400a0fd4f2af552add042d716f1d168',
  5042: '0x3600000000000000000000000000000000000000',
  8453: '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913',
  42161: '0xaf88d065e77c8cc2239327c5edb3a432268e5831'
}

// Fallback when neither token is the chain's quote address (test pools use test tokens).
export const KEYRING_ONE_QUOTE_SYMBOLS = ['USDC', 'USDG', 'USDT']

// Registration of an address as returned by `GET /firebase/validate` (`data`),
// checked with this device's push token.
export const KEYRING_ONE_DEVICE_STATUS = {
  // The address is not registered on any device.
  ADDRESS_NOT_FOUND: 'ADDRESS_NOT_FOUND',
  // The address is registered with this token → this device gets the notifications.
  TOKEN_ACTIVE: 'TOKEN_ACTIVE',
  // The address is registered, but not with this token (another device).
  TOKEN_INACTIVE: 'TOKEN_INACTIVE'
}

// Order status as returned by `GET /limit-orders`.
export const KEYRING_ONE_API_ORDER_STATUS = {
  PLACE: 'PLACE',
  FILL: 'FILL',
  CANCEL: 'CANCEL',
  WITHDRAW: 'WITHDRAW'
}
