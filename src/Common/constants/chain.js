import images from 'assets/Image'
import Keys from 'react-native-keys'
import Config from 'react-native-config'

// with layer 2 of certain chain. you shoud name it as full name of layer2 and the main token is also the main token of Layer1.
export const chainType = {
  tomo: 'tomo',
  ether: 'ether',
  btc: 'btc',
  bsc: 'bsc',
  one: 'one',
  heco: 'heco',
  matic: 'matic',
  avax: 'avax',
  fantom: 'fantom',
  optimism: 'optimism',
  arbitrum: 'arbitrum',
  solana: 'solana',
  okt: 'okt',
  base: 'base',
  linea: 'linea',
  unichain: 'unichain'
}

// List chain ids default
export const LIST_DEFAULT_CHAIN_ID = [1, 10, 56, 8453, 42161, 43114, 137, 130, 9745, 999, 988, 5000, 42220, 4326, 100, 747474, 143, 57073, 4217, 4663, 1329, 5042]

export const SUPPORTED_BLOCKCHAIN_DATA = {
  1: {
    nativeCurrency: { symbol: 'ETH' },
    linkScanHash: 'https://etherscan.io/tx/',
    linkScan: 'https://etherscan.io/address/',
    linkProvider: `https://${Config.SERVICE_QUICKNODE_ENDPOINT_NAME}.quiknode.pro/${Keys.secureFor('SERVICE_QUICKNODE_API_KEY')}`,
    chainId: 1,
    icon: images.UIV2.defaultChains[1],
    name: 'Ethereum',
    chain: 'ether',
    chainCoingecko: 'ethereum'
  },
  10: {
    nativeCurrency: { symbol: 'ETH' },
    linkScanHash: 'https://optimistic.etherscan.io/tx/',
    linkScan: 'https://optimistic.etherscan.io/address/',
    linkProvider: `https://${Config.SERVICE_QUICKNODE_ENDPOINT_NAME}.optimism.quiknode.pro/${Keys.secureFor('SERVICE_QUICKNODE_API_KEY')}`,
    chainId: 10,
    icon: images.UIV2.defaultChains[10],
    name: 'Optimism',
    chain: 'optimism',
    chainCoingecko: 'optimistic-ethereum'
  },
  56: {
    nativeCurrency: { symbol: 'BNB' },
    linkScanHash: 'https://bscscan.com/tx/',
    linkScan: 'https://bscscan.com/address/',
    linkProvider: `https://${Config.SERVICE_QUICKNODE_ENDPOINT_NAME}.bsc.quiknode.pro/${Keys.secureFor('SERVICE_QUICKNODE_API_KEY')}`,
    chainId: 56,
    icon: images.UIV2.defaultChains[56],
    name: 'Binance Smart Chain',
    chain: 'bsc',
    chainCoingecko: 'binance-smart-chain'
  },
  137: {
    nativeCurrency: { symbol: 'POL' },
    linkScanHash: 'https://polygonscan.com/tx/',
    linkScan: 'https://polygonscan.com/address/',
    linkProvider: `https://${Config.SERVICE_QUICKNODE_ENDPOINT_NAME}.matic.quiknode.pro/${Keys.secureFor('SERVICE_QUICKNODE_API_KEY')}`,
    chainId: 137,
    icon: images.UIV2.defaultChains[137],
    name: 'Polygon',
    chain: 'matic',
    chainCoingecko: 'polygon-pos'
  },
  42161: {
    nativeCurrency: { symbol: 'ETH' },
    linkScanHash: 'https://arbiscan.io/tx/',
    linkScan: 'https://explorer.arbitrum.io/address/',
    linkProvider: `https://${Config.SERVICE_QUICKNODE_ENDPOINT_NAME}.arbitrum-mainnet.quiknode.pro/${Keys.secureFor('SERVICE_QUICKNODE_API_KEY')}`,
    chainId: 42161,
    icon: images.UIV2.defaultChains[42161],
    name: 'Arbitrum',
    chain: 'arbitrum',
    chainCoingecko: 'arbitrum-one'
  },
  43114: {
    nativeCurrency: { symbol: 'AVAX' },
    linkScanHash: 'https://cchain.explorer.avax.network/tx/',
    linkScan: 'https://cchain.explorer.avax.network/address/',
    linkProvider: `https://${Config.SERVICE_QUICKNODE_ENDPOINT_NAME}.avalanche-mainnet.quiknode.pro/${Keys.secureFor('SERVICE_QUICKNODE_API_KEY')}/ext/bc/C/rpc`,
    chainId: 43114,
    icon: images.UIV2.defaultChains[43114],
    name: 'Avalanche',
    chain: 'avax',
    chainCoingecko: 'avalanche'
  },
  8453: {
    nativeCurrency: { symbol: 'ETH' },
    chainId: 8453,
    name: 'Base',
    chain: 'base',
    chainCoingecko: 'base',
    icon: images.UIV2.defaultChains[8453],
    linkProvider: `https://${Config.SERVICE_QUICKNODE_ENDPOINT_NAME}.base-mainnet.quiknode.pro/${Keys.secureFor('SERVICE_QUICKNODE_API_KEY')}`,
    linkScan: 'https://basescan.org/address/',
    linkScanHash: 'https://basescan.org/tx/'
  },
  130: {
    nativeCurrency: { symbol: 'ETH' },
    linkScanHash: 'https://uniscan.xyz/tx/',
    linkScan: 'https://uniscan.xyz/address/',
    linkProvider: `https://${Config.SERVICE_QUICKNODE_ENDPOINT_NAME}.unichain-mainnet.quiknode.pro/${Keys.secureFor('SERVICE_QUICKNODE_API_KEY')}`,
    chainId: 130,
    icon: images.UIV2.defaultChains[130],
    name: 'Unichain',
    chain: 'unichain',
    chainCoingecko: 'unichain'
  },
  9745: {
    nativeCurrency: { symbol: 'XPL' },
    linkScanHash: 'https://plasmascan.to/tx/',
    linkScan: 'https://plasmascan.to/address/',
    linkProvider: 'https://rpc.plasma.to',
    chainId: 9745,
    icon: images.UIV2.defaultChains[9745],
    name: 'Plasma',
    chain: 'plasma',
    chainCoingecko: 'plasma'
  },
  999: {
    nativeCurrency: { symbol: 'HYPE' },
    linkScanHash: 'https://hyperevmscan.io/tx/',
    linkScan: 'https://hyperevmscan.io/address/',
    linkProvider: 'https://rpc.hyperliquid.xyz/evm',
    chainId: 999,
    icon: images.UIV2.defaultChains[999],
    name: 'HyperEVM',
    chain: 'hyperevm',
    chainCoingecko: 'hyperevm'
  },
  988: {
    nativeCurrency: { symbol: 'USDT0' },
    linkScanHash: 'https://stablescan.xyz/tx/',
    linkScan: 'https://stablescan.xyz/address/',
    linkProvider: 'https://rpc.stable.xyz',
    chainId: 988,
    icon: images.UIV2.defaultChains[988],
    name: 'Stable',
    chain: 'stable',
    chainCoingecko: 'stable'
  },
  5000: {
    nativeCurrency: { symbol: 'MNT' },
    linkScanHash: 'https://mantlescan.xyz/tx/',
    linkScan: 'https://mantlescan.xyz/address/',
    linkProvider: 'https://rpc.mantle.xyz',
    chainId: 5000,
    icon: images.UIV2.defaultChains[5000],
    name: 'Mantle',
    chain: 'mantle',
    chainCoingecko: 'mantle'
  },
  42220: {
    nativeCurrency: { symbol: 'CELO' },
    linkScanHash: 'https://celoscan.io/tx/',
    linkScan: 'https://celoscan.io/address/',
    linkProvider: 'https://forno.celo.org',
    chainId: 42220,
    icon: images.UIV2.defaultChains[42220],
    name: 'Celo',
    chain: 'celo',
    chainCoingecko: 'celo'
  },
  4326: {
    nativeCurrency: { symbol: 'ETH' },
    linkScanHash: 'https://megaeth.blockscout.com/tx/',
    linkScan: 'https://megaeth.blockscout.com/address/',
    linkProvider: 'https://mainnet.megaeth.com/rpc',
    chainId: 4326,
    icon: images.UIV2.defaultChains[4326],
    name: 'MegaETH',
    chain: 'megaeth',
    chainCoingecko: 'megaeth'
  },
  100: {
    nativeCurrency: { symbol: 'xDAI' },
    linkScanHash: 'https://blockscout.com/xdai/mainnet/tx/',
    linkScan: 'https://blockscout.com/xdai/mainnet/address/',
    linkProvider: 'https://rpc.gnosischain.com',
    chainId: 100,
    icon: images.UIV2.defaultChains[100],
    name: 'Gnosis',
    chain: 'xdai',
    chainCoingecko: 'xdai'
  },
  747474: {
    nativeCurrency: { symbol: 'ETH' },
    linkScanHash: 'https://explorer.katanarpc.com/tx/',
    linkScan: 'https://explorer.katanarpc.com/address/',
    // Katana's own endpoint (same host family as the explorer above). NOT
    // rpc.katana.network: that one is a load-balancing proxy whose upstream
    // cannot see the sequencer's mempool, so a broadcast transaction reads back
    // as non-existent — eth_getTransactionByHash returns null and, far worse,
    // eth_getTransactionCount('pending') keeps returning the OLD nonce. The next
    // send then signs the same nonce again and the sequencer rejects it as
    // "replacement transaction underpriced", which is what made a perfectly
    // valid send look like it had vanished.
    linkProvider: 'https://rpc.katanarpc.com',
    chainId: 747474,
    icon: images.UIV2.defaultChains[747474],
    name: 'Katana',
    chain: 'katana'
  },
  143: {
    nativeCurrency: { symbol: 'MON' },
    linkScanHash: 'https://monadscan.com/tx/',
    linkScan: 'https://monadscan.com/address/',
    linkProvider: 'https://rpc.monad.xyz',
    chainId: 143,
    icon: images.UIV2.defaultChains[143],
    name: 'Monad',
    chain: 'monad',
    chainCoingecko: 'monad'
  },
  57073: {
    nativeCurrency: { symbol: 'ETH' },
    linkScanHash: 'https://explorer.inkonchain.com/tx/',
    linkScan: 'https://explorer.inkonchain.com/address/',
    linkProvider: 'https://rpc-gel.inkonchain.com',
    chainId: 57073,
    icon: images.UIV2.defaultChains[57073],
    name: 'INK',
    chain: 'ink',
    chainCoingecko: 'ink'
  },
  4217: {
    nativeCurrency: { symbol: 'USD' },
    // Tempo has NO native coin. `eth_getBalance` answers with a sentinel
    // (4242…42, 76 digits) instead of a balance, and gas is debited from an
    // ERC20 stablecoin the account already holds — pathUSD when present, any
    // other accepted stablecoin otherwise (observed on-chain: a transfer of
    // usdt0 whose fee was charged in pathUSD, and one charged in usdt0 for an
    // account holding only that). `gasPrice` is quoted in 18-decimal USD units,
    // so gasPrice * gas / 1e18 is ALREADY a USD amount and needs no price
    // lookup. Consumed via hasNativeTokenByChain (common/chain).
    hasNativeToken: false,
    // Tokens that may PAY the fee here. The spec allows only "TIP-20 tokens
    // whose currency is USD", so this is NOT every token on the chain: the
    // chain's EUR/GBP TIP-20s (eurau, gbpa) and its plain ERC20s (buidl, brsrv,
    // gtpathusdp) are excluded — a transfer of those falls back to pathUSD.
    // Consumed by isFeeTokenByChain; unknown tokens are simply not treated as
    // fee tokens, which costs a check, never a wrong one.
    feeTokens: [
      '0x20c0000000000000000000000000000000000000', // pathUSD (protocol default)
      '0x20c000000000000000000000b9537d11c60e8b50', // USDC.e
      '0x20c00000000000000000000014f22ca97301eb73' // USDT0
    ],
    linkScanHash: 'https://explore.tempo.xyz/tx/',
    linkScan: 'https://explore.tempo.xyz/address/',
    linkProvider: 'https://rpc.mainnet.tempo.xyz',
    chainId: 4217,
    icon: images.UIV2.defaultChains[4217],
    name: 'Tempo',
    chain: 'tempo',
    chainCoingecko: 'tempo'
  },
  4663: {
    nativeCurrency: { symbol: 'ETH' },
    linkScanHash: 'https://robinscan.io/tx/',
    linkScan: 'https://robinscan.io/address/',
    linkProvider: 'https://rpc.mainnet.chain.robinhood.com',
    chainId: 4663,
    icon: images.UIV2.defaultChains[4663],
    name: 'Robinhood',
    chain: 'robinhood',
    chainCoingecko: 'robinhood'
  },
  1329: {
    nativeCurrency: { symbol: 'SEI' },
    linkScanHash: 'https://seiscan.io/tx/',
    linkScan: 'https://seiscan.io/address/',
    linkProvider: 'https://evm-rpc.sei-apis.com',
    chainId: 1329,
    icon: images.UIV2.defaultChains[1329],
    name: 'Sei Network',
    chain: 'sei',
    chainCoingecko: 'sei-v2'
  },
  5042: {
    nativeCurrency: { symbol: 'USDC' },
    linkScanHash: 'https://explorer.arc.io/tx/',
    linkScan: 'https://explorer.arc.io/address/',
    linkProvider: 'https://rpc.mainnet.arc.io',
    chainId: 5042,
    icon: images.UIV2.defaultChains[5042],
    name: 'Arc',
    chain: 'arc',
    chainCoingecko: 'arc'
  }
}

