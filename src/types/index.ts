// Mindora shared types and interfaces

export const MOODS = ['Anxious', 'Stressed', 'Sad', 'Overwhelmed', 'Okay'] as const;
export type Mood = (typeof MOODS)[number];

export const ACTIVITY_TYPES = ['breathing', 'grounding', 'journaling', 'break'] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const RATINGS = ['yes', 'a_little', 'no'] as const;
export type Rating = (typeof RATINGS)[number];

export type MoodFitScore = 1 | 2 | 3;
export type MoodFit = Partial<Record<Mood, MoodFitScore>>;

export const THEMES = [
  'academics',
  'work',
  'sleep',
  'relationships',
  'loneliness',
  'health_worry',
  'money',
  'teamwork',
  'conflict',
  'general',
] as const;
export type Theme = (typeof THEMES)[number];

export type ReliefType = 'calm' | 'lift' | 'both';

export type ActivityEnvironment =
  | 'any'
  | 'quiet_discreet'
  | 'home_private'
  | 'work_study'
  | 'outdoors';

export type EffortLevel = 'low' | 'medium' | 'high';

export interface ActivityCustomizationBounds {
  duration_range?: [number, number];
  supports_discreet?: boolean;
  supports_guidance_depth?: boolean;
  supports_custom_prompt?: boolean;
  supports_pacing?: boolean;
  optional_steps_supported?: boolean;
}

export interface ExerciseCustomization {
  duration_minutes?: number;
  guidance_length?: 'short' | 'standard' | 'detailed';
  reflection_prompt?: string;
  discreet_mode?: boolean;
  pacing?: 'gentle' | 'standard' | 'steady';
  contextual_example?: string;
  optional_steps?: string[];
}

export interface Activity {
  id: string;
  title: string;
  type: ActivityType;
  duration_minutes: number;
  quick?: boolean;
  relief?: ReliefType;
  mood_fit: MoodFit;
  target_moods?: Mood[];
  target_themes?: Theme[];
  tags?: string[];
  description: string;
  steps: string[];
  // Phase 2 catalog metadata
  emotional_needs?: Need[];
  effort_level?: EffortLevel;
  environment?: ActivityEnvironment[];
  safety_considerations?: string[];
  customization_params?: ActivityCustomizationBounds;
  source_reference?: string;
}

export interface User {
  id: string;
  created_at: string;
}

export interface Checkin {
  id: string;
  user_id: string;
  mood: Mood;
  note: string | null;
  created_at: string;
}

export interface Session {
  id: string;
  user_id: string;
  checkin_id: string | null;
  activity_id: string;
  started_at: string;
  completed_at: string | null;
  completed: boolean;
}

export type TimeOfDayContext = 'morning' | 'afternoon' | 'evening' | 'night';

export interface Feedback {
  id: string;
  user_id: string;
  session_id: string;
  rating: Rating;
  mood?: Mood | null;
  distress_before?: number | null;
  distress_after?: number | null;
  uncomfortable?: boolean;
  stopped_early?: boolean;
  helped_concern?: string | null;
  theme?: Theme | null;
  time_context?: TimeOfDayContext | null;
  delayed_rating?: Rating | null;
  delayed_at?: string | null;
  created_at: string;
}

export interface FeedbackObservation extends Feedback {
  activity_id: string;
}

export interface BayesianEstimate {
  effectiveness: number; // (2 + sumRewards) / (4 + observationCount), baseline 0.50
  sumRewards: number;
  observationCount: number;
  helpfulCount: number;
  aLittleCount: number;
  noCount: number;
  discomfortCount: number;
  stoppedEarlyCount: number;
}

export type ContextualBackoffSource =
  | 'theme_exact'
  | 'mood_exact'
  | 'time_exact'
  | 'activity_general'
  | 'neutral_prior';

export interface ContextualEffectivenessResult {
  activity_id: string;
  effectiveness: number;
  observationCount: number;
  helpfulCount: number;
  discomfortCount: number;
  stoppedEarlyCount: number;
  source: ContextualBackoffSource;
  sparseContext: boolean;
  explicitlyExcluded: boolean;
  dislikedByUser: boolean;
  contextLabel?: string;
  explanation?: string;
}

export interface UserPlaybookPreferences {
  user_id: string;
  saved_activity_ids: string[];
  disliked_activity_ids: string[];
  excluded_activity_ids: string[];
  excluded_types: ActivityType[];
  preferred_duration: number | null;
  preferred_guidance_length: 'short' | 'standard' | 'detailed' | null;
  followup_delay_minutes: 15 | 20;
  followup_opt_in: boolean;
  sleep_start_hour?: number | null;
  sleep_end_hour?: number | null;
  night_auto_suggest?: boolean;
  reminders_enabled?: boolean;
  morning_brief_hour?: number | null;
  event_reminder_minutes_before?: number | null;
  browser_notifications_enabled?: boolean;
  learning_reset_at: string | null;
  updated_at: string;
}

