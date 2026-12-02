export function calendar(now = new Date(), timezone = process.env.APP_TIMEZONE || 'Europe/Berlin') {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)
  const get = (key: string) => parts.find(p => p.type === key)!.value
  const month = `${get('year')}-${get('month')}`
  const day = new Date(`${month}-${get('day')}T12:00:00Z`)
  day.setUTCDate(day.getUTCDate() + 4 - (day.getUTCDay() || 7))
  const year = day.getUTCFullYear()
  const week = Math.ceil((Math.floor((day.getTime() - Date.UTC(year, 0, 1)) / 86400000) + 1) / 7)
  return { week: `${year}-W${String(week).padStart(2, '0')}`, month }
}
export function validPeriod(kind: string, period: string) {
  if (kind === 'MOTM') return /^\d{4}-(0[1-9]|1[0-2])$/.test(period)
  if (kind !== 'MOTW' || !/^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/.test(period)) return false
  return calendar(weekStart(period), 'UTC').week === period
}
// Calendar dates are calculated at UTC noon, independent of DST and server timezone.
export function weekStart(week: string) {
  const monday = new Date(Date.UTC(Number(week.slice(0, 4)), 0, 4, 12))
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() || 7) + 1 + (Number(week.slice(-2)) - 1) * 7)
  return monday
}
export function weekMonth(week: string) {
  return weekStart(week).toISOString().slice(0, 7)
}
export function nextWeek(week: string) {
  const monday = weekStart(week)
  monday.setUTCDate(monday.getUTCDate() + 7)
  return calendar(monday, 'UTC').week
}