// Built-in map (primary) — read the live map via getMoralisChains (common/balanceServiceChains),
// which adds the extra chains of the admin setting keyring_SUPPORTED_CHAINS_BY_SERVICE_MORALIS.
export const SUPPORTED_CHAINS_BY_SERVICE_MORALIS = {
  1: 'eth', // Ethereum Mainnet Mainnet |
  137: 'polygon', // Polygon Mainnet Mainnet |
  56: 'bsc', // Binance Smart Chain Mainnet Mainnet |
  42161: 'arbitrum', // Arbitrum Mainnet |
  8453: 'base', // Base Mainnet |
  10: 'optimism', // Optimism Mainnet |
  59144: 'linea', // Linea Mainnet |
  43114: 'avalanche', // Avalanche Mainnet |
  250: 'fantom', // Fantom Mainnet Mainnet |
  25: 'cronos', // Cronos Mainnet Mainnet |
  100: 'gnosis', // Gnosis Mainnet |
  88888: 'chiliz', // Chiliz Mainnet Mainnet |
  1284: 'moonbeam', // Moonbeam Mainnet |
  747: 'flow', // Flow Mainnet |
  2020: 'ronin', // Ronin Mainnet |
  1135: 'lisk', // Lisk Mainnet |
  369: 'pulse', // Pulsechain Mainnet |
  1329: 'sei', // Sei Mainnet |
  143: 'monad' // Monad Mainnet |
}

