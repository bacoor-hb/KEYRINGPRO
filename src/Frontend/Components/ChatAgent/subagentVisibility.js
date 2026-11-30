import { getAgentSubagents } from 'frontend/Services/keyringAgent'

// Hides every chat message that belongs to a subagent the admin switched OFF in
// settings others `keyring_AI_AGENT_CONFIG` (see getAgentSubagents). Messages are
// only hidden at render time — the stored history is untouched, so turning the
// subagent back on brings them back.

// The core names its built-in subagents `<config key>-agent` ('lending-agent',
// 'pool-uniswap-agent', …) while the config is keyed by the bare id ('lending').
// Normalize to the config key so a message tag can be checked against the flags.
// 'direct' is the core's marker for a tool no subagent owns — never a subagent.
export const toSubagentKey = (name) => {
  if (typeof name !== 'string' || !name || name === 'direct') return null
  return name.replace(/-agent$/, '')
}

// The subagents that served one agent turn (chat() / runTool() result), as config
// keys. Prefers the per-subagent results; falls back to the router's assignments.
// [] for a turn answered without any subagent.
export const getSubagentsFromResponse = (res) => {
  const names = new Set()
  const add = (name) => {
    const key = toSubagentKey(name)
    if (key) names.add(key)
  }
  const results = Array.isArray(res?.subagentResults) ? res.subagentResults : []
  results.forEach((r) => add(r?.subagentName))
  if (!names.size) {
    const assignments = Array.isArray(res?.routerDecision?.assignments) ? res.routerDecision.assignments : []
    assignments.forEach((a) => add(a?.subagent))
  }
  return Array.from(names)
}

// Messages saved before turns were tagged carry no `subagents` field. For those,
// infer the owner from the cards they render — only components a single subagent
// emits are listed (WalletNftList is shared by nft + wallet-action, so it is not).
// A legacy text-only reply cannot be attributed and stays visible.
const COMPONENT_SUBAGENT = {
  LendingMarketList: 'lending',
  SupplyUsdcForm: 'lending',
  PredictionMarketList: 'prediction',
  PredictionMarketDetail: 'prediction',
  PredictionPortfolio: 'prediction',
  PredictionActivity: 'prediction',
  PredictionTradeCard: 'prediction',
  PredictionDepositCard: 'prediction',
  PredictionWithdrawCard: 'prediction',
  PredictionSetupCard: 'prediction',
  AddLiquidityForm: 'pool-uniswap',
  ConfirmAddLiquidityTx: 'pool-uniswap',
  SwapTokenForm: 'wallet-action'
}

export const getMessageSubagents = (message) => {
  if (Array.isArray(message?.subagents)) return message.subagents
  const names = new Set()
  const uiActions = Array.isArray(message?.uiActions) ? message.uiActions : []
  uiActions.forEach((a) => {
    const key = COMPONENT_SUBAGENT[a?.component]
    if (key) names.add(key)
  })
  return Array.from(names)
}

// The messages to show. A message is hidden when ANY subagent it belongs to is
// off; the user question it answers (linked by replyToId) is hidden with it, so
// no orphan question is left in the thread. Returns the SAME array when nothing
// is hidden, so memoized consumers keep their identity.
export const filterMessagesBySubagents = (messages, flags = getAgentSubagents()) => {
  if (!Array.isArray(messages) || !messages.length) return messages
  const isOff = (key) => flags?.[key] === false
  const hidden = new Set()
  const hiddenQuestionIds = new Set()
  messages.forEach((m) => {
    if (getMessageSubagents(m).some(isOff)) {
      hidden.add(m)
      if (m.replyToId) hiddenQuestionIds.add(m.replyToId)
    }
  })
  if (!hidden.size) return messages
  return messages.filter((m) => !hidden.has(m) && !(m.role === 'user' && m.id && hiddenQuestionIds.has(m.id)))
}
