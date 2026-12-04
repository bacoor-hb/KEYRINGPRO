import { AgentCore } from 'keyring-agent-core'
import AsyncStorage from '@react-native-async-storage/async-storage'
import settings from 'controller/settings'
import Keys from 'react-native-keys'
import ReduxService from 'common/redux'
import { jsonStr2Obj } from 'common/function'
import { isPredictionGeoBlocked } from 'common/polymarketGeoblock'

// Build the core's top-level rpcUrls map ({ '<chainId hex>': '<rpc>' }) from the
// app's QuickNode endpoints in settings().rpcUrlByChainId, so the agent core uses
// the same authenticated RPCs as the rest of the app instead of public fallbacks.
// The core lowercases keys and resolves by hex chainId (e.g. '0x1', '0xa').
const buildRpcUrls = () => {
  const rpcUrlByChainId = settings().rpcUrlByChainId || {}
  return Object.entries(rpcUrlByChainId).reduce((acc, [chainId, rpcUrl]) => {
    if (rpcUrl) {
      acc[`0x${Number(chainId).toString(16)}`] = rpcUrl
    }
    return acc
  }, {})
}

// Which subagents the core may route to. These are the defaults; every one of
// them can be overridden remotely through settings others
// `keyring_AI_AGENT_CONFIG` — an object (or its JSON string) keyed by subagent
// name, e.g. { "lending": true, "prediction": false, "nft": false }.
// - A field that is missing (or not a boolean) keeps the default below, so the
//   server only sends the flags it wants to change.
// - A boolean field for a name NOT listed here is passed through as well, so a
//   subagent added in a newer keyring-agent-core can be switched on from the
//   server without an app update.
const DEFAULT_SUBAGENTS = {
  wallet: true,
  'wallet-action': true,
  // Exactly ONE pool agent runs at a time — they are mutually exclusive, so a
  // remote config that switches pools must turn the current one off too.
  // 'pool-uniswap'   → Uniswap Explore API (uniswap-* tools)
  // 'pool-subgraph'  → The Graph subgraphs (subgraph-* tools)
  // 'pool-defillama' → DefiLlama Yields    (defillama-* tools)
  'pool-uniswap': true,
  'pool-subgraph': false,
  'pool-defillama': false,
  token: true,
  nft: true,
  ai: true,
  nfc: true,
  // Supply / borrow / earn on lending protocols.
  lending: true,
  // Prediction markets (Polymarket): browse markets and odds, one market in
  // detail, the user's own positions and history, plus the account setup and
  // deposit cards. Opt-in in the core (default off), so this flag is what turns
  // it on.
  prediction: true
}

// Read at call time (not module scope) so a settings refresh is picked up by the
// next agent / suggestion tree built after it. `rawConfig` lets a caller that
// already holds the setting (e.g. from mapStateToProps) pass it in; omitted, it
// is read from Redux.
//
// Polymarket geoblock wins over everything: when the current IP is blocked (or
// its country is force-blocked, e.g. VN — see common/polymarketGeoblock),
// `prediction` is forced off, which turns off every prediction feature at once
// (core routing, pills, and the prediction messages in the thread). The admin
// can switch the whole block off (settings others
// `keyring_PREDICTION_GEOBLOCK_CONFIG` = { enabled: false }). A caller
// that tracks the geoblock state itself (usePredictionGeoblock) can pass it as
// `geoBlocked`; omitted, the current in-memory result is read.
export const getAgentSubagents = (rawConfig = ReduxService.getSettingOther('keyring_AI_AGENT_CONFIG', null), geoBlocked = isPredictionGeoBlocked()) => {
  const remote = jsonStr2Obj(rawConfig, null)
  const flags = (!remote || typeof remote !== 'object' || Array.isArray(remote))
    ? { ...DEFAULT_SUBAGENTS }
    : Object.entries(remote).reduce((acc, [name, enabled]) => {
      if (typeof enabled === 'boolean') acc[name] = enabled
      return acc
    }, { ...DEFAULT_SUBAGENTS })
  if (geoBlocked) flags.prediction = false
  return flags
}

// The lending / prediction flags also gate their init-suggestion pills: with the
// subagent off, tapping the pill would send a turn nothing can serve.
export const isLendingEnabled = () => getAgentSubagents().lending

export const isPredictionEnabled = () => getAgentSubagents().prediction

// Keyring's Polymarket builder credentials. They authorize the gasless relayer
// calls of the account setup (wallet deployment, approvals) and attribute the
// volume to Keyring. Read on demand like every other key, never at module
// scope. Null when this build carries none (the setup card then says it is
// unavailable instead of failing midway).
export const getPolymarketBuilderCredentials = () => {
  try {
    const key = Keys.secureFor('POLYMARKET_BUILDER_API_KEY')
    const secret = Keys.secureFor('POLYMARKET_BUILDER_SECRET')
    const passphrase = Keys.secureFor('POLYMARKET_BUILDER_PASSPHRASE')
    return key && secret && passphrase ? { key, secret, passphrase } : null
  } catch (e) {
    return null
  }
}

