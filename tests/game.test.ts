import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { calendar, validPeriod, weekMonth } from '../server/utils/calendar.ts'
import { imageType } from '../server/utils/image.ts'
const directory = mkdtempSync(join(tmpdir(), 'motw-test-'))
process.env.DATA_DIR = directory
process.env.ADMIN_PASSWORD = 'a-test-password-only'
const { db, hashPassword, checkPassword, transaction } = await import('../server/utils/store.ts')
const { openRound, closeRound, castVote, ensureWeeklyCollection } = await import('../server/utils/game.ts')
after(() => { db.close(); rmSync(directory, { recursive: true, force: true }) })
const addUser = (name: string) => Number(db.prepare('INSERT INTO users(username,password,roles) VALUES(?,?,?)').run(name, hashPassword('a-test-password-only'), '["member"]').lastInsertRowid)
const user1 = addUser('Alice'), user2 = addUser('Bob'), user3 = addUser('Charlie'), user4 = addUser('Dana'), user5 = addUser('Eve')
const addMeme = (user: number, week: string, month = '2026-12') => Number(db.prepare('INSERT INTO memes(user_id,collection_id,title,image,week,month) VALUES(?,?,?,?,?,?)').run(user, Number(ensureWeeklyCollection(week).id), 'A meme', 'test.webp', week, month).lastInsertRowid)

test('Berlin calendar handles ISO week years, Monday midnight and month boundaries', () => {
  assert.deepEqual(calendar(new Date('2021-01-01T10:00:00Z')), { week: '2020-W53', month: '2021-01' })
  assert.equal(calendar(new Date('2026-12-06T22:59:59Z')).week, '2026-W49')
  assert.equal(calendar(new Date('2026-12-06T23:00:00Z')).week, '2026-W50')
  assert.equal(calendar(new Date('2026-11-30T23:00:00Z')).month, '2026-12')
  assert.equal(validPeriod('MOTW', '2021-W53'), false)
  assert.equal(validPeriod('MOTW', '2020-W53'), true)
  assert.equal(validPeriod('MOTW', '2026-W00'), false)
  assert.equal(validPeriod('MOTM', '2026-13'), false)
  assert.equal(validPeriod('MOTM', '2026-12'), true)
  assert.equal(weekMonth('2026-W49'), '2026-11') // Monday Nov 30, Sunday Dec 6
  assert.equal(weekMonth('2020-W53'), '2020-12') // Monday Dec 28, Sunday Jan 3
  assert.equal(weekMonth('2020-W01'), '2019-12') // ISO year differs from Monday's year
  assert.equal(weekMonth('2021-W01'), '2021-01')
  assert.equal(calendar(new Date('2027-01-04T10:00:00Z')).week, '2027-W01')
  assert.equal(calendar(new Date('2021-01-04T10:00:00Z')).week, '2021-W01')
})
test('passwords are salted and checked', () => {
  const a = hashPassword('password'), b = hashPassword('password')
  assert.notEqual(a, b); assert.equal(checkPassword('password', a), true); assert.equal(checkPassword('wrong', a), false)
})
test('upload file detection rejects SVG, HTML, and oversized PNG dimensions', () => {
  assert.equal(imageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), null)
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2koYAAAAASUVORK5CYII=', 'base64')
  assert.equal(imageType(png), 'png'); png.writeUInt32BE(100000000, 16); assert.equal(imageType(png), null)
})
test('one upload per user and ISO week is enforced by SQLite', () => {
  addMeme(user1, '2026-W49')
  assert.throws(() => addMeme(user1, '2026-W49'), /UNIQUE/)
  addMeme(user2, '2026-W49'); addMeme(user3, '2026-W49'); addMeme(user4, '2026-W49')
  addMeme(user1, '2026-W50')
})
test('MOTW freezes contenders, limits votes, toggles, shares ties and closes irreversibly', () => {
  const round = openRound('MOTW', '2026-W49', 1)
  assert.throws(() => openRound('MOTW', '2026-W49', 1), /existiert bereits/)
  const memes = db.prepare('SELECT meme_id FROM contenders WHERE round_id=? ORDER BY meme_id').all(round).map(m => Number(m.meme_id))
  assert.equal(memes.length, 4)
  const later = addMeme(user2, '2026-W50')
  assert.throws(() => castVote(round, later, user1), /gehoert nicht/)
  castVote(round, memes[0]!, user3)
  assert.throws(() => castVote(round, memes[1]!, user3), /Alle Stimmen/)
  castVote(round, memes[0]!, user3) // take back
  castVote(round, memes[1]!, user3)
  castVote(round, memes[0]!, user2)
  closeRound(round)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM winners WHERE round_id=?').get(round)!.n, 2)
  assert.throws(() => castVote(round, memes[0]!, user3), /nur waehrend/)
  assert.throws(() => closeRound(round), /nicht offen/)
  assert.throws(() => openRound('MOTW', '2026-W49', 1), /existiert bereits/)
})
test('MOTM allows three distinct votes, rollback preserves ballots on failure', () => {
  assert.throws(() => openRound('MOTM', '2026-12', 1), /zuerst alle Wochenvotings/)
  addMeme(user3, '2026-W50'); addMeme(user4, '2026-W50')
  const weekly = openRound('MOTW', '2026-W50', 1)
  const weeklyMemes = db.prepare('SELECT meme_id FROM contenders WHERE round_id=? ORDER BY meme_id').all(weekly)
  for (const [i, user] of [user1, user2, user3, user4].entries()) castVote(weekly, Number(weeklyMemes[(i + 1) % 4]!.meme_id), user)
  closeRound(weekly) // four joint winners qualify
  const round = openRound('MOTM', '2026-12', 1)
  const memes = db.prepare('SELECT meme_id FROM contenders WHERE round_id=? ORDER BY meme_id').all(round).map(m => Number(m.meme_id))
  assert.equal(memes.length, 4)
  for (const meme of memes.slice(0,3)) castVote(round, meme, user5)
  assert.throws(() => castVote(round, memes[3]!, user5), /Alle Stimmen/)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM votes WHERE round_id=? AND user_id=?').get(round, user5)!.n, 3)
  castVote(round, memes[0]!, user5); castVote(round, memes[3]!, user5)
  closeRound(round)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM winners WHERE round_id=?').get(round)!.n, 3)
})
test('no votes produce no winner, empty periods cannot open', () => {
  addMeme(user1, '2026-W51')
  assert.throws(() => openRound('MOTW', '2026-W51', 1), /Monatsvoting/)
  addMeme(user1, '2027-W01', '2027-01')
  const round = openRound('MOTW', '2027-W01', 1)
  closeRound(round)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM winners WHERE round_id=?').get(round)!.n, 0)
  assert.throws(() => openRound('MOTW', '2027-W02', 1), /Keine Memes/)
})
test('failed transactions roll back completely', () => {
  assert.throws(() => transaction(() => { addUser('rollback'); throw new Error('test rollback') }))
  assert.equal(db.prepare('SELECT id FROM users WHERE username=?').get('rollback'), undefined)
})

