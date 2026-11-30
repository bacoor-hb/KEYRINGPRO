import moment from 'moment'

// Fields kept for each backup history row (the backup screen shows `time`).
// The history lives in unencrypted app storage, so the file content (or any
// other field) is never kept there.
const HISTORY_FIELDS = ['fileName', 'filePath', 'time']

/**
 * The part of a saved backup that goes into the history.
 * @param {object} entry
 * @returns {object}
 */
export const toBackupHistoryEntry = (entry) => {
  const row = {}
  HISTORY_FIELDS.forEach((field) => {
    if (entry?.[field] !== undefined) {
      row[field] = entry[field]
    }
  })
  return row
}

// Format of the stored `time` (kept as is so older history rows still parse).
export const BACKUP_TIME_FORMAT = 'HH:mm YYYY-MM-DD'

// How `time` is shown: the app-wide date format.
const BACKUP_TIME_DISPLAY_FORMAT = 'MM/DD/YYYY HH:mm'

/**
 * Stored backup time for display, e.g. "11:28 2026-11-25" → "11/25/2026 11:28".
 * @param {string} time - stored `time` (BACKUP_TIME_FORMAT)
 * @returns {string} the input unchanged when it does not match the stored format
 */
export const formatBackupTime = (time) => {
  const parsed = moment(time, BACKUP_TIME_FORMAT, true)
  if (!parsed.isValid()) {
    return time
  }
  return parsed.format(BACKUP_TIME_DISPLAY_FORMAT)
}
