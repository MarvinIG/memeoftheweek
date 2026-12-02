import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { initializeSchema } from '../server/utils/schema.ts'

test('legacy migration preserves accounts, images, votes and winners, and creates a restorable backup', () => {
  const directory = mkdtempSync(join(tmpdir(), 'motw-migration-'))
  const db = new DatabaseSync(join(directory, 'memes.sqlite'))
  try {
    db.exec(`PRAGMA foreign_keys=ON;
      CREATE TABLE users(id INTEGER PRIMARY KEY,username TEXT UNIQUE,password TEXT,roles TEXT);
      INSERT INTO users VALUES(1,'Existing member','unchanged-hash','["member"]');
      CREATE TABLE memes(id INTEGER PRIMARY KEY,user_id INTEGER REFERENCES users(id),title TEXT,image TEXT,week TEXT,month TEXT,created_at TEXT,UNIQUE(user_id,week));
      INSERT INTO memes VALUES(7,1,'Existing meme','existing.webp','2026-W49','2026-12','2026-12-01');
      INSERT INTO memes VALUES(8,1,'Ongoing meme','ongoing.webp','2026-W50','2026-12','2026-12-02');
      CREATE TABLE rounds(id INTEGER PRIMARY KEY,kind TEXT CHECK(kind IN ('MOTW','MOTM')),period TEXT,status TEXT,opened_by INTEGER REFERENCES users(id),closed_at TEXT,UNIQUE(kind,period));
      INSERT INTO rounds VALUES(11,'MOTW','2026-W49','closed',1,'2026-12-02');
      INSERT INTO rounds VALUES(12,'MOTM','2026-11','closed',1,'2026-12-03');
      INSERT INTO rounds VALUES(13,'MOTW','2026-W50','open',1,NULL);
      CREATE UNIQUE INDEX one_open_per_kind ON rounds(kind) WHERE status='open';
      CREATE TABLE contenders(round_id INTEGER REFERENCES rounds(id),meme_id INTEGER REFERENCES memes(id),PRIMARY KEY(round_id,meme_id));
      CREATE TABLE votes(round_id INTEGER,meme_id INTEGER,user_id INTEGER REFERENCES users(id),PRIMARY KEY(round_id,meme_id,user_id),FOREIGN KEY(round_id,meme_id) REFERENCES contenders(round_id,meme_id));
      CREATE TABLE winners(round_id INTEGER,meme_id INTEGER,PRIMARY KEY(round_id,meme_id),FOREIGN KEY(round_id,meme_id) REFERENCES contenders(round_id,meme_id));
      INSERT INTO contenders VALUES(11,7),(12,7),(13,8); INSERT INTO votes VALUES(11,7,1),(12,7,1),(13,8,1); INSERT INTO winners VALUES(11,7),(12,7);
    `)
    initializeSchema(db, directory)
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
    const meme = db.prepare('SELECT * FROM memes WHERE id=7').get()!
    assert.equal(meme.image, 'existing.webp'); assert.equal(meme.created_at, '2026-12-01')
    const phase = db.prepare('SELECT * FROM collections WHERE id=?').get(Number(meme.collection_id))!
    assert.equal(phase.week, '2026-W49'); assert.equal(phase.kind, 'weekly'); assert.equal(phase.status, 'closed')
    assert.equal(db.prepare('SELECT collection_id FROM rounds WHERE id=11').get()!.collection_id, meme.collection_id)
    assert.equal(db.prepare('SELECT collection_id FROM rounds WHERE id=12').get()!.collection_id, null)
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM votes').get()!.n, 3)
    assert.equal(db.prepare("SELECT status FROM collections WHERE week='2026-W50'").get()!.status, 'voting')
    assert.equal(db.prepare('SELECT status FROM rounds WHERE id=13').get()!.status, 'open')
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM winners').get()!.n, 2)
    assert.equal(db.prepare('SELECT password FROM users WHERE id=1').get()!.password, 'unchanged-hash')
    initializeSchema(db, directory) // A second startup must not repeat migration.
    const backups = readdirSync(directory).filter(name => name.startsWith('before-collections-'))
    assert.equal(backups.length, 1)
    const backup = new DatabaseSync(join(directory, backups[0]!), { readOnly: true })
    try { assert.equal(backup.prepare('SELECT image FROM memes WHERE id=7').get()!.image, 'existing.webp') } finally { backup.close() }
    const first = Number(db.prepare("INSERT INTO collections(title,kind) VALUES('Free A','free')").run().lastInsertRowid)
    const second = Number(db.prepare("INSERT INTO collections(title,kind) VALUES('Free B','free')").run().lastInsertRowid)
    const insert = db.prepare('INSERT INTO memes(user_id,collection_id,title,image) VALUES(1,?,?,?)')
    insert.run(first, 'A', 'a.webp'); insert.run(second, 'B', 'b.webp')
    assert.throws(() => insert.run(first, 'duplicate', 'c.webp'), /UNIQUE/)
  } finally { db.close(); rmSync(directory, { recursive: true, force: true }) }
})
