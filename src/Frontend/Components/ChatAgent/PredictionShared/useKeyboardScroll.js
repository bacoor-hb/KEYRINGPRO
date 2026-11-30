import { useEffect, useRef, useState } from 'react'
import { Keyboard, Platform, TextInput } from 'react-native'
import { pixelByHeight } from 'common/styles'

/**
 * Keyboard handling for a full-height drawer whose sheet stays anchored
 * (keyboardBehavior 'extend'), mirroring SendToken / WithdrawToken: nothing
 * scrolls the focused input above the keyboard inside the sheet, so this
 * reserves `paddingBottom` = keyboard height for room (everything below the
 * field stays reachable by scrolling) and scrolls the focused input up only
 * when the keyboard actually covers it.
 *
 * Spread `scrollProps` on a gesture-handler ScrollView and add `kbPad` to its
 * content's bottom padding.
 */
export default function useKeyboardScroll () {
  const scrollRef = useRef(null)
  const offsetRef = useRef(0)
  const [kbPad, setKbPad] = useState(0)

  useEffect(() => {
    const isIOS = Platform.OS === 'ios'
    const timers = []
    const showSub = Keyboard.addListener(isIOS ? 'keyboardWillShow' : 'keyboardDidShow', (e) => {
      const keyboardTop = e.endCoordinates?.screenY ?? 0
      setKbPad(e.endCoordinates?.height ?? 0)
      const focused = TextInput.State?.currentlyFocusedInput?.()
      if (!focused?.measureInWindow) return
      focused.measureInWindow((x, y, w, h) => {
        // Generous margin: window coords can sit below the keyboard's screen
        // coords by the status-bar height.
        const overlap = (y + h + pixelByHeight(40)) - keyboardTop
        if (overlap <= 0) return
        // After the padding has grown the content, or scrollTo clamps short.
        timers.push(setTimeout(() => {
          scrollRef.current?.scrollTo?.({ y: offsetRef.current + overlap, animated: true })
        }, 50))
      })
    })
    const hideSub = Keyboard.addListener(isIOS ? 'keyboardWillHide' : 'keyboardDidHide', () => setKbPad(0))
    return () => {
      showSub.remove()
      hideSub.remove()
      timers.forEach(clearTimeout)
    }
  }, [])

  return {
    kbPad,
    scrollProps: {
      ref: scrollRef,
      keyboardShouldPersistTaps: 'handled',
      showsVerticalScrollIndicator: false,
      scrollEventThrottle: 16,
      onScroll: (e) => { offsetRef.current = e.nativeEvent?.contentOffset?.y ?? 0 }
    }
  }
}
