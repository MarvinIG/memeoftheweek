import { createError } from 'h3'
import { db, transaction } from './store.ts'
import { validPeriod, weekMonth, calendar, nextWeek } from './calendar.ts'
import type { Kind } from '../../shared/types'
function fail(message: string, statusCode = 400): never { throw createError({ statusCode, statusMessage: message }) }
export function collectionWeek(now = new Date()) {
  const current = calendar(now).week
  const latest = db.prepare("SELECT period FROM rounds WHERE kind='MOTW' AND status='closed' ORDER BY period DESC LIMIT 1").get()
  const upcoming = latest ? nextWeek(String(latest.period)) : current
  return upcoming > current ? upcoming : current
}
export function uploadsLocked(week: string) {
  return !!db.prepare("SELECT id FROM rounds WHERE (kind='MOTW' AND period=?) OR (kind='MOTM' AND period=?)").get(week, weekMonth(week))
}
export function monthlyContenders(period: string) {
  return db.prepare(`SELECT DISTINCT m.id, r.period AS week FROM winners w
    JOIN rounds r ON r.id=w.round_id JOIN memes m ON m.id=w.meme_id
    WHERE r.kind='MOTW' AND r.status='closed' ORDER BY m.id`).all()
    .filter(m => weekMonth(String(m.week)) === period)
}
export function openRound(kind: Kind, period: string, userId: number) {
  if (!validPeriod(kind, period)) fail('Ungueltiger Zeitraum.')
  return transaction(() => {
    if (db.prepare('SELECT id FROM rounds WHERE kind=? AND (period=? OR status=?)').get(kind, period, 'open')) fail('Dieser Zeitraum existiert bereits oder ein Voting ist noch offen.', 409)
    if (kind === 'MOTW' && db.prepare("SELECT id FROM rounds WHERE kind='MOTM' AND period=?").get(weekMonth(period))) fail('Das Monatsvoting fuer diese Woche wurde bereits gestartet.', 409)
    if (kind === 'MOTM') {
      const pending = db.prepare(`SELECT DISTINCT m.week FROM memes m LEFT JOIN rounds r
        ON r.kind='MOTW' AND r.period=m.week WHERE r.status IS NULL OR r.status!='closed'`).all()
        .some(m => weekMonth(String(m.week)) === period)
      if (pending) fail('Bitte zuerst alle Wochenvotings dieses Monats abschliessen.', 409)
    }
    const memes = kind === 'MOTW' ? db.prepare('SELECT id FROM memes WHERE week=?').all(period) : monthlyContenders(period)
    if (!memes.length) fail(kind === 'MOTW' ? 'Keine Memes fuer diesen Zeitraum vorhanden.' : 'Keine MOTW-Gewinner fuer diesen Monat vorhanden.')
    const id = Number(db.prepare('INSERT INTO rounds(kind,period,opened_by) VALUES(?,?,?)').run(kind, period, userId).lastInsertRowid)
    const insert = db.prepare('INSERT INTO contenders(round_id,meme_id) VALUES(?,?)')
    for (const meme of memes) insert.run(id, Number(meme.id))
    return id
  })
}
export function closeRound(id: number) {
  transaction(() => {
    const round = db.prepare('SELECT * FROM rounds WHERE id=?').get(id)
    if (!round || round.status !== 'open') fail('Voting ist nicht offen.', 409)
    const counts = db.prepare('SELECT meme_id, COUNT(*) AS count FROM votes WHERE round_id=? GROUP BY meme_id ORDER BY count DESC').all(id)
    const max = counts[0]?.count
    for (const row of counts.filter(c => c.count === max)) db.prepare('INSERT INTO winners(round_id,meme_id) VALUES(?,?)').run(id, Number(row.meme_id))
    db.prepare("UPDATE rounds SET status='closed',closed_at=CURRENT_TIMESTAMP WHERE id=?").run(id)
  })
}
export function castVote(roundId: number, memeId: number, userId: number) {
  return transaction(() => {
    const round = db.prepare('SELECT * FROM rounds WHERE id=?').get(roundId)
    if (!round || round.status !== 'open') fail('Voten ist nur waehrend eines offenen Votings moeglich.', 409)
    if (!db.prepare('SELECT 1 FROM contenders WHERE round_id=? AND meme_id=?').get(roundId, memeId)) fail('Meme gehoert nicht zu diesem Voting.')
    if (db.prepare('SELECT 1 FROM votes WHERE round_id=? AND meme_id=? AND user_id=?').get(roundId, memeId, userId)) {
      db.prepare('DELETE FROM votes WHERE round_id=? AND meme_id=? AND user_id=?').run(roundId, memeId, userId)
      return
    }
    const used = db.prepare('SELECT COUNT(*) AS count FROM votes WHERE round_id=? AND user_id=?').get(roundId, userId)!.count as number
    if (used >= (round.kind === 'MOTW' ? 1 : 3)) fail('Alle Stimmen vergeben. Entferne zuerst eine Stimme.', 409)
    db.prepare('INSERT INTO votes(round_id,meme_id,user_id) VALUES(?,?,?)').run(roundId, memeId, userId)
  })
}
