export function calendar(now = new Date(), timezone = process.env.APP_TIMEZONE || 'Europe/Berlin') {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)
  const get = (key: string) => parts.find(p => p.type === key)!.value
  const month = `${get('year')}-${get('month')}`
  const day = new Date(`${month}-${get('day')}T12:00:00Z`)
  day.setUTCDate(day.getUTCDate() + 4 - (day.getUTCDay() || 7))
  const year = day.getUTCFullYear()
  const week = Math.ceil((((day.getTime() - Date.UTC(year, 0, 1)) / 86400000) + 1) / 7)
  return { week: `${year}-W${String(week).padStart(2, '0')}`, month }
}
export function validPeriod(kind: string, period: string) {
  if (kind === 'MOTM') return /^\d{4}-(0[1-9]|1[0-2])$/.test(period)
  if (kind !== 'MOTW' || !/^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/.test(period)) return false
  const year = Number(period.slice(0, 4)), week = Number(period.slice(-2))
  const jan4 = new Date(Date.UTC(year, 0, 4, 12))
  jan4.setUTCDate(jan4.getUTCDate() - (jan4.getUTCDay() || 7) + 1 + (week - 1) * 7)
  return calendar(jan4, 'UTC').week === period
}
