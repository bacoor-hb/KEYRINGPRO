import React from 'react'
import { View } from 'react-native'
import I18n from 'assets/Lang'
import images from 'assets/Image'
import { formatDate, formatNumberBro } from 'common/function'
import { KEYRING_ONE_ORDER_SIDE, KEYRING_ONE_ORDER_STATUS } from 'common/constants/keyringOne'
import MyText from 'frontend/Components/UI/MyText'
import MyIcon from 'frontend/Components/UI/MyIcon'
import MyNumber from 'frontend/Components/UI/MyNumber'
import FiatBalance from 'frontend/Components/UI/FiatBalance'
import TokenIconWithChain from 'frontend/Components/UI/TokenIconWithChain'
import MyLinearGradient from 'frontend/Components/UI/MyLinearGradient'
import { useKeyringOneChainIcon, useKeyringOneTokenPrice } from 'frontend/Hooks/useKeyringOneTrading'
import styles from './styles'

const STATUS_ICON = {
  [KEYRING_ONE_ORDER_STATUS.FILLED]: images.UIV2.icons.success,
  [KEYRING_ONE_ORDER_STATUS.PLACED]: images.UIV2.icons.limitOrderPlaced
}

/**
 * Label on the left, value on the right.
 * @param {string} label
 * @param {string} [value] - plain text value
 * @param {React.ReactNode} [children] - custom value (e.g. a formatted amount), instead of `value`
 * @param {boolean} [isBold]
 */
const InfoRow = ({ label, value, children, isBold }) => (
  <View style={styles.rowBetween}>
    <MyText className='text-low'>{label}</MyText>
    {children || (
      <MyText
        style={styles.value}
        fontWeight={isBold ? 700 : 400}
      >
        {value}
      </MyText>
    )}
  </View>
)

/**
 * Token amount of an order, formatted like the token list (thousand separators, no trailing zeros).
 * @param {{ amount: string, symbol: string }} token
 */
const renderAmount = (token) => (
  <MyNumber
    value={token?.amount || 0}
    fractionDigits={6}
    suffix={` ${token?.symbol || ''}`}
    style={styles.value}
  />
)

/**
 * One KEYRING ONE limit order (date, side, token with its price and 24h change, status,
 * amounts).
 * Shared by the push detail drawer and the limit order list.
 * @param {object} order - app order shape (toKeyringOneOrder in KeyringOneService)
 * @param {boolean} [boxed] - standard gradient box with border (on the black screen
 *        background of the list); default is the flat dark card used inside a drawer
 */
const KeyringOneOrderCard = ({ order, boxed = false }) => {
  // Also for a chain the app does not know (Keyring chain catalog).
  const chainIcon = useKeyringOneChainIcon(order?.chainId)
  const tokenPrice = useKeyringOneTokenPrice(order)
  if (!order) return null

  const isSell = order.side === KEYRING_ONE_ORDER_SIDE.SELL
  // The token the order is "about": what you sell on a sell order, what you buy on a buy order.
  const mainToken = isSell ? order.sellToken : order.buyToken
  const statusIcon = STATUS_ICON[order.status]
  // Same colours as the token detail screen: green up (0 included), red down.
  const changeStyle = tokenPrice?.change24hPct >= 0 ? styles.up : styles.down

  const content = (
    <>
      <View style={styles.rowBetween}>
        <MyText className='text-low'>{formatDate(order.createdAt, 'MM/DD/YYYY HH:mm')}</MyText>
        <MyText
          style={styles.side}
          fontWeight={700}
          className={isSell ? 'text-red' : 'text-green'}
        >
          {I18n.t(isSell ? 'KeyringOne.sell' : 'KeyringOne.buy')}
        </MyText>
      </View>

      <View style={styles.tokenRow}>
        <TokenIconWithChain
          tokenIconUri={mainToken?.icon}
          chainIconUrl={chainIcon}
        />
        <View style={styles.tokenInfo}>
          <MyText
            variant='subTitle'
            fontWeight={700}
          >
            {mainToken?.symbol || ''}
          </MyText>
          {/* Always one line tall, so the card keeps its height while the price loads. */}
          <View style={styles.priceRow}>
            {tokenPrice
              ? (
                <>
                  {/* Price and 24h change formatted as on the token detail screen. */}
                  <FiatBalance
                    valueUSD={tokenPrice.priceUsd}
                    dynamicDecimals
                    style={changeStyle}
                  />
                  <MyText
                    variant='small'
                    style={changeStyle}
                  >
                    /
                  </MyText>
                  <MyNumber
                    value={tokenPrice.change24hPct}
                    fractionDigits={2}
                    fixedDecimals
                    signed
                    suffix='%'
                    style={changeStyle}
                  />
                </>
              )
              : <MyText>{' '}</MyText>}
          </View>
        </View>
        {!!statusIcon && (
          <MyIcon
            variant='small'
            uri={statusIcon}
          />
        )}
      </View>

      <InfoRow
        label={I18n.t('KeyringOne.orderId')}
        value={`#${order.id}`}
      />
      <InfoRow
        isBold
        label={I18n.t('KeyringOne.limitPrice')}
        value={`$${formatNumberBro(order.limitPriceUsd, 2)}`}
      />
      <InfoRow label={I18n.t('KeyringOne.sell')}>
        {renderAmount(order.sellToken)}
      </InfoRow>
      <InfoRow label={I18n.t('KeyringOne.buy')}>
        {renderAmount(order.buyToken)}
      </InfoRow>
    </>
  )

  if (boxed) {
    // List rows mount after the data loads and hold native images → disableClip (a clipping
    // layer over native images is not safe to recycle on the New Architecture).
    return (
      <MyLinearGradient
        disableClip
        style={styles.card}
      >
        {content}
      </MyLinearGradient>
    )
  }

  return (
    <View
      style={styles.card}
      className='bg-box-secondary'
    >
      {content}
    </View>
  )
}

export default KeyringOneOrderCard
