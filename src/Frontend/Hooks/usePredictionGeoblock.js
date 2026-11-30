import { useEffect } from 'react'
import { useSelector } from 'react-redux'
import {
  GEOBLOCK_STATUS,
  selectPredictionGeoblock,
  selectPredictionGeoBlocked,
  checkPredictionGeoblock
} from 'common/polymarketGeoblock'

/**
 * Whether prediction features are geo-blocked for the current IP (Polymarket
 * geoblock, plus force-blocked countries such as VN), read from Redux
 * `predictionGeoblockRedux`. Always false while the admin switch (settings
 * others `keyring_PREDICTION_GEOBLOCK_CONFIG`) is off. The check itself runs at
 * app start (App.js); this hook only starts a new one when none has run yet or
 * every attempt failed.
 * @returns {boolean}
 */
export default function usePredictionGeoblock () {
  const geoblock = useSelector(selectPredictionGeoblock)
  const blocked = useSelector(selectPredictionGeoBlocked)

  useEffect(() => {
    if (geoblock.status === GEOBLOCK_STATUS.IDLE || geoblock.status === GEOBLOCK_STATUS.FAILED) {
      checkPredictionGeoblock()
    }
    // Mount only: a check that fails later is retried on the next visit, not in a loop.
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return blocked
}