test('MOTM uses only weekly winners and the Monday month across month and year boundaries', () => {
  const decemberWinner = addMeme(user1, '2020-W53', '2021-01')
  const decemberLoser = addMeme(user2, '2020-W53', '2020-12')
  const januaryWinner = addMeme(user1, '2021-W01', '2021-01')
  const december = openRound('MOTW', '2020-W53', 1)
  castVote(december, decemberWinner, user2); closeRound(december)
  const january = openRound('MOTW', '2021-W01', 1)
  castVote(january, januaryWinner, user2); closeRound(january)
  const monthlyDecember = openRound('MOTM', '2020-12', 1)
  const candidates = (round: number) => db.prepare('SELECT meme_id FROM contenders WHERE round_id=?').all(round).map(m => Number(m.meme_id))
  assert.deepEqual(candidates(monthlyDecember), [decemberWinner])
  assert.throws(() => castVote(monthlyDecember, decemberLoser, user1), /gehoert nicht/)
  assert.throws(() => castVote(monthlyDecember, januaryWinner, user1), /gehoert nicht/)
  closeRound(monthlyDecember)
  const monthlyJanuary = openRound('MOTM', '2021-01', 1)
  assert.deepEqual(candidates(monthlyJanuary), [januaryWinner])
  closeRound(monthlyJanuary)
  assert.throws(() => openRound('MOTM', '2021-02', 1), /Keine MOTW-Gewinner/)
})
