import { createError } from 'h3'
import { db, transaction } from './store.ts'
import { validPeriod } from './calendar.ts'
import type { Kind } from '../../shared/types'
function fail(message: string, statusCode = 400): never { throw createError({ statusCode, statusMessage: message }) }
export function openRound(kind: Kind, period: string, userId: number) {
  if (!validPeriod(kind, period)) fail('Ungueltiger Zeitraum.')
  return transaction(() => {
    if (db.prepare('SELECT id FROM rounds WHERE kind=? AND (period=? OR status=?)').get(kind, period, 'open')) fail('Dieser Zeitraum existiert bereits oder ein Voting ist noch offen.', 409)
    const memes = db.prepare(`SELECT id FROM memes WHERE ${kind === 'MOTW' ? 'week' : 'month'}=?`).all(period)
    if (!memes.length) fail('Keine Memes fuer diesen Zeitraum vorhanden.')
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
