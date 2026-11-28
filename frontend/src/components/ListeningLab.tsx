import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  Volume2,
  Turtle,
  Mic,
  Square,
  Play,
  CheckCircle2,
  Sparkles,
  Lightbulb,
  ChevronLeft,
  ChevronRight,
  Plus,
  Ear,
  AudioLines,
} from 'lucide-react';
import { api, speakEnglish, stopSpeaking } from '../api';
import type { AccentType, EnglishLevel, ListeningItem } from '../types';

interface ListeningLabProps {
  accent: AccentType;
  preferredLevel: EnglishLevel;
  onActivityRecorded: () => void;
}

interface WordDiffToken {
  word: string;
  status: 'correct' | 'missing' | 'wrong';
  typed?: string;
}

function normalizeToken(w: string): string {
  return w
    .toLowerCase()
    .replace(/[.,!?;:"'()—-]/g, '')
    .trim();
}

function computeWordDiff(expectedText: string, typedText: string): {
  tokens: WordDiffToken[];
  accuracy: number;
} {
  const expWords = expectedText.trim().split(/\s+/).filter(Boolean);
  const typWords = typedText.trim().split(/\s+/).filter(Boolean);
  const expNorm = expWords.map(normalizeToken);
  const typNorm = typWords.map(normalizeToken);

  // LCS matrix for clean alignment even if user skipped a word
  const m = expNorm.length;
  const n = typNorm.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (expNorm[i] === typNorm[j]) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const matchedExp = new Set<number>();
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (expNorm[i] === typNorm[j]) {
      matchedExp.add(i);
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i++;
    } else {
      j++;
    }
  }

  const tokens: WordDiffToken[] = expWords.map((w, idx) => ({
    word: w,
    status: matchedExp.has(idx) ? 'correct' : 'missing',
  }));

  const accuracy = m > 0 ? Math.round((matchedExp.size / m) * 100) : 0;
  return { tokens, accuracy };
}

export const ListeningLab: React.FC<ListeningLabProps> = ({
  accent,
  preferredLevel,
  onActivityRecorded,
}) => {
  const [mode, setMode] = useState<'dictation' | 'shadowing'>('dictation');
  const [items, setItems] = useState<ListeningItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);

  // Dictation state
  const [typedText, setTypedText] = useState('');
  const [showHint, setShowHint] = useState(false);
  const [diffResult, setDiffResult] = useState<{
    tokens: WordDiffToken[];
    accuracy: number;
  } | null>(null);

  // Shadowing / Microphone state
  const [isRecording, setIsRecording] = useState(false);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [recognizedSpeech, setRecognizedSpeech] = useState<string>('');
  const [shadowScore, setShadowScore] = useState<number | null>(null);
  const [micError, setMicError] = useState<string | null>(null);
  const [shadowSaved, setShadowSaved] = useState(false);

  // Add custom sentence state
  const [showAddForm, setShowAddForm] = useState(false);
  const [newSentence, setNewSentence] = useState({
    text: '',
    translation_fa: '',
    tip_fa: '',
    level: 'B1',
  });

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recognitionRef = useRef<any>(null);
  const chunksRef = useRef<Blob[]>([]);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getListeningItems(preferredLevel);
      setItems(res.items);
      setCurrentIndex(0);
    } finally {
      setLoading(false);
    }
  }, [preferredLevel]);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  const currentItem = items[currentIndex] || null;

  const resetExerciseState = useCallback(() => {
    stopSpeaking();
    setTypedText('');
    setShowHint(false);
    setDiffResult(null);
    setRecordedUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setRecognizedSpeech('');
    setShadowScore(null);
    setMicError(null);
    setShadowSaved(false);
  }, []);

  useEffect(() => {
    resetExerciseState();
  }, [currentIndex, mode, resetExerciseState]);

  const handleCheckDictation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentItem || !typedText.trim()) return;
    const res = computeWordDiff(currentItem.text, typedText);
    setDiffResult(res);
    await api.completeListeningItem(currentItem.id, res.accuracy);
    onActivityRecorded();
  };

  const startRecording = async () => {
    setMicError(null);
    setRecognizedSpeech('');
    setShadowScore(null);
    stopSpeaking();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        const url = URL.createObjectURL(blob);
        setRecordedUrl((old) => {
          if (old) URL.revokeObjectURL(old);
          return url;
        });
        stream.getTracks().forEach((t) => t.stop());
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
      setIsRecording(true);

      // Optional Web Speech Recognition for automatic pronunciation accuracy check
      const SpeechRec =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRec && currentItem) {
        const rec = new SpeechRec();
        rec.lang = accent;
        rec.continuous = true;
        rec.interimResults = true;
        rec.onresult = (event: any) => {
          let transcript = '';
          for (let idx = 0; idx < event.results.length; idx++) {
            transcript += event.results[idx][0].transcript + ' ';
          }
          const cleanT = transcript.trim();
          setRecognizedSpeech(cleanT);
          if (cleanT) {
            const { accuracy } = computeWordDiff(currentItem.text, cleanT);
            setShadowScore(accuracy);
          }
        };
        rec.onerror = () => {};
        rec.start();
        recognitionRef.current = rec;
      }
    } catch {
      setMicError('دسترسی به میکروفون امکان‌پذیر نشد. لطفاً اتصال میکروفون لینوکس را بررسی کنید.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }
    setIsRecording(false);
  };

  const playComparison = async () => {
    if (!currentItem || !recordedUrl) return;
    stopSpeaking();
    const nativeUrl = `/api/tts?tl=${encodeURIComponent(accent)}&text=${encodeURIComponent(
      currentItem.text
    )}`;
    const nativeAudio = new Audio(nativeUrl);
    nativeAudio.onended = () => {
      setTimeout(() => {
        const userAudio = new Audio(recordedUrl);
        userAudio.play();
      }, 350);
    };
    try {
      await nativeAudio.play();
    } catch {
      const userAudio = new Audio(recordedUrl);
      userAudio.play();
    }
  };

  const handleCompleteShadowing = async () => {
    if (!currentItem || shadowSaved) return;
    const acc = shadowScore !== null ? shadowScore : 90;
    await api.completeListeningItem(currentItem.id, acc);
    setShadowSaved(true);
    onActivityRecorded();
  };

  const handleAddCustomSentence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSentence.text.trim()) return;
    const res = await api.addListeningItem(newSentence);
    setItems((prev) => [res.item, ...prev]);
    setCurrentIndex(0);
    setNewSentence({ text: '', translation_fa: '', tip_fa: '', level: 'B1' });
    setShowAddForm(false);
  };

  const maskedHint = currentItem
    ? currentItem.text
        .split(' ')
        .map((w) => (w.length <= 2 ? w : w[0] + '·'.repeat(Math.min(5, w.length - 1))))
        .join('  ')
    : '';

  return (
    <div className="max-w-3xl mx-auto space-y-6 animate-fade-up">
      {/* Top Mode Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setMode('dictation')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              mode === 'dictation'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Ear className="w-4 h-4" />
            <span>املای شنیداری (Dictation)</span>
          </button>
          <button
            onClick={() => setMode('shadowing')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              mode === 'shadowing'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <AudioLines className="w-4 h-4" />
            <span>تقلید لحن و ضبط صدا (Shadowing)</span>
          </button>
        </div>

        <button
          onClick={() => setShowAddForm((s) => !s)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200"
        >
          <Plus className="w-4 h-4" />
          <span>افزودن جمله دلخواه</span>
        </button>
      </div>

      {/* Optional Add Custom Sentence Panel */}
      {showAddForm && (
        <form
          onSubmit={handleAddCustomSentence}
          className="rounded-2xl bg-white dark:bg-slate-900 border border-indigo-500/30 p-5 space-y-3 animate-fade-up"
        >
          <h4 className="text-sm font-bold">افزودن جمله جدید (از فیلم، پادکست یا مقاله)</h4>
          <input
            dir="ltr"
            type="text"
            required
            value={newSentence.text}
            onChange={(e) => setNewSentence({ ...newSentence, text: e.target.value })}
            placeholder="Type the English sentence..."
            className="w-full rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-sm"
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={newSentence.translation_fa}
              onChange={(e) =>
                setNewSentence({ ...newSentence, translation_fa: e.target.value })
              }
              placeholder="ترجمه فارسی (اختیاری)"
              className="sm:col-span-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs"
            />
            <select
              value={newSentence.level}
              onChange={(e) => setNewSentence({ ...newSentence, level: e.target.value })}
              className="rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
            >
              <option value="A2">سطح A2</option>
              <option value="B1">سطح B1</option>
              <option value="B2">سطح B2</option>
              <option value="C1">سطح C1</option>
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-4 py-2 rounded-xl text-xs text-slate-500"
            >
              انصراف
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold"
            >
              ذخیره جمله
            </button>
          </div>
        </form>
      )}

      {loading || !currentItem ? (
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-12 text-center text-sm text-slate-500">
          {loading ? 'در حال بارگذاری تمرین‌های صوتی...' : 'تمرینی برای این سطح یافت نشد.'}
        </div>
      ) : (
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-lg shadow-slate-900/5 p-6 md:p-8 space-y-6">
          {/* Item Navigation Header */}
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold">
                {currentItem.category || 'مکالمه'}
              </span>
              <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-mono">
                {currentItem.level}
              </span>
              {currentItem.best_accuracy > 0 && (
                <span className="text-slate-400">
                  بهترین دقت قبلی: {currentItem.best_accuracy}%
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={() =>
                  setCurrentIndex((idx) => (idx - 1 + items.length) % items.length)
                }
                className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700"
                title="جمله قبلی"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <span className="px-2 font-semibold text-slate-500">
                {currentIndex + 1} / {items.length}
              </span>
              <button
                onClick={() => setCurrentIndex((idx) => (idx + 1) % items.length)}
                className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700"
                title="جمله بعدی"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Audio Player Box */}
          <div className="rounded-2xl bg-gradient-to-r from-slate-900 to-indigo-950 text-white p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="space-y-1 text-center sm:text-right">
              <div className="text-sm font-bold">
                {mode === 'dictation'
                  ? 'به جمله گوش کن و دقیقاً هرچی می‌شنوی رو تایپ کن'
                  : 'به لحن و استرس کلمات دقت کن و با صدای بلند تکرارش کن'}
              </div>
              <div className="text-xs text-indigo-200/80">
                لهجه فعال: {accent === 'en-US' ? 'آمریکایی (US)' : 'بریتانیایی (UK)'}
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => speakEnglish(currentItem.text, accent, 1.0)}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-extrabold shadow-md transition-colors"
              >
                <Volume2 className="w-4 h-4" />
                <span>پخش صدا (عادی)</span>
              </button>
              <button
                type="button"
                onClick={() => speakEnglish(currentItem.text, accent, 0.72)}
                className="inline-flex items-center gap-1.5 px-3.5 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-colors"
              >
                <Turtle className="w-4 h-4" />
                <span>شمرده</span>
              </button>
            </div>
          </div>

          {/* === MODE 1: DICTATION === */}
          {mode === 'dictation' ? (
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setShowHint((h) => !h)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline"
                >
                  <Lightbulb className="w-4 h-4" />
                  <span>{showHint ? 'مخفی کردن راهنما' : 'نیاز به راهنمایی داری؟'}</span>
                </button>
              </div>

              {showHint && (
                <div className="rounded-2xl bg-amber-500/10 border border-amber-500/25 p-4 space-y-2 text-xs">
                  {currentItem.translation_fa && (
                    <div className="font-semibold text-amber-700 dark:text-amber-300">
                      معنی جمله: {currentItem.translation_fa}
                    </div>
                  )}
                  <div dir="ltr" className="font-mono text-slate-600 dark:text-slate-300">
                    {maskedHint}
                  </div>
                </div>
              )}

              <form onSubmit={handleCheckDictation} className="space-y-3">
                <textarea
                  dir="ltr"
                  rows={3}
                  value={typedText}
                  onChange={(e) => setTypedText(e.target.value)}
                  placeholder="Type what you hear here..."
                  className="w-full rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 p-4 text-base font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={!typedText.trim()}
                    className="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-extrabold transition-colors"
                  >
                    بررسی دقیق کلمه‌به‌کلمه
                  </button>
                </div>
              </form>

              {diffResult && (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-5 space-y-4 animate-fade-up">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-extrabold">نتیجه بررسی املای شنیداری:</span>
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-extrabold ${
                        diffResult.accuracy >= 85
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      دقت شما: {diffResult.accuracy}%
                    </span>
                  </div>

                  <div dir="ltr" className="flex flex-wrap gap-2">
                    {diffResult.tokens.map((tok, idx) => (
                      <span
                        key={idx}
                        className={`px-2.5 py-1 rounded-lg text-sm font-semibold ${
                          tok.status === 'correct'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-500/15 text-rose-600 dark:text-rose-300 underline decoration-wavy'
                        }`}
                      >
                        {tok.word}
                      </span>
                    ))}
                  </div>

                  {currentItem.translation_fa && (
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      <strong>ترجمه:</strong> {currentItem.translation_fa}
                    </div>
                  )}

                  {currentItem.tip_fa && (
                    <div className="rounded-xl bg-indigo-500/10 p-3.5 text-xs text-indigo-700 dark:text-indigo-300 leading-relaxed">
                      💡 {currentItem.tip_fa}
                    </div>
                  )}

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => setCurrentIndex((idx) => (idx + 1) % items.length)}
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
                    >
                      <span>جمله بعدی</span>
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* === MODE 2: SHADOWING & VOICE RECORDING === */
            <div className="space-y-5">
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 p-5 space-y-3">
                <p
                  dir="ltr"
                  className="text-xl md:text-2xl font-bold text-slate-900 dark:text-white leading-relaxed"
                >
                  “{currentItem.text}”
                </p>
                {currentItem.translation_fa && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {currentItem.translation_fa}
                  </p>
                )}
                {currentItem.tip_fa && (
                  <div className="rounded-xl bg-indigo-500/10 p-3 text-xs text-indigo-700 dark:text-indigo-300">
                    🎙️ {currentItem.tip_fa}
                  </div>
                )}
              </div>

              {micError && (
                <div className="p-3.5 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400 text-xs font-semibold">
                  {micError}
                </div>
              )}

              {/* Recording & Comparison Controls */}
              <div className="flex flex-wrap items-center justify-center gap-3 py-2">
                {!isRecording ? (
                  <button
                    type="button"
                    onClick={startRecording}
                    className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold shadow-md transition-colors"
                  >
                    <Mic className="w-4 h-4" />
                    <span>{recordedUrl ? 'ضبط مجدد صدای من' : 'شروع ضبط صدای من'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopRecording}
                    className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-extrabold animate-pulse"
                  >
                    <Square className="w-4 h-4 fill-current" />
                    <span>توقف ضبط... (حالا جمله را بلند بخوان)</span>
                  </button>
                )}

                {recordedUrl && !isRecording && (
                  <>
                    <button
                      type="button"
                      onClick={() => new Audio(recordedUrl).play()}
                      className="inline-flex items-center gap-2 px-4 py-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold"
                    >
                      <Play className="w-4 h-4" />
                      <span>پخش صدای خودم</span>
                    </button>
                    <button
                      type="button"
                      onClick={playComparison}
                      className="inline-flex items-center gap-2 px-5 py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold shadow-sm"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>مقایسه پشت‌سرهم (گوینده اصلی ← صدای من)</span>
                    </button>
                  </>
                )}
              </div>

              {recognizedSpeech && (
                <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-600 dark:text-slate-300">
                      تشخیص گفتار از صدای شما:
                    </span>
                    {shadowScore !== null && (
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold">
                        وضوح تلفظ: {shadowScore}%
                      </span>
                    )}
                  </div>
                  <p dir="ltr" className="text-sm font-medium text-slate-800 dark:text-slate-100">
                    {recognizedSpeech}
                  </p>
                </div>
              )}

              <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  disabled={shadowSaved}
                  onClick={handleCompleteShadowing}
                  className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold transition-colors ${
                    shadowSaved
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {shadowSaved ? 'در فعالیت امروز ثبت شد ✨' : 'ثبت انجام این تمرین Shadowing'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setCurrentIndex((idx) => (idx + 1) % items.length)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold"
                >
                  <span>جمله بعدی</span>
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
