import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'
import { watchOrderBooks } from 'keyring-agent-core'

/**
 * The live order books of `tokenIds` while the trade drawer is open (see the
 * core's `watchOrderBooks`: REST seed, market channel, throttled updates,
 * stale guard, polling fallback).
 *
 * Paused while the app is in the background — a socket there is either killed
 * by the OS or wastes battery — and restarted, with a fresh REST read, when the
 * app comes back, so the drawer never shows prices from before it slept.
 *
 * Returns `{ books, status, refresh }`; `status` is connecting | live | polling.
 * `refresh()` re-reads every book now and resolves with them (used at submit,
 * so an order is priced on the book as it is).
 */
export default function useOrderBooks (tokenIds) {
  const [books, setBooks] = useState({})
  const [status, setStatus] = useState('connecting')
  const watchRef = useRef(null)
  const booksRef = useRef(books)
  booksRef.current = books
  const key = (tokenIds || []).filter(Boolean).join(',')

  useEffect(() => {
    if (!key) return undefined
    const ids = key.split(',')
    let active = true

    const start = () => {
      if (watchRef.current || !active) return
      setStatus('connecting')
      watchRef.current = watchOrderBooks(ids, {
        onUpdate: (next) => active && setBooks(next),
        // 'stopped' is our own doing (background / unmount), not a state to show.
        onStatus: (next) => active && next !== 'stopped' && setStatus(next)
      })
    }
    const stop = () => {
      watchRef.current?.stop()
      watchRef.current = null
    }

    start()
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') start()
      else stop()
    })
    return () => {
      active = false
      subscription.remove()
      stop()
    }
  }, [key])

  const refresh = useCallback(
    () => (watchRef.current ? watchRef.current.refresh() : Promise.resolve(booksRef.current)),
    []
  )

  return { books, status, refresh }
}