// Keyring's Polymarket builder code (bytes32, public): every prediction order
// and bridge deposit/withdrawal is attributed to it. Installed core-wide by
// AgentCore, so the trade / deposit / withdraw cards calling the core helpers
// directly carry it too. Undefined when this build carries none — the core then
// falls back to its built-in Keyring code.
export const getPolymarketBuilderCode = () => {
  try {
    return Keys.secureFor('POLYMARKET_BUILDER_CODE') || undefined
  } catch (e) {
    return undefined
  }
}

const DEFAULT_CONFIG = {
  maxIterations: 8,
  maxHistoryMessages: 20,
  debug: __DEV__,
  storage: AsyncStorage,
  storageKey: 'keyring-agent-history',
  persistHistory: false,
  uniswap: {
    minProvideUsd: 0.01
  }

  // Generic x402 (pay-per-call) is enabled by registering a signer at runtime
  // (agent.setX402Signer in the AISearch screen) — no config flag needed. Any API
  // the agent calls that returns HTTP 402 then makes the core build an EIP-712
  // payment, AWAIT that signer (the user signs with their wallet), re-call the API
  // and answer — all in one turn. Requires keyring-agent-core bumped past 0.2.36.

  // `subagents` is resolved per agent by getAgent() from getAgentSubagents().

  // No `noFormTools`: every wallet action, swap and buy included, opens its real
  // in-chat form. Swap/buy used to be relayed to the app's own screens with a
  // canned message; they now open a single in-chat card the user sizes, quotes
  // and executes right here (SwapTokenForm).
}

export const HISTORY_STORAGE_KEY = DEFAULT_CONFIG.storageKey

export const getAgent = (overrides) => {
  // The keys, rpcUrls and feature flags are resolved here (not at module scope)
  // because they read from native modules — react-native-keys and settings() —
  // and Redux, none of which are guaranteed to be ready at import time.
  //
  // Built with the ADMIN flags only (geoblock ignored, `false`): the agent is
  // created the moment AI Search opens, usually before the geoblock check has
  // answered, and the prediction subagent + its tools are only created at
  // construction. The geoblock is then applied on top, live, by
  // applyPredictionGeoblock — so a check that lands later still takes effect.
  const agent = new AgentCore({
    ...DEFAULT_CONFIG,
    subagents: getAgentSubagents(undefined, false),
    llm: {
      model: 'gemini-3.5-flash-lite',
      apiKey: Keys.secureFor('AGENT_CORE_GEMINI_API_KEY')
    },
    secretKey: Keys.secureFor('AGENT_CORE_SECRET_KEY'),
    rpcUrls: buildRpcUrls(),
    // Same Relay key the app's own swap screens use (SWAP_SERVICE_CONFIG), so
    // quotes taken from chat share the app's rate limit and attribution.
    swapProviders: {
      relay: { apiKey: Keys.secureFor('RELAY_API_KEY') }
    },
    polymarketBuilderCode: getPolymarketBuilderCode(),
    ...(overrides || {})
  })
  applyPredictionGeoblock(agent, isPredictionGeoBlocked())
  return agent
}

// Name the core registers the prediction subagent under (config key + '-agent').
const PREDICTION_SUBAGENT_NAME = 'prediction-agent'
// The prediction subagent taken off an agent while geo-blocked, so it can be put
// back when the block lifts. Keyed by agent instance.
const parkedPredictionSubagents = new WeakMap()

// Geo-blocked → take the prediction subagent off the running agent (the router
// reads the registered subagents every turn, so it is never routed to again);
// not blocked → put it back. No-op when the admin config never enabled it.
// Uses the core's register/unregisterSubagent; `subagents` (the core's Map of
// registered subagents) is read only to keep the instance for re-registering.
export const applyPredictionGeoblock = (agent, blocked) => {
  if (!agent || typeof agent.unregisterSubagent !== 'function') return
  if (blocked) {
    const subagent = agent.subagents?.get?.(PREDICTION_SUBAGENT_NAME)
    if (!subagent) return
    parkedPredictionSubagents.set(agent, subagent)
    agent.unregisterSubagent(PREDICTION_SUBAGENT_NAME)
    return
  }
  const parked = parkedPredictionSubagents.get(agent)
  if (!parked) return
  agent.registerSubagent(parked)
  parkedPredictionSubagents.delete(agent)
}

export const setAgentUserContext = (ctx, agent) => {
  if (!ctx || !agent) return
  agent.setUserContext(ctx)
}

export const resetAgent = async (agent) => {
  if (agent && typeof agent.clearHistory === 'function') {
    try {
      await agent.clearHistory()
    } catch (e) {
      // console.log('resetAgent clearHistory failed', e)
    }
  }
}