// Networks the Alchemy PORTFOLIO API (assets/tokens/by-address) accepts, keyed by
// chainId. Built-in map (primary) — read the live map via getAlchemyChains
// (common/balanceServiceChains), which adds the extra chains of the admin setting
// keyring_SUPPORTED_CHAINS_BY_SERVICE_ALCHEMY. The checks below apply to that setting too.
//
// Position in the routing (see balanceSourcesFor in Services/TokenListV2):
//   - chain ALSO in SUPPORTED_CHAINS_BY_SERVICE_MORALIS → Alchemy is the FALLBACK
//   - chain NOT in Moralis                              → Alchemy is the PRIMARY
//     source, replacing a per-token RPC scan with one API call.
//
// This is NOT the same set as ALCHEMY_ENDPOINT (common/constants/alchemy), which
// lists JSON-RPC NODE networks for the tx-history feature. The two are gated
// differently — measured on a live key: node URLs return 403 for any chain not
// enabled on the account, while the Portfolio API answers for every network
// regardless. So never derive one map from the other.
//
// EVERY entry below was verified against the live endpoint, on three axes,
// because a wrong slug here silently shows ANOTHER CHAIN'S balances:
//   1. the slug answers 200 (flow-, moonbeam- and sei-mainnet answer
//      `Unsupported network` despite Alchemy running nodes for them);
//   2. the chainId's name in the chain list matches the slug;
//   3. the chain's native symbol matches the Keyring token list's native entry —
//      the Alchemy path matches native BY SYMBOL, so a mismatch would bury the
//      user's native balance in the Hidden list.
//
// DELIBERATELY EXCLUDED — 16507. It is **Genesys Network** (native GSYS,
// gchainexplorer.genesys.network), and Alchemy's `gensyn-mainnet` is an unrelated
// project, so pointing one at the other would have priced this chain's wallet with
// another chain's balances. ALCHEMY_ENDPOINT (common/constants/alchemy) carried
// that bad mapping for the tx-history feature and has since dropped it too.
export const SUPPORTED_CHAINS_BY_SERVICE_ALCHEMY = {
  // Also served by Moralis → Alchemy is the fallback here.
  1: 'eth-mainnet',
  10: 'opt-mainnet',
  56: 'bnb-mainnet',
  100: 'gnosis-mainnet',
  137: 'polygon-mainnet',
  143: 'monad-mainnet',
  2020: 'ronin-mainnet',
  8453: 'base-mainnet',
  42161: 'arb-mainnet',
  43114: 'avax-mainnet',
  59144: 'linea-mainnet',

  // Not served by Moralis → Alchemy is the PRIMARY source. Before this, each of
  // these read one balance per LISTED token over RPC, which is what pushed the
  // paid RPC past its per-second limit.
  30: 'rootstock-mainnet',
  130: 'unichain-mainnet',
  // Alchemy lists this one as "DATA Network"; the app still calls it Story.
  // Same chain — native symbol DATA on both sides, explorer storyscan.xyz.
  1514: 'story-mainnet',
  232: 'lens-mainnet',
  324: 'zksync-mainnet',
  360: 'shape-mainnet',
  480: 'worldchain-mainnet',
  999: 'hyperliquid-mainnet',
  1868: 'soneium-mainnet',
  2741: 'abstract-mainnet',
  4663: 'robinhood-mainnet',
  5042: 'arc-mainnet',
  33139: 'apechain-mainnet',
  42220: 'celo-mainnet',
  57073: 'ink-mainnet',
  80094: 'berachain-mainnet',
  534352: 'scroll-mainnet',
  7777777: 'zora-mainnet'
}

