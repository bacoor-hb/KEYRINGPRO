// Groups a chat thread into TURNS for the AISearch list: one turn = a user
// message plus every reply that follows it, up to the next user message.
//
// The list renders one turn per FlatList cell (not one message per cell) so the
// turn the user just sent can be given a minHeight of one viewport. That is what
// parks the question at the TOP of the screen ChatGPT-style: the empty space
// sits below it, and the reply lays out into that space in the same layout pass
// — nothing has to scroll when it lands. See AISearch page.js "Scrolling".
//
// Keys are derived from the turn's FIRST message, so a turn keeps its key (and
// its mounted bubbles keep their local state) as replies are appended to it.

// Stable key for a single message — same rule the list used per row before it
// was grouped.
export const getMessageKey = (message, index) =>
  message?.id || (message?.replyToId ? `reply-${message.replyToId}` : `${message?.role}-${message?.timestamp}-${index}`)

/**
 * @param {Array} messages - chronological (oldest first), already filtered
 * @param {(current, previous) => boolean} [isNewDay] - date-separator rule
 * @returns {Array<{ key: string, userId: (string|null), messages: Array }>}
 *   NEWEST turn first (the list is inverted). Each message is a shallow copy
 *   carrying `showDateSeparator` and its own `key`.
 */
export const groupMessagesIntoTurns = (messages, isNewDay) => {
  const list = Array.isArray(messages) ? messages : []
  const turns = []
  list.forEach((message, index) => {
    const key = getMessageKey(message, index)
    const item = {
      ...message,
      key,
      showDateSeparator: isNewDay ? !!isNewDay(message, list[index - 1]) : false
    }
    const last = turns[turns.length - 1]
    // A user message opens a new turn. Anything before the first user message
    // (an orphan assistant reply) still gets a turn of its own.
    if (message?.role === 'user' || !last) {
      turns.push({
        key: `turn-${key}`,
        userId: message?.role === 'user' ? (message.id || null) : null,
        messages: [item]
      })
    } else {
      last.messages.push(item)
    }
  })
  return turns.reverse()
}
