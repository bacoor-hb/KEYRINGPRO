import React from 'react'
import { View, StyleSheet } from 'react-native'
import BigNumber from 'bignumber.js'
import { AreaChart, LineChart } from 'react-native-svg-charts'
import * as shape from 'd3-shape'
import { Defs, LinearGradient, Stop } from 'react-native-svg'
import { isEmpty } from 'lodash'
import MyViewPage from 'frontend/Components/UI/MyViewPage'
import MyText from 'frontend/Components/UI/MyText'
import MyTextTicker from 'frontend/Components/UI/MyTextTicker'
import MyDotsLoading from 'frontend/Components/UI/MyDotsLoading'
import MyIcon from 'frontend/Components/UI/MyIcon'
import TitleDrawer from 'frontend/Components/UI/TitleDrawer'
import { ImageRender } from 'frontend/Components/Common/ImageRender'
import TokenIconWithChain from 'frontend/Components/UI/TokenIconWithChain'
import ScrollViewBlurHeader from 'frontend/Components/UI/ScrollViewBlurHeader'
import images from 'assets/Image'
import I18n from 'assets/Lang'
import ReduxService from 'common/redux'
import { comparePrice, getCurrencySymbolData, getFlatSeriesDomain, splitDecimalNumber } from 'common/function'
import { Colors, pixelByHeight, pixelByWidth, sizeImageSquare } from 'common/styles'
import { STATUS_RANGE } from 'common/constants/app'
import { useGetMultisigLpChart, useGetMultisigPositionInfo } from 'frontend/Hooks/useMultisigPositionDetail'
import useGetPositionNftName from 'frontend/Hooks/useGetPositionNftName'
import styles, { GRID_LINE_COUNT } from '../DetailPool/styles'

// Position detail for the multisig flow. Same layout as DetailPool, but its own data:
//   1. lp-chart (multisig backend) for the liquidity chart
//   2. positions/tick-detail, requested once the chart has loaded, for the range meter
// Unlike DetailPool, missing range info doesn't blank the drawer — the chart still shows
// and the range section is simply left out until the info endpoint returns data.

const CHART_INSET = { top: pixelByHeight(14), bottom: pixelByHeight(14) }

const renderChartGrid = () => (
  <View style={styles.chartGridLines}>
    {Array.from({ length: GRID_LINE_COUNT }, (_, index) => (
      <View key={index} style={styles.chartGridRow}>
        <View style={[styles.chartGridLine, index === GRID_LINE_COUNT - 1 && styles.chartGridLineFloor]} />
      </View>
    ))}
  </View>
)