// chainIds where the canonical Multicall3 contract (0xcA11bde05977b3631167028862bE2a173976CA11)
// is deployed — full list from https://www.multicall3.com/deployments
// (source: https://github.com/mds1/multicall deployments.json). Used to decide
// whether a chain can use the single-call multicall balance read; chains NOT in
// this set fall back to sequential per-token RPC reads (which work everywhere).
// Set dedups the few repeated ids in the source list.
export const MULTICALL3_CHAIN_IDS = new Set([
  1, 42, 4, 5, 3, 11155111, 17000, 1514, 1315, 112358, 16661, 1637450, 10, 69, 420,
  11155420, 42161, 42170, 421613, 421614, 421611, 23011913, 137, 80001, 80002, 1101,
  1442, 2442, 100, 10200, 43114, 43113, 4002, 250, 64240, 146, 56, 97, 5611, 204,
  1284, 1285, 1287, 11297108109, 11297108099, 1666600000, 25, 338, 89346162, 1729,
  122, 14, 19, 16, 114, 288, 1313161554, 592, 6038361, 3776, 66, 128, 1088, 599,
  59902, 54176, 541764, 30, 31, 9001, 9000, 108, 18, 42262, 23294, 42220, 44787,
  71402, 71401, 8217, 1001, 2001, 321, 106, 40, 1234, 7700, 7701, 4689, 32520, 2222,
  5003, 5001, 5000, 8082, 84531, 84532, 8453, 2358, 255, 1130, 1131, 138, 335, 53935,
  245022926, 59141, 59140, 59144, 11119, 57, 570, 5700, 57000, 943, 369, 7777777,
  999999999, 44, 46, 5555, 534353, 534351, 534352, 2415, 15557, 17777, 3737, 2000,
  4759, 7518, 974399131, 1444673419, 37084624, 1020352220, 1564830818, 2046399126,
  1482601649, 1350216234, 2021, 2020, 8131, 813, 35443, 35442, 35441, 245022934, 4201,
  83, 82, 58008, 424, 148, 710, 10243, 10242, 169, 167007, 167008, 314, 314159, 32659,
  46688, 47279324479, 3501, 3502, 88888, 88882, 1116, 1115, 1114, 61, 68840142, 42793,
  128123, 7001, 7000, 195, 94168, 199, 1029, 820, 462, 463, 42766, 34443, 168587773,
  81457, 660279, 7979, 3939, 728126428, 324, 280, 300, 1612127, 11124, 2741, 252, 2522,
  311, 5101, 9393, 12227330, 1996, 1992, 80094, 80069, 109, 13371, 13473, 12553, 2331,
  2710, 2810, 2818, 8899, 11235, 48899, 111188, 686868, 8822, 7070, 111557560, 88811,
  88819, 88817, 713715, 1329, 167009, 167000, 7560, 23451, 313313, 42299, 6699, 1030,
  11503, 6322, 98985, 196, 4061, 4062, 98867, 98866, 8911, 200901, 1135, 1625,
  5264468217, 60808, 53302, 499, 52164803, 123420000220, 9999999, 325000, 5851, 58,
  89, 88, 480, 747, 545, 55244, 1570, 1578, 33139, 1111, 41455, 656476, 132902, 3338,
  999, 998, 10143, 7869, 560048, 6342, 763373, 57073, 964, 5464, 9745, 1875, 3799,
  5845, 41923, 210425, 689, 1689, 28802, 24101, 43111, 743111, 3636, 3637, 223, 2345,
  130, 1868, 747474, 10088, 31612, 484, 185, 239, 143, 5888, 612055, 97477, 988,
  // Not in the deployments list yet: Arc ships Multicall3 as a genesis predeploy at
  // the canonical address, with bytecode identical to the Ethereum mainnet contract.
  5042
])

