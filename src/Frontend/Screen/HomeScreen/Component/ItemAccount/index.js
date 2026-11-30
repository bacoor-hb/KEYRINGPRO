import { View, TouchableOpacity } from 'react-native'
import React, { useState, useMemo, useEffect, useRef } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { useIsFocused } from '@react-navigation/native'
import { getVisibleTotalUSD, refreshAccountTokens, isStaleForActiveChains } from 'src/Services/TokenListV2'
import { lowerCase } from 'common/function'
import MyText from 'frontend/Components/UI/MyText'
import MyTextTicker from 'frontend/Components/UI/MyTextTicker'
import MyIcon from 'frontend/Components/UI/MyIcon'
import FiatBalance from 'frontend/Components/UI/FiatBalance'
import MyDotsLoading from 'frontend/Components/UI/MyDotsLoading'
import images from 'assets/Image'
import I18n from 'assets/Lang'
import { NAME_SCREEN } from 'common/constants/navigation'
import { getSizeImgSquare, pixelByHeight, pixelByWidth } from 'common/styles'
import ItemOption from '../ItemOption'
import ContainerBox from '../ContainerBox'
import { NavigationActions } from 'src/navigation/NavigationService'
import createStyles from './styles'
import { STANDARD_CHAIN } from 'common/constants/app'
import AvatarAccount from 'frontend/Components/UI/AvatarAccount'
import { ACCOUNT_TYPE } from 'common/constants/account'
import ReduxService from 'common/redux'
import StorageReduxAction from 'controller/Redux/actions/storageAction'
import { useAccount7702 } from 'frontend/Hooks/useListAccount7702'
import { useKeyringOneNotificationStatus, useKeyringOneOrders } from 'frontend/Hooks/useKeyringOneTrading'
import { KEYRING_ONE_ORDER_STATUS } from 'common/constants/keyringOne'
import { requestNotificationPermissionOnce } from 'common/notificationPermission'
import { useOnAppStateChange } from 'frontend/Hooks/useOnAppStateChange'

// Shortest gap between two KEYRING ONE checks (status, order list) of an account on Home.
const KEYRING_ONE_RECHECK_MIN_MS = 5 * 1000
// Tapping "Limit order": loading shows only when the status check takes longer than this.
const KEYRING_ONE_LOADER_DELAY_MS = 500
// Longest wait for that check; past it the list screen opens and checks by itself.
const KEYRING_ONE_TAP_CHECK_TIMEOUT_MS = 5 * 1000