export type ReminderKind =
  | 'exercise_followup'
  | 'upcoming_event'
  | 'morning_brief'
  | 'post_event_reflection';

export type ReminderStatus = 'pending' | 'dismissed' | 'completed';

export interface ReminderItem {
  id: string;
  user_id: string;
  kind: ReminderKind;
  reference_id: string | null;
  title: string;
  action_href: string;
  due_at: string;
  is_due: boolean;
  status: ReminderStatus;
  postponed_count: number;
  created_at: string;
  updated_at: string;
}

export interface RemindersPayload {
  reminders: ReminderItem[];
  due_count: number;
  preferences: {
    reminders_enabled: boolean;
    morning_brief_hour: number;
    event_reminder_minutes_before: number;
    followup_opt_in: boolean;
    followup_delay_minutes: 15 | 20;
    browser_notifications_enabled: boolean;
  };
}

export type ThoughtClarityMode = 'just_listen' | 'thought_clarity';

export interface ThoughtClarityResult {
  safety?: boolean;
  mode: ThoughtClarityMode;
  observation: string;
  interpretation: string;
  uncertainties: string[];
  gentle_question: string | null;
  next_step: string | null;
  possible_harm_note?: string | null;
  bounded_note?: string | null;
  turn_count: number;
  max_turns: number;
  by: 'ai' | 'rules';
}

export type ParkedThoughtStatus = 'parked' | 'revisited' | 'deferred' | 'resolved';

export interface ParkedThought {
  id: string;
  user_id: string;
  raw_concern: string;
  approved_summary: string;
  saved_context: string | null;
  next_step: string | null;
  status: ParkedThoughtStatus;
  sleep_window_used: boolean;
  created_at: string;
  updated_at: string;
}

export const PREPARE_EVENT_TYPES = [
  'viva',
  'interview',
  'presentation',
  'difficult_conversation',
  'social_gathering',
  'workplace_discussion',
  'other',
] as const;
export type PrepareEventType = (typeof PREPARE_EVENT_TYPES)[number];

export type PracticeIntensity = 'gentle' | 'moderate';

export interface CopingCard {
  before_activity_id: string | null;
  before_activity_title: string | null;
  before_reason: string;
  before_duration_minutes?: number | null;
  during_reminder: string;
  after_followup: string;
  by: 'ai' | 'rules';
}

export interface RehearsalTurnFeedback {
  turn_number: number;
  scenario_prompt: string;
  user_practice_response: string;
  compassionate_feedback: string;
  regulation_tip: string;
  communication_tip: string;
  next_step: string;
  by: 'ai' | 'rules';
}

export interface PrepareEventPostFeedback {
  useful_rating: Rating;
  strategy_helped?: string | null;
  uncomfortable?: boolean;
  change_next_time?: string | null;
  submitted_at: string;
}

export interface PrepareEvent {
  id: string;
  user_id: string;
  title: string;
  event_type: PrepareEventType;
  event_datetime: string | null;
  main_concern: string;
  preparation_goal: string;
  practice_intensity: PracticeIntensity;
  max_turns: number;
  turns_completed: number;
  turns: RehearsalTurnFeedback[];
  coping_card: CopingCard | null;
  post_feedback: PrepareEventPostFeedback | null;
  status: 'upcoming' | 'paused' | 'completed';
  created_at: string;
  updated_at: string;
}

export interface PendingFollowup {
  id: string;
  user_id: string;
  session_id: string;
  activity_id: string;
  activity_title?: string;
  due_at: string;
  is_due?: boolean;
  dismissed: boolean;
  answered_at: string | null;
  created_at: string;
}

export interface PlaybookPatternEntry {
  activity_id: string;
  activity_title: string;
  activity_type: ActivityType;
  context_kind: 'theme' | 'mood' | 'time' | 'overall';
  context_value: string;
  context_label: string;
  effectiveness: number;
  observationCount: number;
  helpfulCount: number;
  discomfortCount: number;
  sufficientData: boolean; // >= 3 observations
  pattern_text: string;
}

export interface DistressPairMeasurement {
  session_id: string;
  activity_id: string;
  activity_title: string;
  before: number;
  after: number;
  delta: number;
  rating: Rating;
  created_at: string;
}

export interface PlaybookSummary {
  preferences: UserPlaybookPreferences;
  observedPatterns: PlaybookPatternEntry[];
  negativeExperiences: PlaybookPatternEntry[];
  pendingFollowups: PendingFollowup[];
  distressMeasurements: DistressPairMeasurement[];
  totalObservations: number;
  ratingCounts: { yes: number; a_little: number; no: number; uncomfortable: number };
}

