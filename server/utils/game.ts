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
export function ensureWeeklyCollection(week: string) {
  db.prepare("INSERT OR IGNORE INTO collections(title,kind,week,status) VALUES(?,'weekly',?,?)").run(`MOTW ${week}`, week, uploadsLocked(week) ? 'closed' : 'collecting')
  return db.prepare("SELECT * FROM collections WHERE kind='weekly' AND week=?").get(week)!
}
export function createCollection(kind: 'weekly' | 'free', title: string, week: string | null, userId: number) {
  return transaction(() => {
    if (kind === 'free' && db.prepare("SELECT id FROM collections WHERE kind='free' AND title=? COLLATE NOCASE AND status!='closed'").get(title)) fail('Eine aktive freie Sammlung mit diesem Namen existiert bereits.', 409)
    if (kind === 'weekly') {
      if (!week || !validPeriod('MOTW', week)) fail('Ungueltige Kalenderwoche.')
      if (uploadsLocked(week) || db.prepare('SELECT id FROM collections WHERE week=?').get(week)) fail('Fuer diese Woche existiert bereits eine Phase oder ein Voting.', 409)
    }
    return Number(db.prepare('INSERT INTO collections(title,kind,week,created_by) VALUES(?,?,?,?)').run(title, kind, kind === 'weekly' ? week : null, userId).lastInsertRowid)
  })
}
export function closeCollection(id: number) {
  const result = db.prepare("UPDATE collections SET status='closed' WHERE id=? AND kind='free' AND status='collecting'").run(id)
  if (!result.changes) fail('Nur offene freie Sammlungen lassen sich ohne Voting schliessen.', 409)
}
export function collectionAcceptsUploads(collection: Record<string, any>) {
  return collection.status === 'collecting' && (collection.kind === 'free' || !uploadsLocked(String(collection.week)))
}
export function monthlyContenders(period: string) {
  return db.prepare(`SELECT DISTINCT m.id, r.period AS week FROM winners w
    JOIN rounds r ON r.id=w.round_id JOIN memes m ON m.id=w.meme_id
    WHERE r.kind='MOTW' AND r.status='closed' ORDER BY m.id`).all()
    .filter(m => weekMonth(String(m.week)) === period)
}
export function openRound(kind: Kind, period: string, userId: number) {
  if (kind !== 'FREE' && !validPeriod(kind, period)) fail('Ungueltiger Zeitraum.')
  return transaction(() => {
    if (db.prepare("SELECT id FROM rounds WHERE kind=? AND period=?").get(kind, period)) fail('Dieser Zeitraum existiert bereits.', 409)
    if (kind === 'MOTW' && db.prepare("SELECT id FROM rounds WHERE kind='MOTM' AND period=?").get(weekMonth(period))) fail('Das Monatsvoting fuer diese Woche wurde bereits gestartet.', 409)
    if (kind === 'MOTM') {
      const pending = db.prepare(`SELECT DISTINCT m.week FROM memes m LEFT JOIN rounds r
        ON r.kind='MOTW' AND r.period=m.week WHERE m.week IS NOT NULL AND (r.status IS NULL OR r.status!='closed')`).all()
        .some(m => weekMonth(String(m.week)) === period)
      if (pending) fail('Bitte zuerst alle Wochenvotings dieses Monats abschliessen.', 409)
    }
    const collection = kind === 'MOTW' ? ensureWeeklyCollection(period) : kind === 'FREE' ? db.prepare("SELECT * FROM collections WHERE id=? AND kind='free'").get(Number(period)) : null
    if (kind === 'FREE' && (!collection || collection.status !== 'collecting')) fail('Diese freie Sammelphase ist nicht offen.', 409)
    const memes = collection ? db.prepare('SELECT id FROM memes WHERE collection_id=?').all(Number(collection.id)) : monthlyContenders(period)
    if (!memes.length) fail(kind !== 'MOTM' ? 'Keine Memes fuer diesen Zeitraum vorhanden.' : 'Keine MOTW-Gewinner fuer diesen Monat vorhanden.')
    const id = Number(db.prepare('INSERT INTO rounds(kind,period,collection_id,opened_by) VALUES(?,?,?,?)').run(kind, period, collection ? Number(collection.id) : null, userId).lastInsertRowid)
    if (collection) db.prepare("UPDATE collections SET status='voting' WHERE id=?").run(Number(collection.id))
    const insert = db.prepare('INSERT INTO contenders(round_id,meme_id) VALUES(?,?)')
    for (const meme of memes) insert.run(id, Number(meme.id))
    return id
  })
}
function removeOpenSelfVotes(roundId: number) {
  // New rules apply to unfinished ballots; already published results are preserved.
  db.prepare('DELETE FROM votes WHERE round_id=? AND user_id=(SELECT user_id FROM memes WHERE id=votes.meme_id)').run(roundId)
}
export function closeRound(id: number) {
  transaction(() => {
    const round = db.prepare('SELECT * FROM rounds WHERE id=?').get(id)
    if (!round || round.status !== 'open') fail('Voting ist nicht offen.', 409)
    removeOpenSelfVotes(id)
    const counts = db.prepare('SELECT meme_id, COUNT(*) AS count FROM votes WHERE round_id=? GROUP BY meme_id ORDER BY count DESC').all(id)
    const max = counts[0]?.count
    for (const row of counts.filter(c => c.count === max)) db.prepare('INSERT INTO winners(round_id,meme_id) VALUES(?,?)').run(id, Number(row.meme_id))
    db.prepare("UPDATE rounds SET status='closed',closed_at=CURRENT_TIMESTAMP WHERE id=?").run(id)
    if (round.collection_id) db.prepare("UPDATE collections SET status='closed' WHERE id=?").run(Number(round.collection_id))
    if (round.kind === 'MOTW') ensureWeeklyCollection(collectionWeek())
  })
}
export function castVote(roundId: number, memeId: number, userId: number) {
  return transaction(() => {
    const round = db.prepare('SELECT * FROM rounds WHERE id=?').get(roundId)
    if (!round || round.status !== 'open') fail('Voten ist nur waehrend eines offenen Votings moeglich.', 409)
    if (!db.prepare('SELECT 1 FROM contenders WHERE round_id=? AND meme_id=?').get(roundId, memeId)) fail('Meme gehoert nicht zu diesem Voting.')
    if (db.prepare('SELECT id FROM memes WHERE id=? AND user_id=?').get(memeId, userId)) fail('Du kannst nicht fuer dein eigenes Meme stimmen.', 403)
    removeOpenSelfVotes(roundId)
    if (db.prepare('SELECT 1 FROM votes WHERE round_id=? AND meme_id=? AND user_id=?').get(roundId, memeId, userId)) {
      db.prepare('DELETE FROM votes WHERE round_id=? AND meme_id=? AND user_id=?').run(roundId, memeId, userId)
      return
    }
    const used = db.prepare('SELECT COUNT(*) AS count FROM votes WHERE round_id=? AND user_id=?').get(roundId, userId)!.count as number
    if (used >= (round.kind === 'MOTM' ? 3 : 1)) fail('Alle Stimmen vergeben. Entferne zuerst eine Stimme.', 409)
    db.prepare('INSERT INTO votes(round_id,meme_id,user_id) VALUES(?,?,?)').run(roundId, memeId, userId)
  })
}