const MultisigDetailPool = ({ item, tokenInfo0, tokenInfo1 }) => {
  const currencyRedux = ReduxService.getCurrencyRedux()
  const fiatRateRedux = ReduxService.getFiatRateRedux()
  const { symbol: currencySymbol, position: currencyPosition } = getCurrencySymbolData(currencyRedux)
  const currencyPrefix = currencyPosition === 'prefix' ? currencySymbol : ''
  const currencySuffix = currencyPosition === 'suffix' ? ` ${currencySymbol}` : ''

  const { data: dataHistoryLiquidityPool, isLoading: isLoadingChart, isFetched: isChartFetched } = useGetMultisigLpChart(item)
  const { data: positionLiquidityInfoData, isSettled: isPositionInfoSettled } = useGetMultisigPositionInfo(item, { enabled: isChartFetched })
  const hasPositionInfo = !isEmpty(positionLiquidityInfoData)

  const { token0Percentage, token1Percentage, rangeStatus, percentMinTick, percentMaxTick, token0OriginalPercentage } = positionLiquidityInfoData || {}

  // Subtitle from the V4 position NFT name, same order as DetailPool:
  //   "Uniswap - 0.49% - DRV/USDC - 2.3311<>2.5711" → "DRV/USDC 0.49% - 2.3311<>2.5711"
  // A dynamic-fee hook pool shows "Dynamic" in place of the %. Until the name loads (or
  // where it can't be read), the pair from the token details stands in.
  const { data: positionNftName } = useGetPositionNftName(item?.chainId, item?.tokenId, item?.type, item?.owner, item?.protocol)
  const symbolToken0 = tokenInfo0?.symbolOnchain || tokenInfo0?.auditGoplus?.token_symbol || tokenInfo0?.symbol || item?.token0?.symbol
  const symbolToken1 = tokenInfo1?.symbolOnchain || tokenInfo1?.auditGoplus?.token_symbol || tokenInfo1?.symbol || item?.token1?.symbol
  const rangeSubtitleParts = []
  const pairLabel = positionNftName?.pair || (symbolToken0 && symbolToken1 ? `${symbolToken0}/${symbolToken1}` : '')
  if (pairLabel) rangeSubtitleParts.push(pairLabel)
  if (positionNftName?.feePercent) rangeSubtitleParts.push(`${positionNftName.feePercent}%`)
  else if (positionNftName?.isDynamicFee) rangeSubtitleParts.push('Dynamic')
  let rangeSubtitle = rangeSubtitleParts.join(' ')
  if (positionNftName?.range) {
    rangeSubtitle = rangeSubtitle ? `${rangeSubtitle} - ${positionNftName.range}` : positionNftName.range
  }

  // Out-of-range arrow side — see DetailPool.
  const isOutRange = rangeStatus === STATUS_RANGE.OUT_RANGE
  const isBelowRange = isOutRange && Number(token0Percentage) === 0
  const isAboveRange = isOutRange && Number(token1Percentage) === 0
  const token0PercentageSplit = splitDecimalNumber(token0Percentage)
  const token1PercentageSplit = splitDecimalNumber(token1Percentage)
  const TITLE_RANGE = {
    [STATUS_RANGE.FULL_RANGE]: I18n.t('liquidityManagementScreen.fullRange'),
    [STATUS_RANGE.IN_RANGE]: I18n.t('v2.liquidity.inRange'),
    [STATUS_RANGE.OUT_RANGE]: ''
  }

  const statusChangePriceQuantityLiquidity = comparePrice(dataHistoryLiquidityPool?.[dataHistoryLiquidityPool?.length - 1], dataHistoryLiquidityPool?.[0])
  const colorLine = statusChangePriceQuantityLiquidity === 'NO_CHANGE' ? 'white' : statusChangePriceQuantityLiquidity === 'UP' ? '#00C365' : '#FF3D4A'
  const chartFillColor = statusChangePriceQuantityLiquidity === 'NO_CHANGE' ? '#757578' : statusChangePriceQuantityLiquidity === 'UP' ? '#0E5D3A' : '#752A2E'

  const quantityLiquidityStartTemp = (dataHistoryLiquidityPool?.[0] || 0) * fiatRateRedux
  const quantityStartLiquidity = splitDecimalNumber(BigNumber(quantityLiquidityStartTemp).decimalPlaces(8))
  const quantityLiquidityEndTemp = (item?.fiatAmountLiquidity || 0) * fiatRateRedux
  const quantityEndLiquidity = splitDecimalNumber(BigNumber(quantityLiquidityEndTemp).decimalPlaces(8))

  const hasChart = dataHistoryLiquidityPool?.length > 1
  const chartValueMin = hasChart ? Math.min(...dataHistoryLiquidityPool) : 0
  const chartValueMax = hasChart ? Math.max(...dataHistoryLiquidityPool) : 0
  const { isFlat: isFlatChart, gridMin, gridMax } = getFlatSeriesDomain(chartValueMin, chartValueMax)

  // One loader across both requests (the info request starts only after the chart's), so
  // the drawer doesn't flash content between them. Saved data skips it, as in DetailPool.
  // Empty state only when neither request produced anything to show.
  const isLoadingAll = isLoadingChart || !isPositionInfoSettled
  const isEmptyData = !isLoadingAll && !hasChart && !hasPositionInfo

  return (
    <MyViewPage isUseDrawer style={styles.container}>
      <TitleDrawer
        absolute
        hasBlur
        containerConfig={{ style: styles.sectionPadding }}
        title={(
          <View style={styles.flex1}>
            <MyText variant='subTitle'>{item?.tokenId}</MyText>
          </View>
        )}
        leftIcon={<TokenIconWithChain tokenIconUri={images.icUniswapV3} chainId={item?.chainId} />}
      />

      {isLoadingAll
        ? (
          <View style={styles.fullScreenState}>
            <MyDotsLoading variant='small' />
          </View>
        )
        : isEmptyData
          ? (
            <View style={styles.fullScreenState}>
              <MyIcon uri={images.UIV2.icons.noData} variant='extraLarge' style={styles.emptyIcon} resizeMode='contain' />
              <MyText variant='small' className='text-low'>{I18n.t('v2.selectToken.noData')}</MyText>
            </View>
          )
          : (
            <ScrollViewBlurHeader
              style={{
                paddingTop: pixelByHeight(8)
              }}
              isUseDrawer
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.scrollContent}>
              {/* Range meter — same markup as DetailPool; shown once range info exists. */}
              {hasPositionInfo && (
                <>
                  <View style={styles.section}>
                    <MyText variant='subTitle'>{I18n.t('v2.liquidity.range')}</MyText>
                    <MyTextTicker
                      scroll={false}
                      style={{
                        opacity: rangeSubtitle ? 1 : 0
                      }}
                      className='text-medium'>{rangeSubtitle || ''}</MyTextTicker>
                    <View style={styles.rangeMeterBox}>
                      {rangeStatus === STATUS_RANGE.FULL_RANGE && (
                        <View
                          style={{
                            gap: pixelByHeight(4)
                          }}>
                          <View style={styles.fullRangeRow}>
                            <ImageRender style={styles.imgIconToken} uri={tokenInfo0?.icon_image} uriDefault={images.UIV2.icons.unknowToken} resizeMode='contain' />
                            <MyText variant='small' style={styles.textStatusRange}>{TITLE_RANGE[rangeStatus]}</MyText>
                            <ImageRender style={styles.imgIconToken} uri={tokenInfo1?.icon_image} uriDefault={images.UIV2.icons.unknowToken} resizeMode='contain' />
                          </View>
                          <View style={[styles.rangeTrackBorder, { marginTop: pixelByHeight(10) }]}>
                            <View style={[styles.rangeSegment, { backgroundColor: Colors.WHITE }]} />
                          </View>
                        </View>
                      )}

                      {(rangeStatus === STATUS_RANGE.IN_RANGE || rangeStatus === STATUS_RANGE.OUT_RANGE) && (
                        <View style={{ marginVertical: pixelByHeight(10), marginTop: pixelByHeight(17) }}>
                          <View style={[styles.rangeTrackBorder, { marginVertical: pixelByHeight(10) }]}>
                            {/* left */}
                            <View style={{ flex: 1 }}>
                              <View style={[styles.rangeSegment, { width: '100%', borderTopEndRadius: 0, borderBottomEndRadius: 0 }]} />
                              {isBelowRange && (
                                <View style={{ position: 'absolute', top: pixelByHeight(7), left: `${100 - percentMinTick}%`, marginLeft: -sizeImageSquare(13) / 2 }}>
                                  <ImageRender style={styles.arrowRange} uri={images.ic_arrow_up_range_Darkmode} resizeMode='contain' />
                                </View>
                              )}
                            </View>
                            {/* center */}
                            <View style={{ flex: 1, alignItems: 'flex-start', justifyContent: 'flex-start', position: 'relative' }}>
                              <View style={{ position: 'absolute', top: -pixelByHeight(38), left: 0, height: pixelByHeight(86), display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: pixelByWidth(83), transform: [{ translateX: pixelByWidth(41) * -1 }] }}>
                                <ImageRender style={styles.imgIconToken} uri={tokenInfo0?.icon_image} uriDefault={images.UIV2.icons.unknowToken} resizeMode='contain' />
                                <MyText>
                                  <MyText>{token0PercentageSplit.first}</MyText>
                                  <MyText>{token0PercentageSplit.decimal}%</MyText>
                                </MyText>
                              </View>
                              <View style={{ position: 'absolute', top: -pixelByHeight(38), right: 0, height: pixelByHeight(86), display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: pixelByWidth(83), transform: [{ translateX: pixelByWidth(41) }] }}>
                                <ImageRender style={styles.imgIconToken} uri={tokenInfo1?.icon_image} uriDefault={images.UIV2.icons.unknowToken} resizeMode='contain' />
                                <MyText>
                                  <MyText>{token1PercentageSplit.first}</MyText>
                                  <MyText>{token1PercentageSplit.decimal}%</MyText>
                                </MyText>
                              </View>
                              <View style={{ position: 'absolute', top: -pixelByHeight(38), width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                <MyText variant='small' style={styles.textStatusRange}>{TITLE_RANGE[rangeStatus]}</MyText>
                              </View>

                              {rangeStatus === STATUS_RANGE.IN_RANGE && token0OriginalPercentage && (
                                <View style={{ position: 'absolute', left: `${token0OriginalPercentage}%`, top: -pixelByHeight(5) - pixelByHeight(5) }}>
                                  <View style={{ backgroundColor: Colors.WHITE, height: pixelByHeight(7), width: pixelByWidth(2) }} />
                                </View>
                              )}

                              <View style={[styles.rangeSegment, { width: '100%', backgroundColor: Colors.WHITE, borderRadius: pixelByHeight(5), maxHeight: pixelByHeight(5) }]} />

                              {rangeStatus === STATUS_RANGE.IN_RANGE && (
                                <View style={{ position: 'absolute', top: pixelByHeight(7), left: `${token0Percentage}%`, marginLeft: -sizeImageSquare(13) / 2 }}>
                                  <ImageRender style={styles.arrowRange} uri={images.ic_arrow_up_range_Darkmode} resizeMode='contain' />
                                </View>
                              )}
                            </View>
                            {/* right */}
                            <View style={{ flex: 1 }}>
                              <View style={[styles.rangeSegment, { width: '100%', borderTopStartRadius: 0, borderBottomStartRadius: 0 }]} />
                              {isAboveRange && (
                                <View style={{ position: 'absolute', top: pixelByHeight(7), left: `${percentMaxTick}%`, marginLeft: -sizeImageSquare(13) / 2 }}>
                                  <ImageRender style={styles.arrowRange} uri={images.ic_arrow_up_range_Darkmode} resizeMode='contain' />
                                </View>
                              )}
                            </View>
                          </View>
                        </View>
                      )}
                    </View>
                  </View>

                  <View
                    style={{
                      paddingTop: pixelByHeight(10)
                    }}
                  >
                    <View style={styles.divider} />
                  </View>
                </>
              )}

              {/* Liquidity chart */}
              <View
                style={[styles.section, {
                  marginBottom: pixelByHeight(18.5)
                }]}>
                <MyText variant='subTitle'>{I18n.t('liquidityManagementScreen.liquidityChart')}</MyText>
                <View>
                  {hasChart && (
                    <View style={styles.chartLabels}>
                      <MyText className='text-medium'>{currencyPrefix}{quantityStartLiquidity.first}{currencySuffix}</MyText>
                      <MyText className='text-medium'>{currencyPrefix}{quantityEndLiquidity.first}{currencySuffix}</MyText>
                    </View>
                  )}
                  {hasChart
                    ? (
                      <View style={styles.chartWrap}>
                        {renderChartGrid()}
                        <AreaChart
                          start={isFlatChart ? gridMin : chartValueMin}
                          gridMin={gridMin}
                          gridMax={gridMax}
                          style={styles.chart}
                          data={dataHistoryLiquidityPool}
                          svg={{ fill: 'url(#gradientMultisigLiquidity)' }}
                          curve={shape.curveCatmullRom}
                          contentInset={CHART_INSET}
                          animate
                          animationDuration={1000}
                        >
                          <Defs>
                            <LinearGradient id='gradientMultisigLiquidity' x1='0%' y1='0%' x2='0%' y2='100%'>
                              <Stop offset='0%' stopColor={chartFillColor} stopOpacity='0.9' />
                              <Stop offset='50%' stopColor={chartFillColor} stopOpacity='0.8' />
                              <Stop offset='100%' stopColor={chartFillColor} stopOpacity='0' />
                            </LinearGradient>
                          </Defs>
                        </AreaChart>
                        <LineChart
                          style={StyleSheet.absoluteFill}
                          data={dataHistoryLiquidityPool}
                          gridMin={gridMin}
                          gridMax={gridMax}
                          svg={{ stroke: colorLine, strokeWidth: pixelByWidth(2) }}
                          curve={shape.curveCatmullRom}
                          contentInset={CHART_INSET}
                          animate
                          animationDuration={1000}
                        />
                      </View>
                    )
                    : (
                      <View style={styles.chartWrap}>
                        {renderChartGrid()}
                      </View>
                    )}
                </View>
              </View>
            </ScrollViewBlurHeader>
          )}
    </MyViewPage>
  )
}

export default MultisigDetailPool