export interface JournalEntry {
  id: string;
  user_id: string;
  session_id: string;
  prompt: string;
  text: string;
  created_at: string;
}

export const NEEDS = [
  'calm',
  'focus',
  'comfort',
  'connection',
  'energy',
  'reflect',
  'rest',
  'clarity',
] as const;
export type Need = (typeof NEEDS)[number];

export const INTENSITIES = ['low', 'medium', 'high'] as const;
export type Intensity = (typeof INTENSITIES)[number];

export const URGENCIES = ['low', 'medium', 'high'] as const;
export type Urgency = (typeof URGENCIES)[number];

export type ScenarioTheme = Theme | 'unknown';
export type ConcernStatus = 'active' | 'historical' | 'resolved';
export type PriorityFactorName = 'intensity' | 'urgency' | 'functional_impact' | 'persistence';
export type PriorityOverrideValue = 'high' | 'medium' | 'low' | number;

export interface ScenarioPriority {
  score: number | null;
  effective_score: number;
  is_provisional: boolean;
  missing_factors: PriorityFactorName[];
  known_factor_weight: number;
  user_override?: PriorityOverrideValue | null;
  rationale: string;
  formula_version: 'phase2_v1';
}

export interface ScenarioConcern {
  id: string;
  title: string;
  theme: ScenarioTheme;
  description: string;
  status: ConcernStatus;
  intensity: number | null;
  urgency: number | null;
  functional_impact: number | null;
  persistence: number | null;
  needs: Need[];
  constraints: string[];
  supporting_text: string | null;
  uncertainty: string | null;
  priority?: ScenarioPriority;
  source?: 'ai' | 'rules' | 'user';
}

export interface ManualConcernInput {
  title: string;
  theme?: ScenarioTheme;
  description?: string;
  status?: ConcernStatus;
  intensity?: number | null;
  urgency?: number | null;
  functional_impact?: number | null;
  persistence?: number | null;
  priority_override?: PriorityOverrideValue | null;
}

export interface DeferredConcernItem {
  concern_id: string;
  title: string;
  reason: string;
  suggested_when: 'morning' | 'today' | 'this_week';
  requires_consent: boolean;
}

export interface Understanding {
  main_concern: string;
  urgency: Urgency;
  time_context: string;
  constraints: string[];
  what_not_to_suggest: string[];
  intensity?: Intensity;
  need?: Need;
  concerns?: ScenarioConcern[];
  resolved_concerns?: ScenarioConcern[];
  is_nighttime?: boolean;
  environment_hint?: ActivityEnvironment;
}

export interface Recommendation {
  activity: Activity;
  reason: string;
  personalised_by: 'ai' | 'rules';
  customization?: ExerciseCustomization;
  target_concern_ids?: string[];
}

export interface PlanNowItem {
  activity: Activity;
  reason: string;
  instruction: string;
  by: 'ai' | 'rules';
  personalised_by?: 'ai' | 'rules';
  customization?: ExerciseCustomization;
  target_concern_ids?: string[];
  target_concern_titles?: string[];
}

export interface PlanNextItem {
  activity: Activity;
  reason: string;
  by: 'ai' | 'rules';
  personalised_by?: 'ai' | 'rules';
  customization?: ExerciseCustomization;
  target_concern_ids?: string[];
  target_concern_titles?: string[];
}

export interface PlanLater {
  action_steps: SituationActionStep[];
  next_step: string;
  by: 'ai' | 'rules';
  personalised_by?: 'ai' | 'rules';
}

export interface WellbeingPlan {
  understanding?: Understanding;
  acknowledgement: string;
  acknowledgement_by?: 'ai' | 'rules';
  why_this_order: string;
  why_this_order_by?: 'ai' | 'rules';
  situation: Situation;
  situation_by?: 'ai' | 'rules';
  now: PlanNowItem;
  next: PlanNextItem[];
  later: PlanLater;
  relevant_themes?: Theme[];
  note_interpreted?: boolean;
  deferred_concerns?: DeferredConcernItem[];
}

export const WHEN_TIMEFRAMES = ['now', 'today', 'this_week'] as const;
export type WhenTimeframe = (typeof WHEN_TIMEFRAMES)[number];

export interface Suggestion {
  title: string;
  detail: string;
  when: WhenTimeframe;
}

export const SITUATION_TIME_VALUES = ['now', 'today', 'this_week'] as const;
export type SituationTime = (typeof SITUATION_TIME_VALUES)[number];

export interface SituationActionStep {
  step: string;
  detail: string;
  time: SituationTime;
}

export interface Situation {
  summary: string;
  what_is_in_your_control: string;
  action_steps: SituationActionStep[];
}