export const typeLiquidityPool = {
  uniswap: 'uniswap',
  pancakeswap: 'pancakeswap',
  raydium: 'raydium'
}
// Keyed by numeric chainId (EVM-only).
export const CHAINS_SUPPORT_LIQUIDITY_POOL_UNISWAP = [
  1, // ether
  10, // optimism
  56, // bsc
  137, // matic
  43114, // avax
  42161, // arbitrum
  8453, // base
  130, // unichain
  4663 // robinhood
]
export const CHAINS_SUPPORT_LIQUIDITY_POOL_PANCAKESWAP = [
  1, // ether
  56, // bsc
  42161, // arbitrum
  // 59144, // linea
  8453 // base
]
// Keyed by numeric chainId (EVM-only).
export const LIST_ADDRESS_CONTRACT_POSITION_LIQUIDITY_POOL_UNISWAP = {
  1: '0xC36442b4a4522E871399CD717aBDD847Ab11FE88', // ether
  56: '0x7b8A01B39D58278b5DE7e48c8449c9f4F5170613', // bsc
  137: '0xC36442b4a4522E871399CD717aBDD847Ab11FE88', // matic
  43114: '0x655C406EBFa14EE2006250925e54ec43AD184f8B', // avax
  42161: '0xC36442b4a4522E871399CD717aBDD847Ab11FE88', // arbitrum
  10: '0xC36442b4a4522E871399CD717aBDD847Ab11FE88', // optimism
  8453: '0x03a520b32C04BF3bEEf7BEb72E919cf822Ed34f1', // base
  130: '0x943e6e07a7e8e791dafc44083e54041d743c46e9', // unichain
  4663: '0x73991a25c818bf1f1128deaab1492d45638de0d3' // robinhood
}
// Uniswap V4 PositionManager (position NFTs). A separate contract from the V3 manager
// above, with its own tokenId sequence — a V4 tokenId must never be read from the V3 one.
// Addresses from developers.uniswap.org/docs/protocols/v4/deployments.
export const LIST_ADDRESS_CONTRACT_POSITION_MANAGER_UNISWAP_V4 = {
  1: '0xbd216513d74c8cf14cf4747e6aaa6420ff64ee9e', // ether
  10: '0x3c3ea4b57a46241e54610e5f022e5c45859a1017', // optimism
  56: '0x7a4a5c919ae2541aed11041a1aeee68f1287f95b', // bsc
  137: '0x1ec2ebf4f37e7363fdfe3551602425af0b3ceef9', // matic
  43114: '0xb74b1f14d2754acfcbbe1a221023a5cf50ab8acd', // avax
  42161: '0xd88f38f930b7952f2db2432cb002e7abbf3dd869', // arbitrum
  8453: '0x7c5f5a4bbd8fd63184577525326123b519429bdc', // base
  130: '0x4529a01c7a0410167c5740c487a8de60232617bf', // unichain
  4663: '0x58daec3116aae6d93017baaea7749052e8a04fa7' // robinhood
}
export const LIST_ADDRESS_CONTRACT_POSITION_LIQUIDITY_POOL_PANCAKESWAP = {
  1: '0x46A15B0b27311cedF172AB29E4f4766fbE7F4364', // ether
  56: '0x46A15B0b27311cedF172AB29E4f4766fbE7F4364', // bsc
  42161: '0x46A15B0b27311cedF172AB29E4f4766fbE7F4364', // arbitrum
  8453: '0x46A15B0b27311cedF172AB29E4f4766fbE7F4364' // base
  // 59144: '0x46A15B0b27311cedF172AB29E4f4766fbE7F4364' // linea
}

export const CONTRACT_L1_GAS_PRICE_ORACLE = {
  // Default all chains
  ALL: '0x420000000000000000000000000000000000000F',
  // scroll chain
  534352: '0x5300000000000000000000000000000000000002'
}
