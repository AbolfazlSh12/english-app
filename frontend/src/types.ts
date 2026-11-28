export type EnglishLevel = 'ALL' | 'A2' | 'B1' | 'B2' | 'C1';
export type AccentType = 'en-US' | 'en-GB';

export interface DailyActivity {
  activity_date: string;
  cards_reviewed: number;
  new_cards_learned: number;
  listening_completed: number;
  journal_written: number;
  xp: number;
}

export interface HeatmapDay {
  date: string;
  xp: number;
  intensity: 0 | 1 | 2 | 3 | 4;
  cards: number;
  listening: number;
  journal: number;
}

export interface DashboardSummary {
  today: DailyActivity;
  goals: {
    cards_reviewed: number;
    new_cards_learned: number;
    listening_completed: number;
    journal_written: number;
  };
  daily_progress_pct: number;
  practiced_today: boolean;
  current_streak: number;
  longest_streak: number;
  total_xp: number;
  due_count: number;
  new_available_count: number;
  card_counts: {
    new: number;
    learning: number;
    review: number;
    mastered: number;
  };
  total_cards: number;
  heatmap: HeatmapDay[];
  preferred_level: EnglishLevel;
  preferred_accent: AccentType;
}

export interface AppSettings {
  daily_review_goal: string;
  daily_new_goal: string;
  daily_listening_goal: string;
  daily_journal_goal: string;
  preferred_accent: AccentType;
  preferred_level: EnglishLevel;
  theme: 'dark' | 'light';
  ai_provider: 'gemini' | 'openai' | 'ollama';
  ai_api_key: string;
  ai_model: string;
  ai_base_url: string;
  has_api_key: boolean;
}

export interface DeckSummary {
  deck: string;
  total: number;
  new_count: number;
  due_count: number;
  mastered_count: number;
}

export interface Flashcard {
  id: number;
  deck: string;
  front: string;
  phonetic: string;
  part_of_speech: string;
  meaning_fa: string;
  definition_en: string;
  example_en: string;
  example_fa: string;
  cloze_sentence: string;
  level: string;
  status: 'new' | 'learning' | 'review' | 'mastered';
  repetitions: number;
  interval_days: number;
  ease_factor: number;
  due_at: string | null;
  last_reviewed_at: string | null;
  interval_labels?: Record<string, string>;
}

export interface ListeningItem {
  id: number;
  text: string;
  translation_fa: string;
  category: string;
  level: string;
  tip_fa: string;
  times_practiced: number;
  best_accuracy: number;
  last_practiced_at: string | null;
}

export interface WritingPrompt {
  id: number;
  title: string;
  prompt_en: string;
  hint_fa: string;
  starter_phrases: string[];
  level: string;
}

export interface TargetWord {
  id: number;
  front: string;
  meaning_fa: string;
  part_of_speech: string;
  example_en: string;
}

export interface OfflineSuggestion {
  original: string;
  fixed: string;
  explanation_fa: string;
}

export interface OfflineFeedback {
  word_count: number;
  sentence_count: number;
  unique_words: number;
  lexical_diversity: number;
  used_targets: string[];
  suggestions: OfflineSuggestion[];
  offline_score: number;
}

export interface AIFeedback {
  score: number;
  corrected_text: string;
  native_rewrite: string;
  encouragement_fa: string;
  corrections: {
    original: string;
    fixed: string;
    explanation_fa: string;
  }[];
  vocab_upgrades: {
    word: string;
    meaning_fa: string;
    example: string;
  }[];
}

export interface JournalEntry {
  id: number;
  entry_date: string;
  prompt_title: string;
  prompt_en: string;
  content: string;
  word_count: number;
  used_words: string[];
  offline_feedback: OfflineFeedback;
  ai_feedback: AIFeedback | null;
  created_at: string;
  updated_at: string;
}

export interface JournalContext {
  daily_prompt: WritingPrompt | null;
  all_prompts: WritingPrompt[];
  target_words: TargetWord[];
  entries: JournalEntry[];
}
