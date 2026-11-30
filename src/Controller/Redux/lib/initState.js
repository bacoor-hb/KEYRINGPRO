import { CURRENCY_DATA } from 'common/constants/app'
import { SUPPORTED_BLOCKCHAIN_DATA } from 'common/constants/chain'

var initState = {
  objInit: {},
  nullInit: null,
  localeInit: 'en',
  currencyInit: CURRENCY_DATA.USD.code,
  numberInit: 0,
  stringInit: '',
  flag: true,
  arrInit: [],
  // Optimistic: assume online until NetInfo's first event proves otherwise, so
  // offline UI (e.g. TokenList dimmed balance + noInternet icon) doesn't flash on
  // cold start before the first connectivity event lands.
  internetInit: true,
  // Polymarket geoblock check for the current IP (common/polymarketGeoblock).
  // status: 'idle' | 'checking' | 'success' | 'failed'. Anything but a
  // 'success' with blocked === false reads as blocked (fail-closed).
  predictionGeoblockInit: {
    status: 'idle',
    blocked: true,
    country: '',
    region: '',
    attempt: 0,
    checkedAt: null
  },
  boolFalseInit: false,
  boolTrueInit: true,
  coinPriceInit: {
    tusdRate: 0,
    ethRate: 0,
    rateTomo: 0,
    rateBnb: 0,
    rateHt: 0
  },
  gasPriceSlideValue: 1,
  fiatRate: 1,

  blockchainList: SUPPORTED_BLOCKCHAIN_DATA,

  canShowAppRatingInit: {
    canShow: false,
    alreadyShow: false
  },
  // Device location/region consent. `asked` gates the one-time first-launch
  // prompt; `granted` records the user's choice (so we can refresh on later
  // launches); `country` is the ISO 3166-1 alpha-2 code ('' when declined or
  // unknown).
  userLocationInit: {
    asked: false,
    granted: false,
    country: ''
  },
  lengthNumber: 0,
  initPlayerName: 'Player',
  // AI Search UI chat history, keyed by lowercased wallet address:
  // { [address]: Message[] }. Persisted via the store's AsyncStorage layer.
  aiSearchHistory: {},
  addressRegisteredLiquidity: [],
  addressDeletedLiquidity: {},
  // EIP-7702 delegations the user acknowledged in the Caution drawer ("I
  // understood") — PERSISTED. Snapshot of the delegations seen at that moment:
  // { [lowercased_address]: { [chainId]: delegateAddress } }
  // A chain / delegate not in the snapshot shows the caution again.
  account7702Acknowledged: {},
  // Last known liquidity data per registered address:
  // { [addressKey]: { pools: [], tokensDetail: [], coinPool: {} } }
  // Rehydrated from AsyncStorage before the first render (see App.hydrateReduxFromStorage),
  // so the Liquidity screen reopens showing the previous data instead of a loader.
  liquidityData: {},

  // KEYRING ONE status + orders, keyed `${env}:${address}` (see common/keyringOneCache).
  keyringOneCache: {},

  // Migration flags for app version updates
  migrationFlags: {
    tokenKeyToContractFormatV1: false,
    accountListV2Migrated: false
  },

  activeEvmChainIds: [],

  // Minutes of background-time before auto-locking the vault.
  // -1 = never, 0 = lock immediately on background.
  autoLockMinutes: 60,

  // v2 token list — keyed by lowercase EVM account address, holds the flat
  // per-account token list + pre-computed totals. EVM-only.
  // Shape:
  // {
  //   [address]: {
  //     tokens: [{
  //       chainId,
  //       contractAddress,
  //       symbol,
  //       decimals,
  //       isCustom,
  //       isHidden,        // effective flag the UI reads
  //       hiddenByUser,    // boolean|undefined — the user's explicit choice
  //       autoHidden,      // auto verdict of the last fetch (no price / unlisted)
  //       balance,
  //       balanceFormatted,
  //       priceUSD,
  //       valueUSD,
  //       priceChange24hPct,
  //       metaKey
  //     }],
  //     // metaKey → the user's hide choice, kept at ACCOUNT level so it outlives
  //     // the token objects (chain toggled off, balance drained to 0).
  //     userHiddenKeys: { [metaKey]: boolean },
  //     totalUSD: number,
  //     lastSyncedAt: number
  //   }
  // }
  accountTokenList: {},

  // EIP-7702 delegation per account — persisted in AsyncStorage (debounced,
  // `isLoading` stripped) so a cold start shows the last result until the new
  // check lands; an account is fully checked once per app launch, when first shown; a
  // chain enabled later is checked on its own, a disabled chain is removed.
  // Filled by checkAccount7702OnShow (src/Services/Account7702)
  // for the accounts the user opens.
  // {
  //   [lowercased_address]: {
  //     chains: { [chainId]: delegateAddress }, // chains where the address IS 7702-delegated
  //     checkedChainIds: number[], // chains the last refresh attempted
  //     failedChainIds: number[],  // chains whose getCode failed (unknown, not "not delegated")
  //     isLoading: boolean,
  //     lastSyncedAt: number       // epoch ms the last refresh settled
  //   }
  // }
  account7702: {},

  activeAccount: {
    account: {}, // account current when to user selected an Account
    indexAccount: 0, // index of account current in accountListRedux
    chainIdScreen: {}, // chain id current when to user selected an page,
    accountsUsing: [] // list accounts of user opening to use
  },

  // Persisted exchange/bridge settings (chainSupport + bridgeProvider + affiliate config).
  // Written by useGetSettingExchange after each background fetch so the UI can paint
  // instantly on cold start instead of showing a loading spinner.
  settingExchangeInit: null

}

export default initState
