import { DatabaseSync } from 'node:sqlite'
import { validateText } from './protocol.js'

export class InboxStore {
  constructor(path, settings, { now = Date.now } = {}) {
    this.settings = settings
    this.now = now
    this.db = new DatabaseSync(path)
    try {
      this.db.exec('PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; PRAGMA busy_timeout=1000; PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON;')
      const pageSize = this.db.prepare('PRAGMA page_size').get().page_size
      this.db.exec(`PRAGMA max_page_count=${Math.floor(settings.maxDatabaseMiB * 1048576 / pageSize)};`)
      this.db.exec(`CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY, received_at INTEGER NOT NULL, text TEXT NOT NULL) STRICT;
        CREATE INDEX IF NOT EXISTS messages_received_at ON messages(received_at);
        CREATE TABLE IF NOT EXISTS usage (minute INTEGER PRIMARY KEY, accepted INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0) STRICT;`)
    } catch (error) { this.db.close(); throw error }
  }

  // Aggregate counters contain no network addresses, keys or sender identifiers.
  attempt() {
    const now = this.now()
    const minute = Math.floor(now / 60000)
    this.db.exec('BEGIN IMMEDIATE')
    try {
      this.db.prepare('DELETE FROM usage WHERE minute < ?').run(minute - 2880)
      const count = this.db.prepare('SELECT coalesce(sum(attempts),0) AS n FROM usage WHERE minute >= ?').get(minute - 60).n
      if (count >= this.settings.hourlyAttempts) { this.db.exec('COMMIT'); return false }
      this.db.prepare('INSERT INTO usage(minute,attempts) VALUES(?,1) ON CONFLICT(minute) DO UPDATE SET attempts=attempts+1').run(minute)
      this.db.exec('COMMIT')
      return true
    } catch (error) { this.db.exec('ROLLBACK'); throw error }
  }

  accept(text) {
    text = validateText(text, this.settings.maxTextBytes)
    const now = this.now()
    const minute = Math.floor(now / 60000)
    const day = Math.floor(now / 86400000) * 86400000
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const inWindow = this.db.prepare('SELECT count(*) AS n FROM messages WHERE received_at > ?').get(now - this.settings.windowMinutes * 60000).n
      // Daily aggregate survives message deletion and restart.
      const today = this.db.prepare('SELECT coalesce(sum(accepted),0) AS n FROM usage WHERE minute >= ?').get(Math.floor(day / 60000)).n
      const windowAccepted = this.db.prepare('SELECT coalesce(sum(accepted),0) AS n FROM usage WHERE minute >= ?').get(minute - this.settings.windowMinutes).n
      let code = null
      if (Math.max(inWindow, windowAccepted) >= this.settings.windowLimit) code = 'window_limit'
      else if (today >= this.settings.dailyLimit) code = 'daily_limit'
      else if (this.db.prepare('SELECT count(*) AS n FROM messages').get().n >= this.settings.maxMessages) code = 'inbox_full'
      if (code) { this.db.exec('COMMIT'); return { ok: false, code } }
      const result = this.db.prepare('INSERT INTO messages(received_at,text) VALUES(?,?)').run(now, text)
      this.db.prepare('INSERT INTO usage(minute,accepted) VALUES(?,1) ON CONFLICT(minute) DO UPDATE SET accepted=accepted+1').run(minute)
      this.db.exec('COMMIT')
      return { ok: true, id: Number(result.lastInsertRowid), receivedAt: now }
    } catch (error) { this.db.exec('ROLLBACK'); throw error }
  }

  list({ before, after, limit = 50 } = {}) {
    if (before !== undefined && after !== undefined) throw new Error('invalid_pagination')
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new Error('invalid_pagination')
    if (after !== undefined) {
      if (!Number.isSafeInteger(after) || after < 0) throw new Error('invalid_pagination')
      return this.db.prepare('SELECT id, received_at AS receivedAt, text FROM messages WHERE id > ? ORDER BY id ASC LIMIT ?').all(after, limit)
    }
    before ??= Number.MAX_SAFE_INTEGER
    if (!Number.isSafeInteger(before) || before < 1) throw new Error('invalid_pagination')
    return this.db.prepare('SELECT id, received_at AS receivedAt, text FROM messages WHERE id < ? ORDER BY id DESC LIMIT ?').all(before, limit)
  }

  close() { this.db.close() }
}