export interface RecommendationResult {
  understanding?: Understanding;
  need?: Need;
  acknowledgement: string;
  recommendations: Recommendation[];
  next_step: string;
  suggestions?: Suggestion[];
  suggestions_by?: 'ai' | 'rules';
  situation?: Situation;
  situation_by?: 'ai' | 'rules';
  relevant_themes?: Theme[];
  has_note?: boolean;
  note_interpreted?: boolean;
  plan?: WellbeingPlan;
  constraints_relaxed?: boolean;
}

export interface LatestActivityFeedback {
  activity_id: string;
  rating: Rating;
  mood?: Mood | null;
  weight?: number;
  effectivePreference?: number;
  created_at: string;
  session_id: string;
}

export interface DashboardData {
  user: User;
  recentCheckins: Checkin[];
  recentSessions: (Session & {
    activity?: Activity;
    feedback?: Feedback;
    journalEntry?: JournalEntry;
  })[];
  stats: {
    totalSessions: number;
    completedSessions: number;
    totalMinutesPracticed: number;
    completionRate: number;
    moodCounts: Record<Mood, number>;
    activityTypeCounts: Record<ActivityType, number>;
  };
  playbookSummary?: PlaybookSummary;
}

// ================= API Request & Response Types ================= //

// 1. Checkin API (/api/checkin)
export interface CheckinConstraintsInput {
  maxMinutes?: number;
  excludeTypes?: ActivityType[];
  environment?: ActivityEnvironment;
  isNighttime?: boolean;
  discreetOnly?: boolean;
  lowEffortOnly?: boolean;
}

export interface CheckinRequest {
  mood: Mood;
  note?: string;
  manual_concerns?: ManualConcernInput[];
  priority_overrides?: Record<string, PriorityOverrideValue>;
  constraints?: CheckinConstraintsInput;
}

export interface CheckinResponse {
  isCrisis?: boolean;
  safety?: boolean;
  checkinId?: string;
  checkin?: Checkin;
  plan?: WellbeingPlan;
  constraints_relaxed?: boolean;
  mode?: 'ai' | 'rules';
  recommendations?: Recommendation[];
  acknowledgement?: string;
  next_step?: string;
  understanding?: Understanding;
  need?: Need;
  suggestions?: Suggestion[];
  suggestions_by?: 'ai' | 'rules';
  situation?: Situation;
  situation_by?: 'ai' | 'rules';
  relevant_themes?: Theme[];
  has_note?: boolean;
  supportiveResources?: SupportiveResources;
  error?: string;
}

// 2. Sessions API (/api/sessions)
export interface CreateSessionRequest {
  activity_id: string;
  checkin_id?: string | null;
}

export interface CreateSessionResponse {
  session: Session;
  error?: string;
}

// 3. Complete Session API (/api/sessions/[id]/complete)
export interface CompleteSessionRequest {
  completed?: boolean;
}

export interface CompleteSessionResponse {
  session: Session;
  error?: string;
}

// 4. Feedback API (/api/feedback)
export interface FeedbackRequest {
  session_id: string;
  rating: Rating;
}

export interface FeedbackResponse {
  feedback: Feedback;
  error?: string;
}

// 5. Journal Entry API (/api/journal)
export interface SaveJournalRequest {
  session_id: string;
  prompt: string;
  text: string;
}

export interface SaveJournalResponse {
  journalEntry: JournalEntry;
  error?: string;
}

// 6. Dashboard API (/api/dashboard)
export interface DashboardResponse {
  data: DashboardData;
  error?: string;
}

// 7. Delete User Data API (/api/user/data)
export interface DeleteUserDataResponse {
  success: boolean;
  message: string;
  error?: string;
}

// 8. Supportive Crisis Resources
export interface SupportiveResources {
  message: string;
  supportiveText: string;
  immediateSteps: string[];
  contacts: {
    name: string;
    description: string;
    howToReach: string;
  }[];
}

// 9. Follow-up Chat Types & API (/api/chat)
export interface ParsedConstraints {
  max_minutes?: number | null;
  exclude_types: ActivityType[];
  include_types: ActivityType[];
  wants_swap: boolean;
  wants_why: boolean;
  wants_steps: boolean;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  personalised_by?: 'ai' | 'rules';
}

export interface ChatRequest {
  checkinId: string;
  message: string;
  history?: ChatMessage[];
  current_activity_ids?: string[];
}

export interface ChatResponse {
  reply: string;
  now?: PlanNowItem;
  next?: PlanNextItem[];
  constraints_relaxed?: boolean;
  recommendations: Recommendation[];
  personalised_by: 'ai' | 'rules';
  relaxation_note?: string;
  safety?: boolean;
  supportiveResources?: SupportiveResources;
  error?: string;
}

// 10. Status API (/api/status)
export interface StatusResponse {
  mode: 'ai' | 'rules';
  last_ai_call?: string;
  note_sent?: boolean;
}