const ItemAccount = ({ indexAccount, accountData, onOpen7702Caution, onKeyringOneUnlinked }) => {
  const dispatch = useDispatch()
  // `activeAccount` is deliberately NOT subscribed to. Nothing in this render
  // depends on it — it is only read at mount (initial expand state) and at press
  // time (openAccountToUse) — while subscribing to it (worse: to the whole
  // store, as `useSelector(s => s)` did) re-rendered every account row on every
  // dispatch in the app, including each per-chain token commit of a refresh.
  const address = accountData?.address || ''
  const localeRedux = useSelector(state => state.localeRedux)

  const [isShow, setIsShow] = useState(false)

  const styles = createStyles()

  const addressBookAvatar = useSelector(
    (state) => (state.addressBookInfo?.[lowerCase(address)]?.info?.avatar || '').trim()
  )
  // Subscribe to the DERIVED total, never to the entry object.
  //
  // The entry is replaced on EVERY per-chain commit — a dozen times per sweep —
  // even when nothing this row displays has changed. Subscribing to it made
  // react-redux re-render this row synchronously inside `dispatch`, measured on
  // device at ~340ms per commit: 4.1s of a 6.5s sweep for an account that holds
  // nothing at all. A number compares by value, so a chain that adds no balance
  // now costs zero renders, and the progressive total still lands the moment it
  // actually changes.
  const totalUSD = useSelector(
    (state) => getVisibleTotalUSD(state.accountTokenListRedux?.[lowerCase(address)])
  )
  const walletConnectRedux = useSelector((state) => state.walletConnectRedux)
  // Number of dApps this account is connected to over WalletConnect V2. Each
  // session is bound to one account via `accountAddress` (older entries fall
  // back to the first accountArr namespace's address).
  const connectedDappCount = useMemo(() => {
    const addr = lowerCase(address)
    return (walletConnectRedux || [])
      .filter((item) => item?.isWalletConnectV2 && item?.session?.topic)
      .filter((item) => {
        const owner = item?.accountAddress || lowerCase(item?.accountArr?.[0]?.split(':')?.[2] || '')
        return !owner || owner === addr
      }).length
  }, [walletConnectRedux, address])
  const isTokenLoading = useSelector((state) => !!state.tokenLoadingRedux?.[lowerCase(address)])
  // Has this account ever been LOOKED AT? Selected as a BOOLEAN on purpose: it
  // flips once in the account's lifetime, so it costs no extra renders during a
  // sweep — unlike subscribing to the timestamps themselves, which change on
  // every chain.
  //
  // `lastAttemptAt` counts as well as `lastSyncedAt`: a sweep where every chain
  // failed (offline) never sets a synced stamp, and gating on that alone would
  // spin the loader forever instead of falling back to the cached/zero total.
  const hasEverSynced = useSelector((state) => {
    const entry = state.accountTokenListRedux?.[lowerCase(address)]
    return !!(entry?.lastSyncedAt || entry?.lastAttemptAt)
  })
  // Track whether this account has ever finished a FULL token load. Used to keep
  // the loader visible for the whole first load — `lastSyncedAt` is set on the
  // first chain commit, so gating on it would flash an intermediate 0/partial
  // total as the remaining chains commit progressively. Initialized from a
  // persisted snapshot if one already exists (restored/previous session).
  const syncedAt = () => ReduxService.getAccountTokenList()?.[lowerCase(address)]?.lastSyncedAt
  const hasLoadedOnceRef = useRef(!!syncedAt())
  useEffect(() => {
    // A full refresh is done once the loading flag clears with tokens present.
    // The entry is read here rather than subscribed to — see the total above.
    if (!isTokenLoading && syncedAt()) {
      hasLoadedOnceRef.current = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTokenLoading, address])
  // Show the three-dot loader only during the FIRST load (until ALL chains
  // settle); later silent refreshes keep showing the existing balance.
  //
  // `!hasEverSynced` covers the gap between the row opening and the refresh
  // actually starting: for those frames the loading flag is still false and
  // `totalUSD` is 0, so the row flashed "$0" — telling the user they hold
  // nothing before anyone had looked. Zero-because-checked and
  // zero-because-unchecked are different states and must not render the same.
  const showTokenLoader = !hasEverSynced || (isTokenLoading && !hasLoadedOnceRef.current)

  useEffect(() => {
    const { accountsUsing } = ReduxService.getActiveAccount() || {}
    if (!accountsUsing) {
      if (indexAccount === 0) {
        setIsShow(true)
      }
    }

    if (accountsUsing?.length === 0) {
      if (indexAccount === 0) {
        setIsShow(true)
      }
    }

    if (accountsUsing?.length > 0) {
      if (accountsUsing.includes(address)) {
        setIsShow(true)
      }
    }
  }, [])

  const activeEvmChainIds = useSelector((state) => state.activeEvmChainIdsRedux)
  const isFocused = useIsFocused()

  // Refresh an EVM row's balances when it's expanded AND its cached tokens are
  // stale — i.e. never synced, OR the active chain list changed since the last
  // full sync (chain added/removed on the Network screen). Same fetch as the
  // restore flow; it flips the per-address loading flag (three-dot loader).
  //
  // Gated on isFocused so toggling chains on the Network screen (Home blurred)
  // doesn't refetch mid-edit — only on returning to Home, once. `isShow` is the
  // true expanded state (local), so this also covers the auto-expanded first row
  // that isn't tracked in accountsUsing. Covers both triggers: row opening
  // (isShow flips) and focus regained after a chain change. isTokenLoading +
  // staleness guards dedupe the progressive-commit re-renders.
  useEffect(() => {
    if (!isFocused || !isShow || !address) return
    if (accountData?.chain !== STANDARD_CHAIN.Evm) return
    const entry = ReduxService.getAccountTokenList()?.[lowerCase(address)]
    if (!isStaleForActiveChains(entry, activeEvmChainIds)) return
    if (ReduxService.isTokenLoading(address)) return
    refreshAccountTokens(address)
    // `isTokenLoading` is the re-check trigger: it flips false exactly once, when
    // a sweep finishes, which is when staleness can meaningfully have changed.
    // The old deps listed the entry's sync markers, which re-ran this on every
    // progressive commit — and required subscribing to the entry to do it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFocused, isShow, address, accountData?.chain, activeEvmChainIds, isTokenLoading])

  // EIP-7702 check — same gate as the balance refresh: only the expanded (open)
  // EVM row, while Home is focused: full check the first time the account is
  // shown in this app launch, never again until restart (only a chain enabled
  // while shown is checked). Result lands in account7702Redux.
  // `needCaution` = delegated on a chain the user hasn't acknowledged: the box
  // turns red and every option opens the Caution drawer first. "I understood"
  // (persisted) or reverting every chain turns it back to normal.
  // View-only accounts are excluded: never checked, never red, never gated
  // (`needCaution` forced false even if an old persisted entry exists).
  const isViewOnly = accountData?.accountType === ACCOUNT_TYPE.VIEW_ONLY
  const enableCheck7702 = isFocused && isShow && accountData?.chain === STANDARD_CHAIN.Evm
  const { needCaution: needCaution7702 } = useAccount7702(address, { enabled: enableCheck7702 })
  const needCaution = needCaution7702 && !isViewOnly

  // KEYRING ONE trading: the "Limit order" row shows for an account connected to KEYRING ONE —
  // registered on this device, or on another one (the list screen then offers "Reconnect").
  // Checked when the row is open; only signing accounts can register.
  const canSign = accountData?.accountType === ACCOUNT_TYPE.COLD || accountData?.accountType === ACCOUNT_TYPE.HOT
  const isKeyringOneCheckEnabled = enableCheck7702 && canSign
  const {
    data: keyringOneStatus,
    dataUpdatedAt: keyringOneStatusAt,
    refetch: refetchKeyringOneStatus
  } = useKeyringOneNotificationStatus(address, { enabled: isKeyringOneCheckEnabled })
  // Re-check when Home is shown / the app comes back, so an unlinked account loses its row.
  const refreshKeyringOneStatus = () => {
    if (!isKeyringOneCheckEnabled || Date.now() - keyringOneStatusAt < KEYRING_ONE_RECHECK_MIN_MS) {
      return
    }
    refetchKeyringOneStatus()
  }
  useEffect(() => {
    if (isFocused) {
      refreshKeyringOneStatus()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFocused, isKeyringOneCheckEnabled])
  // Only a real return from the background (not Face ID / system dialogs, which pass through
  // 'inactive').
  const wentBackgroundRef = useRef(false)
  useOnAppStateChange((state) => {
    if (state === 'background') {
      wentBackgroundRef.current = true
    } else if (state === 'active' && wentBackgroundRef.current) {
      wentBackgroundRef.current = false
      if (isFocused) {
        refreshKeyringOneStatus()
      }
    }
  })
  // The query still returns the cached status while disabled: a view-only account must not
  // show the row from a status saved for the same address.
  const isKeyringOneRegistered = canSign && !!keyringOneStatus?.registered
  const isKeyringOneConnected = canSign && !!keyringOneStatus?.connected
  // Mounted with the account row, box open or closed: a list reload reaches it either way.
  const {
    data: keyringOneOrders,
    dataUpdatedAt: keyringOneOrdersAt,
    refetch: refetchKeyringOneOrders
  } = useKeyringOneOrders(address, { enabled: isKeyringOneConnected })
  const keyringOneOrderCount = keyringOneOrders?.length || 0
  // A filled order stays in the list until it is withdrawn on the KEYRING ONE web.
  const hasKeyringOneFilledOrder = !!keyringOneOrders?.some((order) => order.status === KEYRING_ONE_ORDER_STATUS.FILLED)

  // Tapping "Limit order": fresh status first, so an unlinked account gets a toast on Home.
  const [showKeyringOneLoader, setShowKeyringOneLoader] = useState(false)
  const keyringOneCheckingRef = useRef(false)
  const isFocusedRef = useRef(isFocused)
  isFocusedRef.current = isFocused

  /**
   * Status of this account from a check of the last 5 s, else a new one.
   * @returns {Promise<?{ registered: boolean, connected: boolean }>} null on error / timeout
   */
  const getFreshKeyringOneStatus = async () => {
    if (Date.now() - keyringOneStatusAt < KEYRING_ONE_RECHECK_MIN_MS) {
      return keyringOneStatus
    }
    let timer
    const timeout = new Promise((resolve) => {
      timer = setTimeout(() => resolve(null), KEYRING_ONE_TAP_CHECK_TIMEOUT_MS)
    })
    const check = refetchKeyringOneStatus().then((result) => (result.isSuccess ? result.data : null))
    const status = await Promise.race([check, timeout])
    clearTimeout(timer)
    return status
  }

  /** Load the order list again (count, filled badge) once the status says the account is still connected. */
  const refreshKeyringOneOrders = async () => {
    if (!isKeyringOneConnected || Date.now() - keyringOneOrdersAt < KEYRING_ONE_RECHECK_MIN_MS) {
      return
    }
    const status = await getFreshKeyringOneStatus()
    if (status?.connected === false) {
      return
    }
    refetchKeyringOneOrders()
  }

  // Box opened by the user (not on mount: the list loads by itself then).
  const wasShownRef = useRef(isShow)
  useEffect(() => {
    const isOpened = isShow && !wasShownRef.current
    wasShownRef.current = isShow
    if (isOpened) {
      refreshKeyringOneOrders()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isShow])

  /** Open the limit order list, or show a toast when the account is unlinked. */
  const openKeyringOneLimitOrder = async () => {
    if (keyringOneCheckingRef.current) {
      return
    }
    keyringOneCheckingRef.current = true
    const loaderTimer = setTimeout(() => setShowKeyringOneLoader(true), KEYRING_ONE_LOADER_DELAY_MS)
    const status = await getFreshKeyringOneStatus()
    clearTimeout(loaderTimer)
    setShowKeyringOneLoader(false)
    keyringOneCheckingRef.current = false

    // The user left Home while waiting.
    if (!isFocusedRef.current) {
      return
    }
    // Unlinked: the row also goes away (same query as the status above).
    if (status?.connected === false) {
      onKeyringOneUnlinked?.()
    } else {
      handleRoutePage(NAME_SCREEN.keyringOneLimitOrder)
    }
  }

  /** Right side of the "Limit order" row: loading while a slow check runs, else the order count. */
  const renderKeyringOneRight = () => {
    if (showKeyringOneLoader) {
      return <MyDotsLoading source={images.threeDotsWhiteLoading} />
    }
    if (keyringOneOrderCount > 0) {
      return (
        <MyText className='text-low'>
          {keyringOneOrderCount}
        </MyText>
      )
    }
    return null
  }

  /** Icon of the "Limit order" row: a filled badge in the corner (like the view-only badge) while an order is filled. */
  const renderKeyringOneIcon = () => (
    <View style={styles.keyringOneIcon}>
      <MyIcon
        uri={images.UIV2.icons.keyringOneLogo}
        variant='medium'
      />
      {hasKeyringOneFilledOrder && (
        <View style={styles.keyringOneFilledBadge}>
          <MyIcon
            uri={images.UIV2.icons.successDark}
            variant='small'
          />
        </View>
      )}
    </View>
  )

  // Registered without the notification permission (e.g. registered again automatically
  // after a reinstall) → trade notifications would never show: ask once per app run.
  useEffect(() => {
    if (isFocused && isKeyringOneRegistered) requestNotificationPermissionOnce()
  }, [isFocused, isKeyringOneRegistered])

  // Gate an option's action behind the 7702 caution ("I understood" only dismisses it).
  const withCaution7702 = (action) => () => {
    if (needCaution && onOpen7702Caution) {
      onOpen7702Caution(accountData)
      return
    }
    action()
  }

  const handleRoutePage = (screenName) => {
    ReduxService.setActiveAccount(accountData)
    NavigationActions.navigate(screenName, { indexAccount })
  }

  const listOption = useMemo(() => {
    const arrOption = [
      {
        title: (
          <MyText className=' text-medium flex-1'>
            {accountData?.address}
          </MyText>
        ),
        leftElement: <AvatarAccount account={accountData} />,
        rightElement: (
          <View style={[styles.iconArrow]}>
            <MyIcon
              uri={images.UIV2.icons.arrowRightLow}
              variant='small'
            />
          </View>
        ),
        onPress: () => handleRoutePage(NAME_SCREEN.accountDetail)
      }

    ]
    if (accountData.chain === STANDARD_CHAIN.Evm) {
      arrOption.push(
        {
          title: I18n.t('v2.home.tokens'),
          icon: images.UIV2.icons.home.token,
          rightContent: showTokenLoader
            ? <MyDotsLoading source={images.threeDotsWhiteLoading} />
            : (
              <FiatBalance
                valueUSD={totalUSD}
                numberOfLines={1}
                style={styles.tokenBalance} />
            ),
          onPress: () => handleRoutePage(NAME_SCREEN.tokenList)
        }
      )
      if (accountData.accountType === ACCOUNT_TYPE.COLD || accountData.accountType === ACCOUNT_TYPE.HOT) {
        arrOption.push({
          title: I18n.t('Initial.WalletConnectPay.wc'),
          icon: images.UIV2.icons.home.walletConnect,
          rightContent: connectedDappCount > 0 && (
            <MyText className='text-low'>
              {connectedDappCount}
            </MyText>
          ),
          onPress: () => handleRoutePage(connectedDappCount > 0 ? NAME_SCREEN.walletConnect : NAME_SCREEN.scanScreen)
        })
      }

      arrOption.push(...[

        {
          title: I18n.t('v2.home.sendHistory'),
          icon: images.UIV2.icons.home.send,
          onPress: () => handleRoutePage(NAME_SCREEN.sendHistory)
        },
        {
          title: I18n.t('v2.home.receivedHistory'),
          icon: images.UIV2.icons.home.receivedHistory,
          onPress: () => handleRoutePage(NAME_SCREEN.receivedHistory)
        }
      ])

      if (isKeyringOneConnected) {
        arrOption.push({
          title: I18n.t('KeyringOne.limitOrder'),
          leftElement: renderKeyringOneIcon(),
          rightContent: renderKeyringOneRight(),
          onPress: openKeyringOneLimitOrder
        })
      }
    }

    return arrOption.map((item) => ({ ...item, onPress: withCaution7702(item.onPress) }))
  }, [accountData, addressBookAvatar, totalUSD, address, connectedDappCount, showTokenLoader, localeRedux, needCaution, isKeyringOneConnected, keyringOneOrderCount, hasKeyringOneFilledOrder, showKeyringOneLoader, keyringOneStatusAt])

  const openAccountToUse = () => {
    // Read at press time: this row no longer subscribes to activeAccount, and a
    // fresh read also avoids writing back a stale copy of its other fields.
    const activeAccount = ReduxService.getActiveAccount() || {}
    const { accountsUsing } = activeAccount
    if (isShow) {
      setIsShow(false)
      let arrTemp = [...(accountsUsing || [])]
      arrTemp = arrTemp.filter(addressUsing => addressUsing !== address)
      const activeAccountTemp = {
        ...activeAccount,
        accountsUsing: arrTemp
      }

      dispatch(StorageReduxAction.setActiveAccount(activeAccountTemp))
    } else {
      const activeAccountTemp = {
        ...activeAccount,
        accountsUsing: [...(accountsUsing || []), address]
      }

      dispatch(StorageReduxAction.setActiveAccount(activeAccountTemp))
      setIsShow(true)
    }
  }

  return (
    <View style={{ gap: pixelByHeight(12) }}>
      <TouchableOpacity activeOpacity={1} style={[styles.containerTitle, { minHeight: pixelByHeight(36) }]} onPress={openAccountToUse}>
        <View className='flex flex-row items-center flex-1'>

          <MyTextTicker fontWeight={700} numberOfLines={1} className='flex text-ellipsis overflow-hidden' variant='subTitle'>
            {accountData?.name || `Account ${indexAccount + 1}`}
          </MyTextTicker>
        </View>
        <View style={{ gap: pixelByWidth(12) }} className='flex flex-row items-center'>

          <View style={{ width: getSizeImgSquare('small'), height: getSizeImgSquare('small') }}>
            <MyIcon
              uri={isShow ? images.UIV2.icons.arrowRDownBlue : images.UIV2.icons.arrowRightBrand}
              variant='small'
            />
          </View>
        </View>
      </TouchableOpacity>
      {
        isShow && (
          <ContainerBox is7702={needCaution}>

            {
              listOption.map((item, index) => {
                return (
                  <ItemOption
                    key={`account-${indexAccount}-option-${index}`}
                    {...item}
                    noBorder={listOption.length === 1 || index === listOption.length - 1}
                  />
                )
              })
            }
          </ContainerBox>
        )
      }

    </View>

  )
}

// The home screen renders one of these per account and re-renders whenever the
// list re-sorts by balance; without memo every row (and its expanded box) would
// re-render on each of those passes. Props are an accountListRedux element (a
// stable ref) plus a number, so the default shallow compare is enough.
export default React.memo(ItemAccount)
