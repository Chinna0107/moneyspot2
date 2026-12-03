const IST_OFFSET_MS = 5.5 * 3600000

const toUtcTimestampParam = (utcMs) => new Date(utcMs).toISOString().slice(0, 23)

/**
 * Returns IST calendar dates and exact UTC timestamp boundary strings
 * (without timezone offset) so PostgreSQL compares directly against
 * TIMESTAMP WITHOUT TIME ZONE columns using B-tree indexes.
 */
const getIstDateBounds = (nowMs = Date.now()) => {
  const istNow = new Date(nowMs + IST_OFFSET_MS)
  const y = istNow.getUTCFullYear()
  const m = istNow.getUTCMonth()
  const d = istNow.getUTCDate()
  const dayOfWeek = istNow.getUTCDay() // 0=Sun..6=Sat

  const today = istNow.toISOString().split('T')[0]
  const yesterday = new Date(istNow.getTime() - 86400000).toISOString().split('T')[0]
  const monthStartDate = `${today.slice(0, 7)}-01`

  const todayStartMs = Date.UTC(y, m, d) - IST_OFFSET_MS
  const tomorrowStartMs = todayStartMs + 86400000
  const yesterdayStartMs = todayStartMs - 86400000
  const monthStartMs = Date.UTC(y, m, 1) - IST_OFFSET_MS
  const weekOffsetDays = (dayOfWeek + 6) % 7 // Monday-based week
  const weekStartMs = todayStartMs - weekOffsetDays * 86400000
  const weekAgoStartMs = todayStartMs - 7 * 86400000
  const monthAgoStartMs = todayStartMs - 30 * 86400000
  const earliestMs = Math.min(monthStartMs, yesterdayStartMs, weekStartMs)

  return {
    today,
    yesterday,
    monthStartDate,
    month: m + 1,
    year: y,
    todayStart: toUtcTimestampParam(todayStartMs),
    tomorrowStart: toUtcTimestampParam(tomorrowStartMs),
    yesterdayStart: toUtcTimestampParam(yesterdayStartMs),
    monthStart: toUtcTimestampParam(monthStartMs),
    weekStart: toUtcTimestampParam(weekStartMs),
    weekAgoStart: toUtcTimestampParam(weekAgoStartMs),
    monthAgoStart: toUtcTimestampParam(monthAgoStartMs),
    earliestStart: toUtcTimestampParam(earliestMs),
  }
}

/**
 * Converts inclusive YYYY-MM-DD IST date strings (from, to) into a half-open
 * UTC timestamp interval [start, end) for index-friendly `>= start AND < end` filters.
 */
const getIstRangeBounds = (fromDate, toDate) => {
  const parseYmd = (str) => {
    const [yy, mm, dd] = String(str).slice(0, 10).split('-').map(Number)
    if (!yy || !mm || !dd) return null
    return Date.UTC(yy, mm - 1, dd) - IST_OFFSET_MS
  }

  const fromMs = fromDate ? parseYmd(fromDate) : null
  const toMs = toDate ? parseYmd(toDate) : null

  return {
    start: fromMs !== null ? toUtcTimestampParam(fromMs) : null,
    endExclusive: toMs !== null ? toUtcTimestampParam(toMs + 86400000) : null,
  }
}

module.exports = {
  IST_OFFSET_MS,
  toUtcTimestampParam,
  getIstDateBounds,
  getIstRangeBounds,
}
