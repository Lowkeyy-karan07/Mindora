import { describe, it, expect, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import { NextRequest } from 'next/server';
import {
  completeSession,
  createCheckin,
  createPendingFollowup,
  createSession,
  deleteAllUserData,
  getDashboardData,
  getFeedbackObservations,
  getPlaybookSummary,
  initSchema,
  listPendingFollowups,
  resetLearnedPreferences,
  saveFeedback,
  updateUserPreferences,
} from '../src/lib/db';
import {
  buildObservedPatterns,
  computeBayesianEstimate,
  NEUTRAL_EFFECTIVENESS,
  resolveContextualEffectiveness,
} from '../src/lib/playbook/learning';
import { getAllActivities, getActivityById } from '../src/lib/catalog';
import { recommend } from '../src/lib/recommender';
import { POST as feedbackPost } from '../src/app/api/feedback/route';
import { GET as playbookGet, PATCH as playbookPatch, POST as playbookPost } from '../src/app/api/playbook/route';
import { DELETE as deleteDataRoute } from '../src/app/api/data/route';

describe('Phase 3: Personal Coping Playbook & Contextual Learning', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = new Database(':memory:');
    initSchema(db);
    process.env.DEMO_MODE = 'true';
  });

  describe('1. Neutral cold-start, exact Bayesian math & duplicate prevention', () => {
    it('starts at exact neutral prior 0.50 with missing feedback never treated as negative', () => {
      const est = computeBayesianEstimate([]);
      expect(est.effectiveness).toBe(0.5);
      expect(est.observationCount).toBe(0);
      expect(NEUTRAL_EFFECTIVENESS).toBe(0.5);

      const box = getActivityById('box-breathing')!;
      const resolved = resolveContextualEffectiveness({
        activity: box,
        observations: [],
        mood: 'Anxious',
        theme: 'academics',
      });
      expect(resolved.effectiveness).toBe(0.5);
      expect(resolved.source).toBe('neutral_prior');
      expect(resolved.sparseContext).toBe(true);
      expect(resolved.explanation).toBeUndefined();
    });

    it('computes exact Bayesian formula (2 + SumOfRewards)/(4 + ObservationCount) across yes/a_little/no', () => {
      const userId = 'bayes-user-1';
      const ratings: Array<'yes' | 'a_little' | 'no'> = ['yes', 'a_little', 'no', 'yes'];
      for (const rating of ratings) {
        const chk = createCheckin({ userId, mood: 'Anxious', note: 'Exam tomorrow' }, db);
        const sess = createSession({ userId, checkinId: chk.id, activityId: 'brain-dump' }, db);
        completeSession(sess.id, userId, db);
        saveFeedback({ userId, sessionId: sess.id, rating }, db);
      }

      const obs = getFeedbackObservations(userId, db).filter((o) => o.activity_id === 'brain-dump');
      const est = computeBayesianEstimate(obs);
      // SumOfRewards = 1.0 + 0.5 + 0.0 + 1.0 = 2.5, Count = 4 => (2 + 2.5)/(4 + 4) = 4.5/8 = 0.5625 -> 0.563
      expect(est.sumRewards).toBe(2.5);
      expect(est.observationCount).toBe(4);
      expect(est.effectiveness).toBe(0.563);
    });

    it('prevents duplicate feedback submissions from inflating observation counts', () => {
      const userId = 'dedup-user';
      const chk = createCheckin({ userId, mood: 'Stressed', note: 'Busy deadline' }, db);
      const sess = createSession({ userId, checkinId: chk.id, activityId: 'box-breathing' }, db);

      const first = saveFeedback({ userId, sessionId: sess.id, rating: 'yes' }, db);
      const dup = saveFeedback({ userId, sessionId: sess.id, rating: 'yes' }, db);
      expect(first.duplicate).toBeFalsy();
      expect(dup.duplicate).toBe(true);

      const obs = getFeedbackObservations(userId, db);
      expect(obs).toHaveLength(1);
      expect(computeBayesianEstimate(obs).observationCount).toBe(1);
    });

    it('completion alone without feedback is not treated as improvement or negative feedback', () => {
      const userId = 'complete-no-fb';
      const chk = createCheckin({ userId, mood: 'Sad' }, db);
      const sess = createSession({ userId, checkinId: chk.id, activityId: 'gratitude-moment' }, db);
      completeSession(sess.id, userId, db);

      const summary = getPlaybookSummary(userId, db);
      expect(summary.totalObservations).toBe(0);
      expect(summary.distressMeasurements).toHaveLength(0);
      expect(summary.observedPatterns).toHaveLength(0);
    });
  });

  describe('2. Conflicting feedback, sparse backoff & small-sample honesty', () => {
    it('follows exact contextual backoff hierarchy: theme -> mood -> time -> general -> neutral', () => {
      const userId = 'backoff-user';
      const brainDump = getActivityById('brain-dump')!;

      // Seed 2 observations in 'academics' with 'Anxious' -> 'yes'
      for (let i = 0; i < 2; i++) {
        const c = createCheckin({ userId, mood: 'Anxious', note: 'Exam study pressure' }, db);
        const s = createSession({ userId, checkinId: c.id, activityId: 'brain-dump' }, db);
        saveFeedback({ userId, sessionId: s.id, rating: 'yes', theme: 'academics', timeContext: 'morning' }, db);
      }
      // Seed 2 observations in 'loneliness' with 'Sad' -> 'no'
      for (let i = 0; i < 2; i++) {
        const c = createCheckin({ userId, mood: 'Sad', note: 'Feeling isolated' }, db);
        const s = createSession({ userId, checkinId: c.id, activityId: 'brain-dump' }, db);
        saveFeedback({ userId, sessionId: s.id, rating: 'no', theme: 'loneliness', timeContext: 'evening' }, db);
      }

      const obs = getFeedbackObservations(userId, db);

      // 1. Exact theme match ('academics') beats mixed general history
      const academicRes = resolveContextualEffectiveness({
        activity: brainDump,
        observations: obs,
        mood: 'Anxious',
        theme: 'academics',
        timeContext: 'afternoon',
      });
      expect(academicRes.source).toBe('theme_exact');
      expect(academicRes.effectiveness).toBe(0.667); // (2 + 2) / (4 + 2)

      // 2. Unseen theme ('money') + seen mood ('Anxious') backs off to mood_exact
      const moodBackoff = resolveContextualEffectiveness({
        activity: brainDump,
        observations: obs,
        mood: 'Anxious',
        theme: 'money',
        timeContext: 'afternoon',
      });
      expect(moodBackoff.source).toBe('mood_exact');

      // 3. Unseen theme + unseen mood + seen timeContext ('morning', 2 obs) backs off to time_exact
      const timeBackoff = resolveContextualEffectiveness({
        activity: brainDump,
        observations: obs,
        mood: 'Okay',
        theme: 'money',
        timeContext: 'morning',
      });
      expect(timeBackoff.source).toBe('time_exact');

      // 4. Unseen theme/mood/time backs off to activity_general
      const generalBackoff = resolveContextualEffectiveness({
        activity: brainDump,
        observations: obs,
        mood: 'Okay',
        theme: 'money',
        timeContext: 'night',
      });
      expect(generalBackoff.source).toBe('activity_general');
      expect(generalBackoff.observationCount).toBe(4);
    });

    it('reports exact observation counts without small-sample percentages', () => {
      const userId = 'small-sample';
      const c = createCheckin({ userId, mood: 'Anxious', note: 'Exam prep' }, db);
      const s = createSession({ userId, checkinId: c.id, activityId: 'brain-dump' }, db);
      saveFeedback({ userId, sessionId: s.id, rating: 'yes', theme: 'academics' }, db);

      const { positivePatterns } = buildObservedPatterns(getFeedbackObservations(userId, db));
      expect(positivePatterns.length).toBeGreaterThan(0);
      expect(positivePatterns[0].pattern_text).toContain('1 of 1 session');
      expect(positivePatterns[0].pattern_text).not.toContain('100%');
      expect(positivePatterns[0].sufficientData).toBe(false);
    });
  });

  describe('3. Uncomfortable activities, explicit exclusions, user isolation & recommendation shift', () => {
    it('tracks uncomfortable separately and prevents automatic recommendation; explicit exclusions override positive history', async () => {
      const userId = 'phase3-exclusions-user';
      deleteAllUserData(userId);
      // Give box-breathing 3 positive ratings BEFORE excluding it
      for (let i = 0; i < 3; i++) {
        const chk = createCheckin({ userId, mood: 'Stressed', note: 'Deadline today' });
        const sess = createSession({ userId, checkinId: chk.id, activityId: 'box-breathing' });
        completeSession(sess.id, userId);
        saveFeedback({ userId, sessionId: sess.id, rating: 'yes' });
      }

      // Now explicitly exclude box-breathing
      updateUserPreferences(userId, { excluded_activity_ids: ['box-breathing'] });

      // Mark 4-7-8-breathing uncomfortable directly via feedback
      const chkUnc = createCheckin({ userId, mood: 'Anxious', note: 'Exam tomorrow' });
      const sessUnc = createSession({ userId, checkinId: chkUnc.id, activityId: '4-7-8-breathing' });
      saveFeedback({
        userId,
        sessionId: sessUnc.id,
        rating: 'no',
        uncomfortable: true,
        stoppedEarly: true,
      });

      const rec = await recommend('Stressed', 'Exam tomorrow and deadline today', userId);
      const chosenIds = [
        ...(rec.plan?.now ? [rec.plan.now.activity.id] : []),
        ...(rec.plan?.next.map((n) => n.activity.id) || []),
      ];
      expect(chosenIds).not.toContain('box-breathing');
      expect(chosenIds).not.toContain('4-7-8-breathing');

      const summary = getPlaybookSummary(userId);
      expect(summary.ratingCounts.uncomfortable).toBe(1);
      expect(summary.negativeExperiences.some((n) => n.activity_id === '4-7-8-breathing')).toBe(true);

      // Clean up test user
      deleteAllUserData(userId);
    });

    it('shifts recommendations toward strategies proven helpful in matching context with grounded explanation', async () => {
      const userId = 'phase3-learning-shift-user';
      deleteAllUserData(userId);
      // Simulate repeated helpful feedback on 'separate-facts-feelings' during interpersonal conflict
      for (let i = 0; i < 3; i++) {
        const chk = createCheckin({ userId, mood: 'Sad', note: 'Argued with my friend tonight' });
        const sess = createSession({
          userId,
          checkinId: chk.id,
          activityId: 'separate-facts-feelings',
        });
        completeSession(sess.id, userId);
        saveFeedback({
          userId,
          sessionId: sess.id,
          rating: 'yes',
          theme: 'conflict',
          distressBefore: 7,
          distressAfter: 4,
          helpedConcern: 'Friend disagreement',
        });
      }

      const rec = await recommend('Sad', 'Had an argument with my friend and feel stressed', userId);
      const chosenIds = rec.map((r) => r.activity.id);
      expect(chosenIds).toContain('separate-facts-feelings');

      const matchedCard = [rec.plan?.now, ...(rec.plan?.next || [])].find(
        (item) => item?.activity.id === 'separate-facts-feelings'
      );
      expect(matchedCard?.reason).toContain('Reported helpful in 3 of 3');

      // Reset learned preferences reverts observation learning cleanly
      resetLearnedPreferences(userId);
      const afterResetSummary = getPlaybookSummary(userId);
      expect(afterResetSummary.totalObservations).toBe(0);

      deleteAllUserData(userId);
    });

    it('handles delayed follow-up submission without inflating session counts and enforces user isolation + complete deletion', async () => {
      // User A creates session via API and opts in to delayed follow-up + distress scores
      const userAId = 'phase3-api-user-a';
      const userBId = 'phase3-api-user-b';
      deleteAllUserData(userAId);
      deleteAllUserData(userBId);

      const chkA = createCheckin({ userId: userAId, mood: 'Anxious', note: 'Exam prep' });
      const sessA = createSession({ userId: userAId, checkinId: chkA.id, activityId: 'brain-dump' });
      completeSession(sessA.id, userAId);

      // Save immediate feedback with distress scores + opt-in followup
      saveFeedback({
        userId: userAId,
        sessionId: sessA.id,
        rating: 'a_little',
        distressBefore: 8,
        distressAfter: 5,
      });
      const followup = createPendingFollowup({
        userId: userAId,
        sessionId: sessA.id,
        delayMinutes: 15,
        createdAt: new Date(Date.now() - 20 * 60 * 1000).toISOString(),
      });
      expect(followup.is_due).toBe(true);

      // Answer delayed follow-up -> updates delayed_rating cleanly, observation count remains 1
      saveFeedback({
        userId: userAId,
        sessionId: sessA.id,
        rating: 'yes',
        isDelayed: true,
      });

      const dashA = getDashboardData(userAId);
      expect(dashA.playbookSummary?.totalObservations).toBe(1);
      expect(dashA.playbookSummary?.distressMeasurements).toHaveLength(1);
      expect(dashA.playbookSummary?.distressMeasurements[0].before).toBe(8);
      expect(dashA.playbookSummary?.distressMeasurements[0].after).toBe(5);
      expect(listPendingFollowups(userAId)).toHaveLength(0);

      // User B sees none of User A's observations, favorites, or distress scores
      const dashB = getDashboardData(userBId);
      expect(dashB.playbookSummary?.totalObservations).toBe(0);
      expect(dashB.playbookSummary?.distressMeasurements).toHaveLength(0);

      // Complete deletion removes everything cleanly
      deleteAllUserData(userAId);
      const afterDeleteA = getPlaybookSummary(userAId);
      expect(afterDeleteA.totalObservations).toBe(0);
      expect(afterDeleteA.preferences.saved_activity_ids).toHaveLength(0);
      expect(afterDeleteA.distressMeasurements).toHaveLength(0);
      deleteAllUserData(userBId);
    });
  });

  describe('4. End-to-End Playbook & Feedback API Route Isolation', () => {
    it('persists preferences, rejects cross-session spoofing, exports JSON, and deletes all user data via API routes', async () => {
      // Establish signed cookie via GET /api/playbook
      const initReq = new NextRequest('http://localhost:3000/api/playbook');
      const initRes = await playbookGet(initReq);
      expect(initRes.status).toBe(200);
      const setCookie = initRes.headers.get('set-cookie');
      const cookieHeader = setCookie ? setCookie.split(';')[0] : '';

      // Update saved favorites, preferred duration, guidance, and exclusions
      const patchReq = new NextRequest('http://localhost:3000/api/playbook', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: cookieHeader },
        body: JSON.stringify({
          toggle_saved_activity_id: 'brain-dump',
          excluded_types: ['breathing'],
          preferred_duration: 3,
          preferred_guidance_length: 'short',
          followup_opt_in: true,
          followup_delay_minutes: 20,
        }),
      });
      const patchRes = await playbookPatch(patchReq);
      expect(patchRes.status).toBe(200);
      const patched = await patchRes.json();
      expect(patched.preferences.saved_activity_ids).toContain('brain-dump');
      expect(patched.preferences.excluded_types).toEqual(['breathing']);
      expect(patched.preferences.preferred_duration).toBe(3);
      expect(patched.preferences.followup_delay_minutes).toBe(20);

      // Export JSON works for this session
      const exportReq = new NextRequest('http://localhost:3000/api/playbook?format=export', {
        headers: { cookie: cookieHeader },
      });
      const exportRes = await playbookGet(exportReq);
      expect(exportRes.status).toBe(200);
      const exported = await exportRes.json();
      expect(exported.catalog_reference_count).toBe(getAllActivities().length);
      expect(exported.playbook.preferences.saved_activity_ids).toContain('brain-dump');

      // Reset learned preferences via POST
      const resetReq = new NextRequest('http://localhost:3000/api/playbook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: cookieHeader },
        body: JSON.stringify({ action: 'reset_learned' }),
      });
      const resetRes = await playbookPost(resetReq);
      expect(resetRes.status).toBe(200);

      // Submitting feedback on non-owned session returns 404
      const badFbReq = new NextRequest('http://localhost:3000/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: cookieHeader },
        body: JSON.stringify({ sessionId: 'nonexistent-session-id', rating: 'yes' }),
      });
      const badFbRes = await feedbackPost(badFbReq);
      expect(badFbRes.status).toBe(404);

      // Delete all user data wipes saved favorites back to empty
      const delReq = new NextRequest('http://localhost:3000/api/data', {
        method: 'DELETE',
        headers: { cookie: cookieHeader },
      });
      const delRes = await deleteDataRoute(delReq);
      expect(delRes.status).toBe(200);

      const postDelRes = await playbookGet(
        new NextRequest('http://localhost:3000/api/playbook', { headers: { cookie: cookieHeader } })
      );
      const postDelData = await postDelRes.json();
      expect(postDelData.preferences.saved_activity_ids).toHaveLength(0);
      expect(postDelData.preferences.excluded_types).toHaveLength(0);
    });
  });
});
