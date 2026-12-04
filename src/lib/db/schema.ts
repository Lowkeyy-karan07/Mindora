import type Database from 'better-sqlite3';

export const DEMO_USER_ID = 'demo-user';

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS checkins (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  mood TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  checkin_id TEXT,
  activity_id TEXT NOT NULL,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  completed INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (checkin_id) REFERENCES checkins(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS feedback (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  rating TEXT NOT NULL,
  mood TEXT,
  distress_before INTEGER,
  distress_after INTEGER,
  uncomfortable INTEGER NOT NULL DEFAULT 0,
  stopped_early INTEGER NOT NULL DEFAULT 0,
  helped_concern TEXT,
  theme TEXT,
  time_context TEXT,
  delayed_rating TEXT,
  delayed_at TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS journal_entries (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  prompt TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS user_preferences (
  user_id TEXT PRIMARY KEY,
  saved_activity_ids TEXT NOT NULL DEFAULT '[]',
  disliked_activity_ids TEXT NOT NULL DEFAULT '[]',
  excluded_activity_ids TEXT NOT NULL DEFAULT '[]',
  excluded_types TEXT NOT NULL DEFAULT '[]',
  preferred_duration INTEGER,
  preferred_guidance_length TEXT,
  followup_delay_minutes INTEGER NOT NULL DEFAULT 15,
  followup_opt_in INTEGER NOT NULL DEFAULT 0,
  sleep_start_hour INTEGER,
  sleep_end_hour INTEGER,
  night_auto_suggest INTEGER NOT NULL DEFAULT 0,
  reminders_enabled INTEGER NOT NULL DEFAULT 1,
  morning_brief_hour INTEGER NOT NULL DEFAULT 8,
  event_reminder_minutes_before INTEGER NOT NULL DEFAULT 60,
  browser_notifications_enabled INTEGER NOT NULL DEFAULT 0,
  learning_reset_at TEXT,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS pending_followups (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  activity_id TEXT NOT NULL,
  due_at TEXT NOT NULL,
  dismissed INTEGER NOT NULL DEFAULT 0,
  answered_at TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS parked_thoughts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  raw_concern TEXT NOT NULL,
  approved_summary TEXT NOT NULL,
  saved_context TEXT,
  next_step TEXT,
  status TEXT NOT NULL DEFAULT 'parked',
  sleep_window_used INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS prepare_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  event_type TEXT NOT NULL,
  event_datetime TEXT,
  main_concern TEXT NOT NULL,
  preparation_goal TEXT NOT NULL,
  practice_intensity TEXT NOT NULL DEFAULT 'gentle',
  max_turns INTEGER NOT NULL DEFAULT 2,
  turns_completed INTEGER NOT NULL DEFAULT 0,
  turns_json TEXT NOT NULL DEFAULT '[]',
  coping_card_json TEXT,
  post_feedback_json TEXT,
  status TEXT NOT NULL DEFAULT 'upcoming',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS reminders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  reference_id TEXT,
  title TEXT NOT NULL,
  action_href TEXT NOT NULL,
  due_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  postponed_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_checkins_user_created ON checkins(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_user_started ON sessions(user_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_user_completed ON sessions(user_id, completed, completed_at DESC);
CREATE INDEX IF NOT EXISTS idx_feedback_user_created ON feedback(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_feedback_session ON feedback(session_id);
CREATE INDEX IF NOT EXISTS idx_journal_user_session ON journal_entries(user_id, session_id);
CREATE INDEX IF NOT EXISTS idx_followups_user_due ON pending_followups(user_id, dismissed, due_at ASC);
CREATE INDEX IF NOT EXISTS idx_parked_user_created ON parked_thoughts(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_prepare_user_created ON prepare_events(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reminders_user_due ON reminders(user_id, status, due_at ASC);
`;

function getTableColumns(db: Database.Database, tableName: string): Set<string> {
  const rows = db.prepare(`PRAGMA table_info(${tableName})`).all() as { name: string }[];
  return new Set(rows.map((r) => r.name));
}

function applyMigrations(db: Database.Database): void {
  const migrations: Array<{ version: number; name: string; run: () => void }> = [
    {
      version: 1,
      name: 'initial_core_tables',
      run: () => {
        db.exec(SCHEMA_SQL);
      },
    },
    {
      version: 2,
      name: 'feedback_mood_column',
      run: () => {
        const cols = getTableColumns(db, 'feedback');
        if (!cols.has('mood')) {
          db.exec(`ALTER TABLE feedback ADD COLUMN mood TEXT`);
        }
      },
    },
    {
      version: 3,
      name: 'users_is_demo_separation',
      run: () => {
        const cols = getTableColumns(db, 'users');
        if (!cols.has('is_demo')) {
          db.exec(`ALTER TABLE users ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0`);
        }
        db.prepare(`UPDATE users SET is_demo = 1 WHERE id = ?`).run(DEMO_USER_ID);
      },
    },
    {
      version: 4,
      name: 'phase3_playbook_and_extended_feedback',
      run: () => {
        const fCols = getTableColumns(db, 'feedback');
        const additions: Array<[string, string]> = [
          ['distress_before', 'INTEGER'],
          ['distress_after', 'INTEGER'],
          ['uncomfortable', 'INTEGER NOT NULL DEFAULT 0'],
          ['stopped_early', 'INTEGER NOT NULL DEFAULT 0'],
          ['helped_concern', 'TEXT'],
          ['theme', 'TEXT'],
          ['time_context', 'TEXT'],
          ['delayed_rating', 'TEXT'],
          ['delayed_at', 'TEXT'],
        ];
        for (const [col, def] of additions) {
          if (!fCols.has(col)) {
            db.exec(`ALTER TABLE feedback ADD COLUMN ${col} ${def}`);
          }
        }
        db.exec(`
          CREATE TABLE IF NOT EXISTS user_preferences (
            user_id TEXT PRIMARY KEY,
            saved_activity_ids TEXT NOT NULL DEFAULT '[]',
            disliked_activity_ids TEXT NOT NULL DEFAULT '[]',
            excluded_activity_ids TEXT NOT NULL DEFAULT '[]',
            excluded_types TEXT NOT NULL DEFAULT '[]',
            preferred_duration INTEGER,
            preferred_guidance_length TEXT,
            followup_delay_minutes INTEGER NOT NULL DEFAULT 15,
            followup_opt_in INTEGER NOT NULL DEFAULT 0,
            learning_reset_at TEXT,
            updated_at TEXT NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
          );
          CREATE TABLE IF NOT EXISTS pending_followups (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            session_id TEXT NOT NULL,
            activity_id TEXT NOT NULL,
            due_at TEXT NOT NULL,
            dismissed INTEGER NOT NULL DEFAULT 0,
            answered_at TEXT,
            created_at TEXT NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
            FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
          );
          CREATE INDEX IF NOT EXISTS idx_followups_user_due ON pending_followups(user_id, dismissed, due_at ASC);
        `);
      },
    },
    {
      version: 5,
      name: 'phase4_night_mode_and_thought_parking',
      run: () => {
        const prefCols = getTableColumns(db, 'user_preferences');
        const additions: Array<[string, string]> = [
          ['sleep_start_hour', 'INTEGER'],
          ['sleep_end_hour', 'INTEGER'],
          ['night_auto_suggest', 'INTEGER NOT NULL DEFAULT 0'],
        ];
        for (const [col, def] of additions) {
          if (!prefCols.has(col)) {
            db.exec(`ALTER TABLE user_preferences ADD COLUMN ${col} ${def}`);
          }
        }
        db.exec(`
          CREATE TABLE IF NOT EXISTS parked_thoughts (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            raw_concern TEXT NOT NULL,
            approved_summary TEXT NOT NULL,
            saved_context TEXT,
            next_step TEXT,
            status TEXT NOT NULL DEFAULT 'parked',
            sleep_window_used INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
          );
          CREATE INDEX IF NOT EXISTS idx_parked_user_created ON parked_thoughts(user_id, created_at DESC);
        `);
      },
    },
    {
      version: 6,
      name: 'phase5_prepare_me_events',
      run: () => {
        db.exec(`
          CREATE TABLE IF NOT EXISTS prepare_events (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            title TEXT NOT NULL,
            event_type TEXT NOT NULL,
            event_datetime TEXT,
            main_concern TEXT NOT NULL,
            preparation_goal TEXT NOT NULL,
            practice_intensity TEXT NOT NULL DEFAULT 'gentle',
            max_turns INTEGER NOT NULL DEFAULT 2,
            turns_completed INTEGER NOT NULL DEFAULT 0,
            turns_json TEXT NOT NULL DEFAULT '[]',
            coping_card_json TEXT,
            post_feedback_json TEXT,
            status TEXT NOT NULL DEFAULT 'upcoming',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
          );
          CREATE INDEX IF NOT EXISTS idx_prepare_user_created ON prepare_events(user_id, created_at DESC);
        `);
      },
    },
    {
      version: 7,
      name: 'phase6_unified_reminders',
      run: () => {
        const prefCols = getTableColumns(db, 'user_preferences');
        const additions: Array<[string, string]> = [
          ['reminders_enabled', 'INTEGER NOT NULL DEFAULT 1'],
          ['morning_brief_hour', 'INTEGER NOT NULL DEFAULT 8'],
          ['event_reminder_minutes_before', 'INTEGER NOT NULL DEFAULT 60'],
          ['browser_notifications_enabled', 'INTEGER NOT NULL DEFAULT 0'],
        ];
        for (const [col, def] of additions) {
          if (!prefCols.has(col)) {
            db.exec(`ALTER TABLE user_preferences ADD COLUMN ${col} ${def}`);
          }
        }
        db.exec(`
          CREATE TABLE IF NOT EXISTS reminders (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            kind TEXT NOT NULL,
            reference_id TEXT,
            title TEXT NOT NULL,
            action_href TEXT NOT NULL,
            due_at TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'pending',
            postponed_count INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
          );
          CREATE INDEX IF NOT EXISTS idx_reminders_user_due ON reminders(user_id, status, due_at ASC);
        `);
      },
    },
  ];

  const existingVersions = new Set(
    (
      db.prepare(`SELECT version FROM schema_migrations`).all() as { version: number }[]
    ).map((r) => r.version)
  );

  for (const migration of migrations) {
    if (existingVersions.has(migration.version)) continue;

    const applyTx = db.transaction(() => {
      migration.run();
      db.prepare(
        `INSERT OR IGNORE INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)`
      ).run(migration.version, migration.name, new Date().toISOString());
    });
    applyTx();
  }
}

export function initSchema(db: Database.Database): void {
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA_SQL);
  applyMigrations(db);

  // Idempotently ensure synthetic demo-user profile exists for tests & explicit demo seed
  db.prepare(`
    INSERT OR IGNORE INTO users (id, is_demo, created_at)
    VALUES (?, 1, ?)
  `).run(DEMO_USER_ID, new Date().toISOString());
}
