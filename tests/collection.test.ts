import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { nextWeek, weekMonth } from '../server/utils/calendar.ts'

const directory = mkdtempSync(join(tmpdir(), 'motw-collection-'))
process.env.DATA_DIR = directory
process.env.ADMIN_PASSWORD = 'a-test-password-only'
const { db, hashPassword } = await import('../server/utils/store.ts')
const { collectionWeek, uploadsLocked, openRound, closeRound, castVote, ensureWeeklyCollection } = await import('../server/utils/game.ts')
after(() => { db.close(); rmSync(directory, { recursive: true, force: true }) })
db.prepare('INSERT INTO users(username,password,roles) VALUES(?,?,?)').run('Voter', hashPassword('a-test-password-only'), '["member"]')
const at = new Date('2020-12-30T12:00:00Z')
const addMeme = (week: string) => Number(db.prepare('INSERT INTO memes(user_id,collection_id,title,image,week,month) VALUES(1,?,?,?,?,?)').run(Number(ensureWeeklyCollection(week).id), 'A meme', 'test.webp', week, weekMonth(week)).lastInsertRowid)

test('collect immediately for next ISO week after closing, including year and month rollover', () => {
  assert.equal(collectionWeek(at), '2020-W53')
  const meme = addMeme('2020-W53')
  const round = openRound('MOTW', '2020-W53', 1)
  assert.equal(collectionWeek(at), '2020-W53') // opening does not advance collection
  assert.equal(uploadsLocked(collectionWeek(at)), true)
  castVote(round, meme, 2); closeRound(round)
  assert.equal(collectionWeek(at), '2021-W01')
  assert.equal(uploadsLocked(collectionWeek(at)), false)
  assert.equal(weekMonth(collectionWeek(at)), '2021-01')
  assert.equal(nextWeek('2021-W52'), '2022-W01')
  assert.equal(weekMonth(nextWeek('2026-W48')), '2026-11')
  assert.equal(weekMonth(nextWeek('2026-W49')), '2026-12')
})

test('monthly voting does not advance or lock collection for a different Monday month', () => {
  const monthly = openRound('MOTM', '2020-12', 1)
  assert.equal(collectionWeek(at), '2021-W01')
  assert.equal(uploadsLocked(collectionWeek(at)), false)
  closeRound(monthly)
  assert.equal(collectionWeek(at), '2021-W01')
  assert.equal(uploadsLocked(collectionWeek(at)), false)
})

test('multiple completed rounds advance successively and calendar progress skips missed weeks', () => {
  addMeme('2021-W01')
  const round = openRound('MOTW', '2021-W01', 1)
  assert.equal(collectionWeek(at), '2021-W01')
  closeRound(round)
  assert.equal(collectionWeek(at), '2021-W02')
  assert.equal(collectionWeek(new Date('2021-02-01T12:00:00Z')), '2021-W05')
})
