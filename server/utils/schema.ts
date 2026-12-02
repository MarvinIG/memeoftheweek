import type { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'

const memeTable = (name: string) => `CREATE TABLE ${name} (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
  collection_id INTEGER NOT NULL REFERENCES collections(id), title TEXT NOT NULL, image TEXT NOT NULL,
  week TEXT, month TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, week), UNIQUE(user_id, collection_id));`
const roundTable = (name: string) => `CREATE TABLE ${name} (
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('MOTW','MOTM','FREE')),
  period TEXT NOT NULL, collection_id INTEGER UNIQUE REFERENCES collections(id),
  status TEXT NOT NULL DEFAULT 'open', opened_by INTEGER NOT NULL REFERENCES users(id), closed_at TEXT,
  UNIQUE(kind, period));`

export function initializeSchema(db: DatabaseSync, dataDir: string) {
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, username TEXT NOT NULL COLLATE NOCASE UNIQUE, password TEXT NOT NULL, roles TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS login_attempts (key TEXT PRIMARY KEY, attempts INTEGER NOT NULL, reset_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS collections (
      id INTEGER PRIMARY KEY, title TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('weekly','free')),
      week TEXT UNIQUE, status TEXT NOT NULL DEFAULT 'collecting' CHECK(status IN ('collecting','voting','closed')),
      created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CHECK((kind='weekly' AND week IS NOT NULL) OR (kind='free' AND week IS NULL)));
  `)
  const columns = db.prepare('PRAGMA table_info(memes)').all()
  if (!columns.length) {
    db.exec(memeTable('memes') + roundTable('rounds'))
  } else if (!columns.some(c => c.name === 'collection_id')) {
    // SQLite takes a consistent snapshot, including committed WAL data, before migration.
    const backup = join(dataDir, `before-collections-${Date.now()}.sqlite`)
    db.exec(`VACUUM INTO '${backup.replaceAll("'", "''")}'`)
    db.exec('PRAGMA foreign_keys=OFF; BEGIN IMMEDIATE;')
    try {
      db.exec(`INSERT OR IGNORE INTO collections(title,kind,week,status)
        SELECT 'MOTW ' || p.week, 'weekly', p.week,
          CASE WHEN r.status='open' THEN 'voting' WHEN r.status='closed' THEN 'closed' ELSE 'collecting' END
        FROM (SELECT week FROM memes UNION SELECT period FROM rounds WHERE kind='MOTW') p
        LEFT JOIN rounds r ON r.kind='MOTW' AND r.period=p.week;`)
      db.exec(memeTable('memes_new') + roundTable('rounds_new'))
      db.exec(`INSERT INTO memes_new(id,user_id,collection_id,title,image,week,month,created_at)
        SELECT m.id,m.user_id,c.id,m.title,m.image,m.week,m.month,m.created_at FROM memes m JOIN collections c ON c.week=m.week;
        INSERT INTO rounds_new(id,kind,period,collection_id,status,opened_by,closed_at)
        SELECT r.id,r.kind,r.period,c.id,r.status,r.opened_by,r.closed_at FROM rounds r
          LEFT JOIN collections c ON r.kind='MOTW' AND c.week=r.period;
        DROP TABLE rounds; DROP TABLE memes;
        ALTER TABLE memes_new RENAME TO memes; ALTER TABLE rounds_new RENAME TO rounds;`)
      if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Datenbankmigration: ungueltige Referenzen.')
      db.exec('COMMIT')
    } catch (error) { db.exec('ROLLBACK'); throw error }
    finally { db.exec('PRAGMA foreign_keys=ON') }
  }
  db.exec(`
    DROP INDEX IF EXISTS one_open_per_kind;
    CREATE TABLE IF NOT EXISTS contenders (round_id INTEGER NOT NULL REFERENCES rounds(id), meme_id INTEGER NOT NULL REFERENCES memes(id), PRIMARY KEY(round_id,meme_id));
    CREATE TABLE IF NOT EXISTS votes (round_id INTEGER NOT NULL, meme_id INTEGER NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id), PRIMARY KEY(round_id,meme_id,user_id), FOREIGN KEY(round_id,meme_id) REFERENCES contenders(round_id,meme_id));
    CREATE TABLE IF NOT EXISTS winners (round_id INTEGER NOT NULL, meme_id INTEGER NOT NULL, PRIMARY KEY(round_id,meme_id), FOREIGN KEY(round_id,meme_id) REFERENCES contenders(round_id,meme_id));
    PRAGMA user_version=1;
  `)
}
