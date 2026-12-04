import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import {
  DEMO_USER_ID,
  initSchema,
  createCheckin,
  getCheckinById,
  createSession,
  getSessionById,
  completeSession,
  saveFeedback,
  saveJournalEntry,
  getDashboardData,
  deleteAllUserData,
} from '../src/lib/db';
import { seedDatabase } from '../src/lib/db/seed';
import {
  SESSION_COOKIE_NAME,
  resolveSessionUser,
  verifySignedUserId,
} from '../src/lib/auth/session';
import { checkSafety } from '../src/lib/safety';
import { sanitizeForExternalAi } from '../src/lib/ai/gemini';
import { buildPools, buildRulesPlan } from '../src/lib/recommender/plan';
import { rankActivitiesWithConstraints } from '../src/lib/recommender/rules';

describe('Phase 1 Foundation & Critical Fixes', () => {
  let db: Database.Database;

  beforeEach(() => {
    process.env.MINDORA_SESSION_SECRET = 'phase1-test-signing-secret-123456';
    db = new Database(':memory:');
    initSchema(db);
  });

  afterEach(() => {
    if (db && db.open) {
      db.close();
    }
  });

  describe('1. Per-user isolation & synthetic demo separation', () => {
    it('issues signed HTTP-only cookie tokens and prevents spoofing demo-user', () => {
      const anonReq = new Request('http://localhost:3000/api/status');
      const res1 = resolveSessionUser(anonReq);
      expect(res1.isNew).toBe(true);
      expect(res1.userId).toMatch(/^u_[a-f0-9-]+$/i);
      expect(res1.userId).not.toBe(DEMO_USER_ID);
      expect(res1.setCookieHeader).toContain(`${SESSION_COOKIE_NAME}=`);
      expect(res1.setCookieHeader).toContain('HttpOnly');

      // Extract token and re-use across next request
      const rawPair = res1.setCookieHeader!.split(';')[0];
      const followReq = new Request('http://localhost:3000/api/dashboard', {
        headers: { cookie: rawPair },
      });
      const res2 = resolveSessionUser(followReq);
      expect(res2.isNew).toBe(false);
      expect(res2.userId).toBe(res1.userId);

      // Tampered or demo-user cookies are rejected
      expect(verifySignedUserId('demo-user.fakesig')).toBeNull();
      expect(verifySignedUserId(`${res1.userId}.tampered`)).toBeNull();
    });

    it('isolates checkins, sessions, feedback, journals, and dashboard across users and separates synthetic seed', () => {
      seedDatabase(db);

      const userA = 'u_aaaaaaaa-1111-4111-8111-111111111111';
      const userB = 'u_bbbbbbbb-2222-4222-8222-222222222222';

      const chkA = createCheckin({ userId: userA, mood: 'Anxious', note: 'User A private check-in' }, db);
      const sessA = createSession({ userId: userA, checkinId: chkA.id, activityId: 'box-breathing' }, db);
      completeSession(sessA.id, userA, db);
      saveFeedback({ userId: userA, sessionId: sessA.id, rating: 'yes' }, db);
      saveJournalEntry({ userId: userA, sessionId: sessA.id, prompt: 'Prompt', text: 'User A secret journal' }, db);

      // Synthetic seed user marked is_demo = 1; real users marked is_demo = 0
      const demoRow = db.prepare(`SELECT is_demo FROM users WHERE id = ?`).get(DEMO_USER_ID) as { is_demo: number };
      const aRow = db.prepare(`SELECT is_demo FROM users WHERE id = ?`).get(userA) as { is_demo: number };
      expect(demoRow.is_demo).toBe(1);
      expect(aRow.is_demo).toBe(0);

      // Cross-user access blocked at repository level
      expect(getCheckinById(chkA.id, userB, db)).toBeNull();
      expect(getSessionById(sessA.id, userB, db)).toBeNull();
      expect(() => createSession({ userId: userB, checkinId: chkA.id, activityId: 'box-breathing' }, db)).toThrow();
      expect(() => completeSession(sessA.id, userB, db)).toThrow();
      expect(() => saveFeedback({ userId: userB, sessionId: sessA.id, rating: 'no' }, db)).toThrow();
      expect(() => saveJournalEntry({ userId: userB, sessionId: sessA.id, prompt: 'P', text: 'Hack' }, db)).toThrow();

      // User B sees neither demo-user synthetic seed data nor User A data
      const dashB = getDashboardData(userB, db);
      expect(dashB.recentCheckins).toHaveLength(0);
      expect(dashB.recentSessions).toHaveLength(0);

      // Deleting User A does not affect demo-user
      deleteAllUserData(userA, db);
      expect(getDashboardData(userA, db).recentCheckins).toHaveLength(0);
      expect(getDashboardData(DEMO_USER_ID, db).recentCheckins.length).toBeGreaterThan(0);
    });
  });

  describe('2. Strict constraint enforcement (never relax exclusions or time limits)', () => {
    it('returns fewer recommendations rather than overriding excludeTypes or maxMinutes', () => {
      // Only 1 non-breathing activity fits Anxious within 1 minute (name-one-good-thing);
      // never pad back up to 3 by ignoring constraints.
      const fewerResult = rankActivitiesWithConstraints('Anxious', undefined, undefined, {
        maxMinutes: 1,
        excludeTypes: ['breathing'],
      });
      expect(fewerResult.recommendations).toHaveLength(1);
      expect(fewerResult.recommendations[0].activity.type).not.toBe('breathing');
      expect(fewerResult.recommendations[0].activity.duration_minutes).toBeLessThanOrEqual(1);
      expect(fewerResult.relaxationNote).toBeDefined();

      // Zero matching activities returns 0 rather than relaxing exclusions or time limits
      const zeroResult = rankActivitiesWithConstraints('Anxious', undefined, undefined, {
        maxMinutes: 1,
        excludeTypes: ['breathing', 'journaling'],
      });
      expect(zeroResult.recommendations).toHaveLength(0);
      expect(zeroResult.relaxationNote).toBeDefined();

      // Single-minute filter on Anxious allows only 2 activities (physiological-sigh + name-one-good-thing)
      const oneMinOnly = rankActivitiesWithConstraints('Anxious', undefined, undefined, {
        maxMinutes: 1,
      });
      expect(oneMinOnly.recommendations.length).toBeLessThanOrEqual(2);
      expect(oneMinOnly.recommendations.length).toBeGreaterThanOrEqual(1);
      for (const rec of oneMinOnly.recommendations) {
        expect(rec.activity.duration_minutes).toBeLessThanOrEqual(1);
      }

      // buildRulesPlan with strict pools never pulls excluded types
      const strictPools = buildPools('Anxious', [], undefined, undefined, {
        excludeTypes: ['breathing', 'grounding'],
      });
      const strictPlan = buildRulesPlan('Anxious', [], 'work deadline', strictPools, {
        constraints: { excludeTypes: ['breathing', 'grounding'] },
      });
      const planActivities = [
        ...(strictPlan.now ? [strictPlan.now.activity] : []),
        ...strictPlan.next.map((n) => n.activity),
      ];
      for (const act of planActivities) {
        expect(act.type).not.toBe('breathing');
        expect(act.type).not.toBe('grounding');
      }
    });
  });

  describe('3. Conservative crisis normalization & ambiguous concern handling', () => {
    it('catches obfuscated, leetspeak, elongated, spaced, and zero-width phrases', () => {
      expect(checkSafety('su1c1de feels close').triggered).toBe(true);
      expect(checkSafety('s u i c i d e').triggered).toBe(true);
      expect(checkSafety('i want to k1ll mys3lf').triggered).toBe(true);
      expect(checkSafety('Thinking about s\u200Belf-harm').triggered).toBe(true);
      expect(checkSafety('wanting to enddd my lifeee').triggered).toBe(true);
      expect(checkSafety('I am planning to e n d  m y  l i f e tonight').triggered).toBe(true);
      expect(checkSafety('I want to unalive myself tonight').triggered).toBe(true);
    });

    it('handles ambiguous severe distress expressions conservatively without ordinary false positives', () => {
      const ambiguous = checkSafety('I feel like everyone would be better off without me');
      expect(ambiguous.triggered).toBe(true);
      expect(checkSafety('Honestly nobody would even miss me if I went quiet').triggered).toBe(true);
      expect(ambiguous.tier).toBe('ambiguous_concern');

      // Benign idioms must remain untriggered
      expect(checkSafety('I can hang out at 10am after studying 5 hours').triggered).toBe(false);
      expect(checkSafety('This bug deadline is killing me').triggered).toBe(false);
    });
  });

  describe('4. Sensitive data handling & safe idempotent migrations', () => {
    it('scrubs PII (emails, phone numbers, URLs, long numbers) before external LLM transmission', () => {
      const scrubbed = sanitizeForExternalAi(
        'Email me at alice@example.com or call +1 (555) 234-5678, check https://private.site/doc and ID 987654321'
      );
      expect(scrubbed).not.toContain('alice@example.com');
      expect(scrubbed).not.toContain('234-5678');
      expect(scrubbed).not.toContain('https://private.site/doc');
      expect(scrubbed).not.toContain('987654321');
      expect(scrubbed).toContain('[redacted-email]');
      expect(scrubbed).toContain('[redacted-url]');
    });

    it('migrates legacy tables safely without destroying pre-existing checkins or journals', () => {
      const legacyDb = new Database(':memory:');
      legacyDb.exec(`
        CREATE TABLE users (id TEXT PRIMARY KEY, created_at TEXT NOT NULL);
        CREATE TABLE checkins (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, mood TEXT NOT NULL, note TEXT, created_at TEXT NOT NULL);
        CREATE TABLE sessions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, checkin_id TEXT, activity_id TEXT NOT NULL, started_at TEXT NOT NULL, completed_at TEXT, completed INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE feedback (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, session_id TEXT NOT NULL, rating TEXT NOT NULL, created_at TEXT NOT NULL);
        CREATE TABLE journal_entries (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, session_id TEXT NOT NULL, prompt TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL);
        INSERT INTO users (id, created_at) VALUES ('u_legacy-user-1234', '2026-01-01T00:00:00Z');
        INSERT INTO checkins (id, user_id, mood, note, created_at) VALUES ('c1', 'u_legacy-user-1234', 'Sad', 'Preserved check-in', '2026-01-01T00:00:00Z');
      `);

      initSchema(legacyDb);

      const preserved = legacyDb.prepare(`SELECT note FROM checkins WHERE id = 'c1'`).get() as { note: string };
      expect(preserved.note).toBe('Preserved check-in');

      const migrations = legacyDb
        .prepare(`SELECT version FROM schema_migrations ORDER BY version`)
        .all() as { version: number }[];
      expect(migrations.map((m) => m.version)).toEqual([1, 2, 3, 4, 5, 6, 7]);
      legacyDb.close();
    });
  });
});
