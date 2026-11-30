import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Keyboard, TouchableOpacity, View } from 'react-native'
import { useSelector } from 'react-redux'
import MyText from 'frontend/Components/UI/MyText'
import MyIcon from 'frontend/Components/UI/MyIcon'
import MyViewPage from 'frontend/Components/UI/MyViewPage'
import TitleDrawer from 'frontend/Components/UI/TitleDrawer'
import MyButton from 'frontend/Components/UI/MyButton'
import MyInputSearch from 'frontend/Components/UI/MyInputSearch'
import ContainerAnchor from 'frontend/Components/UI/ContainerAnchor'
import TokenRow from '../TokenRow'
import images from 'assets/Image'
import I18n from 'assets/Lang'
import { lowerCase } from 'common/function'
import { Colors, getHeightHeaderDrawer, PADDING_TOP_CONTAINER_DRAWER, pixelByHeight } from 'common/styles'
import { toggleTokenHidden } from 'src/Services/TokenListV2'
import styles from './styles'
import { FlatList } from 'react-native-gesture-handler'
import MyDotsLoading from 'frontend/Components/UI/MyDotsLoading'

// Rows rendered per page — the list starts with this many and appends another
// page each time the user scrolls near the end, instead of mounting every
// hidden token at once (a wallet can have hundreds, which made opening janky).
const PAGE_SIZE = 25

const HiddenTokenList = ({ address, selectedChainId, onClose }) => {
  const addr = lowerCase(address || '')
  const allTokens = useSelector((s) => s.accountTokenListRedux?.[addr]?.tokens || [])
  // Mirror the main list's chain filter — when a chain is selected in the
  // header, only that chain's hidden tokens are shown here.
  const hiddenTokens = useMemo(() => allTokens.filter((t) => (
    t.isHidden && (selectedChainId == null || Number(t.chainId) === Number(selectedChainId))
  )), [allTokens, selectedChainId])

  // Local filter over the hidden tokens shown above — matches token name
  // (or symbol) and contract address, case-insensitive. Same as SelectTokenOut:
  // `inputText` is what's typed, `searchText` is the query actually applied —
  // set only on search press (keyboard "search" or the icon), or cleared as
  // soon as the input is emptied.
  const [inputText, setInputText] = useState('')
  const [searchText, setSearchText] = useState('')
  const query = searchText.trim().toLowerCase()
  const filteredTokens = useMemo(() => {
    if (!query) return hiddenTokens
    return hiddenTokens.filter((t) => (
      String(t.name || '').toLowerCase().includes(query) ||
      String(t.symbol || '').toLowerCase().includes(query) ||
      lowerCase(t.contractAddress || '').includes(query)
    ))
  }, [hiddenTokens, query])

  // Paging over filteredTokens. Reset to the first page whenever the search
  // changes (done in the handler, not an effect, so there's no extra render
  // with a stale count). selectedChainId is fixed for the drawer's lifetime.
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const visibleTokens = useMemo(
    () => filteredTokens.slice(0, visibleCount),
    [filteredTokens, visibleCount]
  )
  const hasMore = visibleCount < filteredTokens.length

  const [isShowListData, setIsShowListData] = useState(false)

  useEffect(() => {
    setTimeout(() => {
      setIsShowListData(true)
    }, 300)
  }, [])

  const applySearch = (text) => {
    setSearchText(text)
    setVisibleCount(PAGE_SIZE)
  }

  const handleChangeSearch = (text) => {
    setInputText(text)
    if (!text) {
      applySearch('')
    }
  }

  const handleSearch = () => {
    Keyboard.dismiss()
    applySearch(inputText)
  }

  const handleLoadMore = () => {
    if (!hasMore) return
    setVisibleCount((prev) => prev + PAGE_SIZE)
  }

  const [heightAnchorHeader, setHeightAnchor] = useState(0)
  const [selected, setSelected] = useState(() => new Set())

  const toggleSelect = (metaKey) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(metaKey)) next.delete(metaKey)
      else next.add(metaKey)
      return next
    })
  }

  const handleShow = () => {
    selected.forEach((metaKey) => toggleTokenHidden(addr, metaKey, false))
    setSelected(new Set())
    onClose && onClose()
  }

  // Same header layout as the Other networks drawer: title + search input share
  // one blurred anchor pinned to the top, the list scrolls underneath it.
  const renderHeader = () => (
    <ContainerAnchor
      fallbackColor={Colors.BG_MAIN_DRAWER}
      onSetHeightContainer={setHeightAnchor}
    >
      <View>
        <TitleDrawer
          leftIcon={images.UIV2.icons.unHide}
          title={I18n.t('v2.hiddenTokens.title')}
          rightElement={
            selected.size > 0
              ? (
                <MyButton
                  size='small'
                  label={I18n.t('Initial.show')}
                  disableLiquidGlass
                  onPress={handleShow}
                />
              )
              : null
          }
        />
        <MyInputSearch
          placeholder={I18n.t('ExchangeScreen.selectToken')}
          value={inputText}
          onChangeText={handleChangeSearch}
          returnKeyType='search'
          onSubmitEditing={handleSearch}
          rightIcon={(
            <TouchableOpacity onPress={handleSearch} activeOpacity={1}>
              <MyIcon uri={images.UIV2.icons.search} variant='small' />
            </TouchableOpacity>
          )}
        />
      </View>
    </ContainerAnchor>
  )

  const renderEmpty = () => (
    <View style={styles.emptyWrap}>
      <MyIcon
        uri={images.UIV2.icons.noData}
        style={styles.emptyIcon}
        variant='extraLarge'
        resizeMode='contain'
      />
      <MyText variant='small' className='text-low'>
        {I18n.t(query ? 'v2.addToken.noMatching' : 'v2.hiddenTokens.empty')}
      </MyText>
    </View>
  )

  // While more pages remain, show a spinner instead of the hint so the hint
  // only appears once the real end of the list is reached.
  const renderFooter = () => (
    <View style={styles.footerWrap}>
      {hasMore
        ? <MyDotsLoading variant='small' />
        : (
          <MyText variant='small' className='text-center text-low'>
            {I18n.t('v2.hiddenTokens.footer')}
          </MyText>
        )}
    </View>
  )

  const renderItem = useCallback(({ item }) => (
    <TokenRow
      token={item}
      noChevron
      isSelected={selected.has(item.metaKey)}
      onPress={() => toggleSelect(item.metaKey)}
    />
  ), [selected])

  return (
    <MyViewPage style={styles.container}>
      {/* Title + search stay fixed at the top — only the list below scrolls. */}
      {renderHeader()}
      {ISIOS && <View style={{ height: PADDING_TOP_CONTAINER_DRAWER }} />}

      {isShowListData ? (
        <FlatList
          style={[styles.list, { paddingTop: heightAnchorHeader - PADDING_TOP_CONTAINER_DRAWER }]}
          data={visibleTokens}
          keyExtractor={(t) => t.metaKey}
          renderItem={renderItem}
          initialNumToRender={PAGE_SIZE}
          maxToRenderPerBatch={PAGE_SIZE}
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.5}
          keyboardShouldPersistTaps='handled'
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={renderEmpty}
          ListFooterComponent={renderFooter}
          contentContainerStyle={styles.listContent}
        />
      ) : (
        <View style={{ marginTop: heightAnchorHeader + getHeightHeaderDrawer(false) + pixelByHeight(40) }} className='flex items-center justify-center'>
          <MyDotsLoading variant='large' />
        </View>
      )}
    </MyViewPage>
  )
}

export default HiddenTokenList
