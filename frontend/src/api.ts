import type {
  AccentType,
  AIFeedback,
  AppSettings,
  DashboardSummary,
  DeckSummary,
  Flashcard,
  JournalContext,
  JournalEntry,
  ListeningItem,
  OfflineFeedback,
} from './types';

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `خطا در ارتباط با سرور (${res.status})`);
  }
  return data as T;
}

export const api = {
  getDashboard: () => request<DashboardSummary>('/api/dashboard'),

  getSettings: () => request<AppSettings>('/api/settings'),
  saveSettings: (payload: Partial<AppSettings>) =>
    request<AppSettings>('/api/settings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getDecks: () => request<{ decks: DeckSummary[] }>('/api/decks'),

  getStudyQueue: (deck = 'ALL', level = 'ALL') =>
    request<{ cards: Flashcard[] }>(
      `/api/cards/study?deck=${encodeURIComponent(deck)}&level=${encodeURIComponent(level)}`
    ),

  listCards: (deck = 'ALL', search = '') =>
    request<{ cards: Flashcard[] }>(
      `/api/cards?deck=${encodeURIComponent(deck)}&search=${encodeURIComponent(search)}`
    ),

  addCard: (payload: Partial<Flashcard>) =>
    request<{ card: Flashcard }>('/api/cards', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteCard: (id: number) =>
    request<{ ok: boolean }>(`/api/cards/${id}`, { method: 'DELETE' }),

  reviewCard: (id: number, rating: 1 | 2 | 3 | 4) =>
    request<{ card: Flashcard & { xp_gain: number } }>(`/api/cards/${id}/review`, {
      method: 'POST',
      body: JSON.stringify({ rating }),
    }),

  lookupWord: (front: string, useAi = true) =>
    request<Partial<Flashcard> & { source?: string }>('/api/cards/lookup', {
      method: 'POST',
      body: JSON.stringify({ front, use_ai: useAi }),
    }),

  getListeningItems: (level = 'ALL') =>
    request<{ items: ListeningItem[] }>(
      `/api/listening?level=${encodeURIComponent(level)}`
    ),

  addListeningItem: (payload: Partial<ListeningItem>) =>
    request<{ item: ListeningItem }>('/api/listening', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  completeListeningItem: (id: number, accuracy: number) =>
    request<{ item: ListeningItem & { xp_gain: number } }>(
      `/api/listening/${id}/complete`,
      {
        method: 'POST',
        body: JSON.stringify({ accuracy }),
      }
    ),

  getJournalContext: () => request<JournalContext>('/api/journal'),

  analyzeJournalOffline: (content: string, targetWords: string[]) =>
    request<OfflineFeedback>('/api/journal/analyze', {
      method: 'POST',
      body: JSON.stringify({ content, target_words: targetWords }),
    }),

  saveJournalEntry: (payload: {
    content: string;
    prompt_title: string;
    prompt_en: string;
    target_words: string[];
    ai_feedback?: AIFeedback | null;
    entry_id?: number | null;
  }) =>
    request<{ entry: JournalEntry & { xp_gain: number } }>('/api/journal/save', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  reviewJournalWithAI: (content: string, promptEn: string) =>
    request<{ feedback: AIFeedback }>('/api/ai/review-journal', {
      method: 'POST',
      body: JSON.stringify({ content, prompt_en: promptEn }),
    }),

  chatWithTutorAI: (
    history: { role: 'user' | 'assistant'; content: string }[],
    message: string
  ) =>
    request<{ reply_en: string; correction_fa: string }>('/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify({ history, message }),
    }),

  testAIConnection: (overrides: Partial<AppSettings>) =>
    request<{ ok: boolean; reply: string }>('/api/ai/test', {
      method: 'POST',
      body: JSON.stringify(overrides),
    }),

  testDesktopNotification: () =>
    request<{ ok: boolean; method?: string }>('/api/notify-test', { method: 'POST' }),

  exportBackup: () => request<Record<string, unknown>>('/api/backup/export'),

  importBackup: (backupData: Record<string, unknown>) =>
    request<{ ok: boolean; imported: Record<string, number> }>('/api/backup/import', {
      method: 'POST',
      body: JSON.stringify(backupData),
    }),
};

// Smart Multi-Layer Audio Engine (Local Disk-Cached Natural TTS -> Browser SpeechSynthesis fallback)
let activeAudio: HTMLAudioElement | null = null;

export function stopSpeaking() {
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.currentTime = 0;
    activeAudio = null;
  }
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export async function speakEnglish(
  text: string,
  accent: AccentType = 'en-US',
  rate = 1.0
): Promise<void> {
  const clean = text.trim();
  if (!clean) return;
  stopSpeaking();

  const url = `/api/tts?tl=${encodeURIComponent(accent)}&text=${encodeURIComponent(clean)}`;
  try {
    const audio = new Audio(url);
    audio.playbackRate = rate;
    // Preserve pitch when slowing down to 0.75x
    if ('preservesPitch' in audio) {
      audio.preservesPitch = true;
    }
    activeAudio = audio;
    await audio.play();
    return;
  } catch {
    // Fallback to Web Speech API when offline and uncached
    if ('speechSynthesis' in window) {
      const utter = new SpeechSynthesisUtterance(clean);
      utter.lang = accent;
      utter.rate = rate;
      const voices = window.speechSynthesis.getVoices();
      const preferred =
        voices.find((v) => v.lang === accent && v.name.includes('Google')) ||
        voices.find((v) => v.lang.startsWith(accent.slice(0, 2)));
      if (preferred) {
        utter.voice = preferred;
      }
      window.speechSynthesis.speak(utter);
    }
  }
}
