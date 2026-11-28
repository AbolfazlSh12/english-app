import React, { useEffect, useState, useMemo } from 'react';
import {
  PenTool,
  Sparkles,
  CheckCircle2,
  Shuffle,
  Save,
  Volume2,
  MessageSquare,
  Send,
  History,
  PlusCircle,
  AlertCircle,
} from 'lucide-react';
import { api, speakEnglish } from '../api';
import type {
  AccentType,
  AIFeedback,
  JournalEntry,
  OfflineFeedback,
  TargetWord,
  WritingPrompt,
} from '../types';

interface JournalCoachProps {
  accent: AccentType;
  hasAiConfigured: boolean;
  onOpenSettings: () => void;
  onActivityRecorded: () => void;
}

export const JournalCoach: React.FC<JournalCoachProps> = ({
  accent,
  hasAiConfigured,
  onOpenSettings,
  onActivityRecorded,
}) => {
  const [subTab, setSubTab] = useState<'write' | 'chat' | 'history'>('write');
  const [prompts, setPrompts] = useState<WritingPrompt[]>([]);
  const [activePrompt, setActivePrompt] = useState<WritingPrompt | null>(null);
  const [targetWords, setTargetWords] = useState<TargetWord[]>([]);
  const [entries, setEntries] = useState<JournalEntry[]>([]);

  // Editor state
  const [content, setContent] = useState('');
  const [savedEntryId, setSavedEntryId] = useState<number | null>(null);
  const [offlineResult, setOfflineResult] = useState<OfflineFeedback | null>(null);
  const [aiFeedback, setAiFeedback] = useState<AIFeedback | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [saveLoading, setSaveLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [addedVocab, setAddedVocab] = useState<Record<string, boolean>>({});

  // AI Tutor Chat state
  const [chatHistory, setChatHistory] = useState<
    { role: 'user' | 'assistant'; content: string; correction_fa?: string }[]
  >([
    {
      role: 'assistant',
      content:
        "Hi there! Ready for a quick 5-minute English chat? Tell me how your day is going or what you're working on today!",
    },
  ]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);

  useEffect(() => {
    api.getJournalContext().then((ctx) => {
      setPrompts(ctx.all_prompts);
      setActivePrompt(ctx.daily_prompt);
      setTargetWords(ctx.target_words);
      setEntries(ctx.entries);
    });
  }, []);

  // Debounced live offline analysis while typing
  useEffect(() => {
    const timer = setTimeout(() => {
      if (!content.trim()) {
        setOfflineResult(null);
        return;
      }
      api
        .analyzeJournalOffline(
          content,
          targetWords.map((t) => t.front)
        )
        .then(setOfflineResult)
        .catch(() => {});
    }, 300);
    return () => clearTimeout(timer);
  }, [content, targetWords]);

  const usedSet = useMemo(() => {
    const s = new Set<string>();
    (offlineResult?.used_targets || []).forEach((w) => s.add(w.toLowerCase()));
    return s;
  }, [offlineResult]);

  const shufflePrompt = () => {
    if (prompts.length <= 1) return;
    const others = prompts.filter((p) => p.id !== activePrompt?.id);
    const random = others[Math.floor(Math.random() * others.length)];
    setActivePrompt(random);
  };

  const insertPhrase = (phrase: string) => {
    const cleanPhrase = phrase.replace(/\.\.\.$/, ' ');
    setContent((prev) => (prev.trim() ? `${prev.trim()} ${cleanPhrase}` : cleanPhrase));
  };

  const handleSaveJournal = async () => {
    if (!content.trim()) return;
    setSaveLoading(true);
    setStatusMsg(null);
    try {
      const res = await api.saveJournalEntry({
        content,
        prompt_title: activePrompt?.title || 'نوشته آزاد',
        prompt_en: activePrompt?.prompt_en || '',
        target_words: targetWords.map((t) => t.front),
        ai_feedback: aiFeedback,
        entry_id: savedEntryId,
      });
      setSavedEntryId(res.entry.id);
      setOfflineResult(res.entry.offline_feedback);
      setEntries((prev) => {
        const filtered = prev.filter((e) => e.id !== res.entry.id);
        return [res.entry, ...filtered];
      });
      setStatusMsg({
        type: 'ok',
        text: `ژورنال امروز با موفقیت ذخیره شد! (+${res.entry.xp_gain} XP)`,
      });
      onActivityRecorded();
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'خطا در ذخیره ژورنال',
      });
    } finally {
      setSaveLoading(false);
    }
  };

  const handleAiReview = async () => {
    if (!content.trim()) return;
    if (!hasAiConfigured) {
      onOpenSettings();
      return;
    }
    setAiLoading(true);
    setStatusMsg(null);
    try {
      const res = await api.reviewJournalWithAI(content, activePrompt?.prompt_en || '');
      setAiFeedback(res.feedback);
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'خطا در دریافت بازخورد هوش مصنوعی',
      });
    } finally {
      setAiLoading(false);
    }
  };

  const handleAddSuggestedVocab = async (v: {
    word: string;
    meaning_fa: string;
    example: string;
  }) => {
    await api.addCard({
      deck: 'پیشنهادهای ژورنال من',
      front: v.word,
      meaning_fa: v.meaning_fa,
      example_en: v.example,
      level: 'B2',
    });
    setAddedVocab((prev) => ({ ...prev, [v.word]: true }));
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const msg = chatInput.trim();
    if (!msg || chatLoading) return;
    if (!hasAiConfigured) {
      onOpenSettings();
      return;
    }

    const nextHistory = [...chatHistory, { role: 'user' as const, content: msg }];
    setChatHistory(nextHistory);
    setChatInput('');
    setChatLoading(true);

    try {
      const res = await api.chatWithTutorAI(
        nextHistory.map(({ role, content: c }) => ({ role, content: c })),
        msg
      );
      setChatHistory((prev) => {
        const updated = [...prev];
        if (res.correction_fa && updated.length > 0) {
          updated[updated.length - 1] = {
            ...updated[updated.length - 1],
            correction_fa: res.correction_fa,
          };
        }
        return [...updated, { role: 'assistant', content: res.reply_en }];
      });
      speakEnglish(res.reply_en, accent, 1.0);
    } catch (err) {
      setChatHistory((prev) => [
        ...prev,
        {
          role: 'assistant',
          content:
            err instanceof Error
              ? `Error: ${err.message}`
              : 'Sorry, could not reach AI service right now.',
        },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setSubTab('write')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              subTab === 'write'
                ? 'bg-amber-500 text-slate-950 shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <PenTool className="w-4 h-4" />
            <span>ژورنال روزانه</span>
          </button>
          <button
            onClick={() => setSubTab('chat')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              subTab === 'chat'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            <span>مکالمه آزاد با AI</span>
          </button>
          <button
            onClick={() => setSubTab('history')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              subTab === 'history'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <History className="w-4 h-4" />
            <span>آرشیو نوشته‌ها ({entries.length})</span>
          </button>
        </div>
      </div>

      {/* === TAB 1: DAILY JOURNAL WRITING === */}
      {subTab === 'write' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Writing Area */}
          <div className="lg:col-span-2 space-y-5">
            {/* Prompt Card */}
            {activePrompt && (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-amber-600 dark:text-amber-400">
                    موضوع پیشنهادی امروز: {activePrompt.title} ({activePrompt.level})
                  </span>
                  <button
                    type="button"
                    onClick={shufflePrompt}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                    <span>تغییر موضوع</span>
                  </button>
                </div>

                <p
                  dir="ltr"
                  className="text-sm md:text-base font-bold text-slate-800 dark:text-slate-100"
                >
                  {activePrompt.prompt_en}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {activePrompt.hint_fa}
                </p>

                {activePrompt.starter_phrases.length > 0 && (
                  <div className="pt-1 flex flex-wrap items-center gap-1.5" dir="ltr">
                    <span className="text-[11px] text-slate-400 mr-1">Starter ideas:</span>
                    {activePrompt.starter_phrases.map((sp, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => insertPhrase(sp)}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-indigo-500/15 text-xs font-medium text-slate-700 dark:text-slate-300 transition-colors"
                      >
                        + {sp}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Editor Box */}
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 md:p-6 space-y-4 shadow-sm">
              <textarea
                dir="ltr"
                rows={7}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Write 3 to 5 sentences in English... Try using some of today's target words on the left!"
                className="w-full rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-4 text-base leading-relaxed text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
              />

              {/* Live Metrics & Action Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                  <span>کلمات: {offlineResult?.word_count || 0}</span>
                  <span>·</span>
                  <span>جملات: {offlineResult?.sentence_count || 0}</span>
                  <span>·</span>
                  <span>
                    لغات هدف به‌کاررفته: {offlineResult?.used_targets.length || 0} از{' '}
                    {targetWords.length}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={!content.trim() || aiLoading}
                    onClick={handleAiReview}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold transition-colors"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>
                      {aiLoading
                        ? 'در حال بررسی توسط معلم هوشمند...'
                        : hasAiConfigured
                        ? 'تصحیح گرامر و بازنویسی Native با AI'
                        : 'تنظیم هوش مصنوعی برای تصحیح پیشرفته'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={!content.trim() || saveLoading}
                    onClick={handleSaveJournal}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-extrabold transition-colors"
                  >
                    <Save className="w-4 h-4" />
                    <span>{savedEntryId ? 'به‌روزرسانی نوشته' : 'ثبت در ژورنال امروز'}</span>
                  </button>
                </div>
              </div>

              {statusMsg && (
                <div
                  className={`p-3.5 rounded-xl text-xs font-bold ${
                    statusMsg.type === 'ok'
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {statusMsg.text}
                </div>
              )}
            </div>

            {/* Instant Offline Suggestions */}
            {offlineResult && offlineResult.suggestions.length > 0 && (
              <div className="rounded-2xl bg-amber-500/10 border border-amber-500/25 p-5 space-y-3 animate-fade-up">
                <div className="flex items-center gap-2 text-xs font-extrabold text-amber-700 dark:text-amber-300">
                  <AlertCircle className="w-4 h-4" />
                  <span>نکات نگارشی و گرامری آفلاین:</span>
                </div>
                <div className="space-y-2">
                  {offlineResult.suggestions.map((sug, i) => (
                    <div
                      key={i}
                      className="rounded-xl bg-white/80 dark:bg-slate-900/80 p-3 text-xs space-y-1"
                    >
                      <div dir="ltr" className="font-semibold">
                        <span className="line-through text-rose-500 mr-2">{sug.original}</span>
                        <span className="text-emerald-600 dark:text-emerald-400">
                          → {sug.fixed}
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300">{sug.explanation_fa}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Rich AI Coach Feedback */}
            {aiFeedback && (
              <div className="rounded-3xl bg-white dark:bg-slate-900 border border-indigo-500/40 p-6 space-y-5 animate-fade-up">
                <div className="flex items-center justify-between">
                  <h4 className="font-extrabold text-base text-indigo-600 dark:text-indigo-400 flex items-center gap-2">
                    <Sparkles className="w-5 h-5" />
                    <span>تحلیل معلم هوشمند (AI Writing Coach)</span>
                  </h4>
                  <span className="px-3 py-1 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-xs font-extrabold">
                    امتیاز: {aiFeedback.score} / 100
                  </span>
                </div>

                {aiFeedback.encouragement_fa && (
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-xl">
                    {aiFeedback.encouragement_fa}
                  </p>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/20 p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                        اصلاح گرامری متن شما:
                      </span>
                      <button
                        onClick={() => speakEnglish(aiFeedback.corrected_text, accent, 1.0)}
                        className="p-1.5 rounded-lg hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-300"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                    </div>
                    <p dir="ltr" className="text-sm leading-relaxed">
                      {aiFeedback.corrected_text}
                    </p>
                  </div>

                  <div className="rounded-2xl bg-indigo-500/10 border border-indigo-500/20 p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-indigo-700 dark:text-indigo-300">
                        بازنویسی کاملاً طبیعی (Native-like):
                      </span>
                      <button
                        onClick={() => speakEnglish(aiFeedback.native_rewrite, accent, 1.0)}
                        className="p-1.5 rounded-lg hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-300"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                    </div>
                    <p dir="ltr" className="text-sm leading-relaxed">
                      {aiFeedback.native_rewrite}
                    </p>
                  </div>
                </div>

                {aiFeedback.corrections?.length > 0 && (
                  <div className="space-y-2">
                    <h5 className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
                      نکات اصلاحی:
                    </h5>
                    {aiFeedback.corrections.map((c, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3 text-xs space-y-1"
                      >
                        <div dir="ltr" className="font-semibold">
                          <span className="line-through text-rose-500 mr-2">{c.original}</span>
                          <span className="text-emerald-600 dark:text-emerald-400">
                            → {c.fixed}
                          </span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300">{c.explanation_fa}</p>
                      </div>
                    ))}
                  </div>
                )}

                {aiFeedback.vocab_upgrades?.length > 0 && (
                  <div className="space-y-2">
                    <h5 className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
                      عبارات پیشنهادی برای ارتقای سطح نوشته:
                    </h5>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {aiFeedback.vocab_upgrades.map((vu, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3 flex items-start justify-between gap-2"
                        >
                          <div className="space-y-0.5 text-xs">
                            <div dir="ltr" className="font-bold text-indigo-600 dark:text-indigo-400">
                              {vu.word}
                            </div>
                            <div className="font-medium">{vu.meaning_fa}</div>
                            {vu.example && (
                              <div dir="ltr" className="text-[11px] text-slate-500">
                                {vu.example}
                              </div>
                            )}
                          </div>
                          <button
                            disabled={addedVocab[vu.word]}
                            onClick={() => handleAddSuggestedVocab(vu)}
                            className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-500/15 disabled:opacity-50 shrink-0"
                            title="افزودن به فلش‌کارت‌ها"
                          >
                            {addedVocab[vu.word] ? (
                              <CheckCircle2 className="w-4 h-4" />
                            ) : (
                              <PlusCircle className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right/Side Column: Today's Target Words Checklist */}
          <div className="space-y-4">
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
              <div>
                <h3 className="font-extrabold text-sm text-slate-800 dark:text-slate-100">
                  چالش لغات امروز در متنت 🎯
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  سعی کن حداقل ۲ مورد از این عبارات رو داخل جملات امروزت به کار ببری تا خودکار تیک بخورن!
                </p>
              </div>

              <div className="space-y-2.5">
                {targetWords.map((tw) => {
                  const isUsed = usedSet.has(tw.front.toLowerCase());
                  return (
                    <div
                      key={tw.id}
                      className={`rounded-xl border p-3 transition-all ${
                        isUsed
                          ? 'bg-emerald-500/10 border-emerald-500/40'
                          : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200/70 dark:border-slate-700/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <CheckCircle2
                            className={`w-4 h-4 shrink-0 ${
                              isUsed ? 'text-emerald-500' : 'text-slate-300 dark:text-slate-600'
                            }`}
                          />
                          <span
                            dir="ltr"
                            className="font-bold text-sm text-slate-900 dark:text-white"
                          >
                            {tw.front}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => speakEnglish(tw.front, accent, 1.0)}
                          className="p-1 rounded-lg text-indigo-500 hover:bg-indigo-500/10"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 mt-1 pr-6">
                        {tw.meaning_fa}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* === TAB 2: AI CONVERSATION PARTNER === */}
      {subTab === 'chat' && (
        <div className="max-w-3xl mx-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 md:p-6 flex flex-col h-[560px]">
          <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="font-extrabold text-sm">مکالمه روزانه با مربی هوش مصنوعی</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                راحت به انگلیسی چت کن؛ اگر جمله‌ات نیاز به اصلاح داشته باشه زیر پیامت به فارسی بهت نکته می‌گه!
              </p>
            </div>
            {!hasAiConfigured && (
              <button
                onClick={onOpenSettings}
                className="px-3.5 py-1.5 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 text-xs font-bold"
              >
                اتصال کلید AI در تنظیمات
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto py-4 space-y-4">
            {chatHistory.map((m, idx) => (
              <div
                key={idx}
                className={`flex flex-col ${
                  m.role === 'user' ? 'items-start' : 'items-end'
                }`}
              >
                <div
                  dir="ltr"
                  className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span>{m.content}</span>
                    {m.role === 'assistant' && (
                      <button
                        onClick={() => speakEnglish(m.content, accent, 1.0)}
                        className="p-1 rounded-lg text-indigo-500 hover:bg-indigo-500/10 shrink-0"
                        title="پخش صوتی"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
                {m.correction_fa && (
                  <div className="mt-1.5 max-w-[80%] rounded-xl bg-amber-500/10 border border-amber-500/20 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                    💡 {m.correction_fa}
                  </div>
                )}
              </div>
            ))}
            {chatLoading && (
              <div className="text-left text-xs text-slate-400 px-2" dir="ltr">
                Tutor is typing...
              </div>
            )}
          </div>

          <form
            onSubmit={handleSendChat}
            className="pt-3 border-t border-slate-200 dark:border-slate-800 flex gap-2"
            dir="ltr"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Write your reply in English..."
              className="flex-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="submit"
              disabled={!chatInput.trim() || chatLoading}
              className="px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <span>Send</span>
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* === TAB 3: ARCHIVE === */}
      {subTab === 'history' && (
        <div className="space-y-4 max-w-4xl mx-auto">
          {entries.length === 0 ? (
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-12 text-center text-sm text-slate-500">
              هنوز نوشته‌ای در ژورنال ثبت نکردی. از تب «ژورنال روزانه» اولین نوشته‌ات رو شروع کن!
            </div>
          ) : (
            entries.map((entry) => (
              <div
                key={entry.id}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-3"
              >
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="font-bold text-slate-700 dark:text-slate-200">
                    {entry.prompt_title || 'نوشته روزانه'}
                  </span>
                  <span>
                    {entry.entry_date} · {entry.word_count} کلمه
                  </span>
                </div>
                <p
                  dir="ltr"
                  className="text-sm md:text-base text-slate-800 dark:text-slate-100 leading-relaxed whitespace-pre-line"
                >
                  {entry.content}
                </p>
                {entry.used_words.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {entry.used_words.map((w, i) => (
                      <span
                        key={i}
                        dir="ltr"
                        className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[11px] font-semibold"
                      >
                        ✓ {w}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
