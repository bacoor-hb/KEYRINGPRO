import React, { useEffect, useMemo, useRef } from 'react'
import { View } from 'react-native'
import I18n from 'assets/Lang'
import images from 'assets/Image'
import { getHeightHeader } from 'common/styles'
import { refetchKeyringOneTokenPrices, useKeyringOneNotificationStatus, useKeyringOneOrders } from 'frontend/Hooks/useKeyringOneTrading'
import { useKeyringOneEnv } from 'common/keyringOneEnv'
import { readKeyringOneCache } from 'common/keyringOneCache'
import { reconnectKeyringOneDeviceSilently } from 'common/keyringOneDevice'
import { isAccountFromKeyCard } from 'common/wallet'
import MyViewPage from 'frontend/Components/UI/MyViewPage'
import MyText from 'frontend/Components/UI/MyText'
import MyIcon from 'frontend/Components/UI/MyIcon'
import MyDotsLoading from 'frontend/Components/UI/MyDotsLoading'
import TitleScreen from 'frontend/Components/UI/TitleScreen'
import LottieRefreshFlatList from 'frontend/Components/UI/LottieRefreshFlatList'
import KeyringOneOrderCard from 'frontend/Components/KeyringOne/OrderCard'
import styles from './styles'

const KeyringOneLimitOrderPage = ({ _this }) => {
  const { chainId } = _this.state
  const account = _this.props.activeAccount?.account
  const address = account?.address
  const { name: env } = useKeyringOneEnv()

  // Connected to KEYRING ONE but not notified on this device, once per visit and from a fresh
  // status (not the cached one): an NFC card account is offered "Reconnect" (card scan) unless
  // the user rejected it before; an account with its key on this device registers silently.
  const { data: status, isFetching: isStatusFetching, isFetchedAfterMount, refetch: refetchStatus } = useKeyringOneNotificationStatus(address, { refetchOnMount: true })

  // Unlinked on the KEYRING ONE web → toast, then back to Home (this visit's check only).
  const unlinkShownRef = useRef(false)
  useEffect(() => {
    const isUnlinked = isFetchedAfterMount && !isStatusFetching && status?.connected === false
    if (isUnlinked && !unlinkShownRef.current) {
      unlinkShownRef.current = true
      _this.handleUnlinked()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, isStatusFetching, isFetchedAfterMount])

  const reconnectAskedRef = useRef(false)
  useEffect(() => {
    if (reconnectAskedRef.current || isStatusFetching || !status?.connected || status.registered) return
    reconnectAskedRef.current = true
    if (!isAccountFromKeyCard(account)) {
      reconnectKeyringOneDeviceSilently(address)
      return
    }
    if (readKeyringOneCache(env, address)?.reconnectRejected) return
    _this.openReconnectDrawer(account)
    // Runs on status changes only; the ref limits it to once per visit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, isStatusFetching])

  // Every visit fetches the latest orders; the cached list stays on screen meanwhile.
  const { data: orders, isLoading, refetch } = useKeyringOneOrders(address, { refetchOnMount: true })

  // Pull-to-refresh: the status (catches an unlink made while on this screen), the orders and
  // the token prices on their cards.
  const onRefresh = () => {
    refetchStatus()
    refetch()
    refetchKeyringOneTokenPrices()
  }

  const visibleOrders = useMemo(() => {
    const list = orders || []
    return chainId ? list.filter((order) => Number(order.chainId) === Number(chainId)) : list
  }, [orders, chainId])

  const renderEmpty = () => (
    <View style={styles.emptyWrap}>
      <MyIcon
        uri={images.UIV2.icons.noData}
        style={styles.emptyIcon}
        variant='extraLarge'
        resizeMode='contain'
      />
      <MyText
        variant='small'
        className='text-low'
      >
        {I18n.t('KeyringOne.noOrders')}
      </MyText>
    </View>
  )

  return (
    <MyViewPage style={styles.container}>
      {isLoading ? (
        <View style={styles.loadingWrap}>
          <MyDotsLoading variant='large' />
        </View>
      ) : (
        <LottieRefreshFlatList
          blurHeader
          topOffset={getHeightHeader(true)}
          refreshing={false}
          onRefresh={onRefresh}
          showWhileRefreshing={false}
          data={visibleOrders}
          keyExtractor={(order) => `${order.chainId}-${order.id}`}
          renderItem={({ item }) => (
            <KeyringOneOrderCard
              boxed
              order={item}
            />
          )}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          ListHeaderComponent={(
            <TitleScreen
              title={I18n.t('KeyringOne.limitOrder')}
              style={styles.title}
            />
          )}
          ListEmptyComponent={renderEmpty}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
        />
      )}
    </MyViewPage>
  )
}

export default KeyringOneLimitOrderPage
