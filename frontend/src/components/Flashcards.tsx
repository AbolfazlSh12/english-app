import React, { useEffect, useState, useCallback } from 'react';
import {
  Volume2,
  Turtle,
  Plus,
  Sparkles,
  CheckCircle2,
  XCircle,
  Search,
  Trash2,
  BookOpen,
  ListFilter,
  RotateCcw,
  Keyboard,
} from 'lucide-react';
import { api, speakEnglish } from '../api';
import type { AccentType, DeckSummary, EnglishLevel, Flashcard } from '../types';

interface FlashcardsProps {
  accent: AccentType;
  preferredLevel: EnglishLevel;
  onActivityRecorded: () => void;
}

export const Flashcards: React.FC<FlashcardsProps> = ({
  accent,
  preferredLevel,
  onActivityRecorded,
}) => {
  const [subTab, setSubTab] = useState<'study' | 'browse' | 'add'>('study');
  const [studyMode, setStudyMode] = useState<'flip' | 'cloze'>('flip');
  const [decks, setDecks] = useState<DeckSummary[]>([]);
  const [selectedDeck, setSelectedDeck] = useState<string>('ALL');

  // Study queue state
  const [queue, setQueue] = useState<Flashcard[]>([]);
  const [loadingQueue, setLoadingQueue] = useState(true);
  const [revealed, setRevealed] = useState(false);
  const [clozeInput, setClozeInput] = useState('');
  const [clozeChecked, setClozeChecked] = useState<boolean | null>(null);
  const [sessionDoneCount, setSessionDoneCount] = useState(0);

  // Browse state
  const [allCards, setAllCards] = useState<Flashcard[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  // Add card form state
  const [form, setForm] = useState({
    deck: 'لغات شخصی من',
    front: '',
    phonetic: '',
    part_of_speech: '',
    meaning_fa: '',
    definition_en: '',
    example_en: '',
    example_fa: '',
    cloze_sentence: '',
    level: 'B1',
  });
  const [lookupLoading, setLookupLoading] = useState(false);
  const [formMessage, setFormMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const loadStudyData = useCallback(async () => {
    setLoadingQueue(true);
    try {
      const [decksRes, queueRes] = await Promise.all([
        api.getDecks(),
        api.getStudyQueue(selectedDeck, preferredLevel),
      ]);
      setDecks(decksRes.decks);
      setQueue(queueRes.cards);
      setRevealed(false);
      setClozeInput('');
      setClozeChecked(null);
    } finally {
      setLoadingQueue(false);
    }
  }, [selectedDeck, preferredLevel]);

  useEffect(() => {
    loadStudyData();
  }, [loadStudyData]);

  const loadBrowseCards = useCallback(async () => {
    const res = await api.listCards(selectedDeck, searchQuery);
    setAllCards(res.cards);
  }, [selectedDeck, searchQuery]);

  useEffect(() => {
    if (subTab === 'browse') {
      loadBrowseCards();
    }
  }, [subTab, loadBrowseCards]);

  const currentCard = queue[0] || null;

  // Auto-pronounce when a new card appears in flip mode
  useEffect(() => {
    if (subTab === 'study' && studyMode === 'flip' && currentCard) {
      speakEnglish(currentCard.front, accent, 1.0);
    }
  }, [currentCard?.id, subTab, studyMode, accent]);

  const handleRate = useCallback(
    async (rating: 1 | 2 | 3 | 4) => {
      if (!currentCard) return;
      await api.reviewCard(currentCard.id, rating);
      setRevealed(false);
      setClozeInput('');
      setClozeChecked(null);
      setSessionDoneCount((c) => c + 1);
      if (rating === 1) {
        // Put card at the end of current session queue so user sees it again
        setQueue((prev) => [...prev.slice(1), prev[0]]);
      } else {
        setQueue((prev) => prev.slice(1));
      }
      onActivityRecorded();
    },
    [currentCard, onActivityRecorded]
  );

  const checkClozeAnswer = useCallback(() => {
    if (!currentCard) return;
    const expected = currentCard.front.trim().toLowerCase();
    const actual = clozeInput.trim().toLowerCase();
    const isCorrect =
      actual === expected ||
      (actual.length >= 3 && expected.includes(actual) && actual.length >= expected.length - 3);
    setClozeChecked(isCorrect);
    setRevealed(true);
    speakEnglish(currentCard.example_en || currentCard.front, accent, 1.0);
  }, [currentCard, clozeInput, accent]);

  // Global keyboard shortcuts in Study mode
  useEffect(() => {
    if (subTab !== 'study' || !currentCard) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        if (!revealed) {
          setRevealed(true);
        }
      } else if (revealed && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        handleRate(Number(e.key) as 1 | 2 | 3 | 4);
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        speakEnglish(currentCard.front, accent, 1.0);
      } else if (e.key.toLowerCase() === 'e' && currentCard.example_en) {
        e.preventDefault();
        speakEnglish(currentCard.example_en, accent, 1.0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [subTab, currentCard, revealed, accent, handleRate]);

  const handleSmartLookup = async () => {
    if (!form.front.trim()) return;
    setLookupLoading(true);
    setFormMessage(null);
    try {
      const data = await api.lookupWord(form.front.trim(), true);
      setForm((prev) => ({
        ...prev,
        front: data.front || prev.front,
        phonetic: data.phonetic || prev.phonetic,
        part_of_speech: data.part_of_speech || prev.part_of_speech,
        meaning_fa: data.meaning_fa || prev.meaning_fa,
        definition_en: data.definition_en || prev.definition_en,
        example_en: data.example_en || prev.example_en,
        example_fa: data.example_fa || prev.example_fa,
        cloze_sentence: data.cloze_sentence || prev.cloze_sentence,
        level: data.level || prev.level,
      }));
      setFormMessage({
        type: 'ok',
        text:
          data.source === 'ai'
            ? 'اطلاعات کامل لغت با هوش مصنوعی تکمیل شد ✨'
            : 'تلفظ، نقش دستوری و مثال از دیکشنری دریافت شد (معنی فارسی را وارد کنید).',
      });
    } catch (err) {
      setFormMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'خطا در جستجوی خودکار لغت',
      });
    } finally {
      setLookupLoading(false);
    }
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormMessage(null);
    try {
      await api.addCard(form);
      setForm({
        ...form,
        front: '',
        phonetic: '',
        part_of_speech: '',
        meaning_fa: '',
        definition_en: '',
        example_en: '',
        example_fa: '',
        cloze_sentence: '',
      });
      setFormMessage({ type: 'ok', text: 'فلش‌کارت جدید با موفقیت به جعبه لایتنر اضافه شد!' });
      loadStudyData();
    } catch (err) {
      setFormMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'خطا در ذخیره کارت',
      });
    }
  };

  const handleDeleteCard = async (id: number) => {
    await api.deleteCard(id);
    loadBrowseCards();
    loadStudyData();
  };

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Top Sub-Navigation & Deck Filter */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setSubTab('study')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              subTab === 'study'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            <span>مرور هوشمند ({queue.length})</span>
          </button>
          <button
            onClick={() => setSubTab('browse')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              subTab === 'browse'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <ListFilter className="w-4 h-4" />
            <span>بانک لغات</span>
          </button>
          <button
            onClick={() => setSubTab('add')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              subTab === 'add'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20'
            }`}
          >
            <Plus className="w-4 h-4" />
            <span>افزودن لغت جدید</span>
          </button>
        </div>

        {/* Deck Selector */}
        {subTab !== 'add' && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">دسته‌بندی:</span>
            <select
              value={selectedDeck}
              onChange={(e) => setSelectedDeck(e.target.value)}
              className="rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="ALL">همه دسته‌بندی‌ها</option>
              {decks.map((d) => (
                <option key={d.deck} value={d.deck}>
                  {d.deck} ({d.due_count} مرور / {d.new_count} جدید)
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* === STUDY MODE === */}
      {subTab === 'study' && (
        <div className="max-w-3xl mx-auto space-y-4">
          {/* Mode Switcher */}
          <div className="flex items-center justify-between px-1">
            <div className="inline-flex rounded-xl bg-slate-200/70 dark:bg-slate-800 p-1">
              <button
                onClick={() => {
                  setStudyMode('flip');
                  setRevealed(false);
                }}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  studyMode === 'flip'
                    ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                فلش‌کارت کلاسیک
              </button>
              <button
                onClick={() => {
                  setStudyMode('cloze');
                  setRevealed(false);
                  setClozeChecked(null);
                  setClozeInput('');
                }}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  studyMode === 'cloze'
                    ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                تمرین جای خالی (تثبیت املا)
              </button>
            </div>

            <div className="hidden sm:flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <Keyboard className="w-3.5 h-3.5" />
              <span>Space: نمایش پاسخ | ۱ تا ۴: امتیازدهی | R: تکرار تلفظ</span>
            </div>
          </div>

          {loadingQueue ? (
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-12 text-center text-sm text-slate-500">
              در حال آماده‌سازی کارت‌ها...
            </div>
          ) : !currentCard ? (
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-12 text-center space-y-4">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <h3 className="text-xl font-extrabold text-slate-800 dark:text-slate-100">
                عالیه! تمام کارت‌های این نوبت رو مرور کردی 🎉
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                در این جلسه {sessionDoneCount} کارت تمرین کردی. می‌تونی یک بسته ۵تایی دیگر از لغات جدید باز کنی یا بری سراغ تمرین شنیداری و ژورنال!
              </p>
              <button
                onClick={loadStudyData}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
                <span>بارگذاری ۵ کارت جدید دیگر</span>
              </button>
            </div>
          ) : (
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-lg shadow-slate-900/5 p-6 md:p-9 space-y-6">
              {/* Card Header Badges */}
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-semibold">
                    {currentCard.deck}
                  </span>
                  <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono">
                    {currentCard.level}
                  </span>
                  {currentCard.status === 'new' && (
                    <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 font-bold">
                      جدید
                    </span>
                  )}
                </div>
                <span className="text-slate-400">
                  باقی‌مانده در صف: {queue.length}
                </span>
              </div>

              {/* CLASSIC FLIP MODE */}
              {studyMode === 'flip' ? (
                <div className="py-6 text-center space-y-4">
                  <div dir="ltr" className="space-y-2">
                    <h2 className="text-3xl md:text-4xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                      {currentCard.front}
                    </h2>
                    <div className="flex items-center justify-center gap-3 text-sm text-slate-500 dark:text-slate-400">
                      {currentCard.phonetic && (
                        <span className="font-mono">{currentCard.phonetic}</span>
                      )}
                      {currentCard.part_of_speech && (
                        <span className="italic text-indigo-500">
                          ({currentCard.part_of_speech})
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Audio Controls */}
                  <div className="flex items-center justify-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => speakEnglish(currentCard.front, accent, 1.0)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-xs font-semibold transition-colors"
                    >
                      <Volume2 className="w-4 h-4" />
                      <span>پخش تلفظ ({accent === 'en-US' ? 'US' : 'UK'})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => speakEnglish(currentCard.front, accent, 0.72)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold transition-colors"
                      title="پخش شمرده"
                    >
                      <Turtle className="w-4 h-4" />
                      <span>شمرده</span>
                    </button>
                  </div>
                </div>
              ) : (
                /* CLOZE TEST MODE */
                <div className="py-4 space-y-5">
                  <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-5 space-y-3">
                    <div className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                      معنی مد نظر: «{currentCard.meaning_fa}»
                    </div>
                    <p
                      dir="ltr"
                      className="text-lg md:text-xl font-semibold text-slate-800 dark:text-slate-100 leading-relaxed"
                    >
                      {currentCard.cloze_sentence ||
                        `Write the English expression for: (${currentCard.part_of_speech || 'expression'})`}
                    </p>
                    {currentCard.example_fa && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        ترجمه جمله: {currentCard.example_fa}
                      </p>
                    )}
                  </div>

                  {!revealed && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        checkClozeAnswer();
                      }}
                      className="flex flex-col sm:flex-row gap-3"
                    >
                      <input
                        dir="ltr"
                        type="text"
                        autoFocus
                        value={clozeInput}
                        onChange={(e) => setClozeInput(e.target.value)}
                        placeholder="Type the missing word or phrase..."
                        className="flex-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 px-4 py-3 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                      <button
                        type="submit"
                        className="px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-colors"
                      >
                        بررسی پاسخ
                      </button>
                    </form>
                  )}

                  {clozeChecked !== null && (
                    <div
                      className={`flex items-center gap-2.5 p-3.5 rounded-xl text-xs font-bold ${
                        clozeChecked
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {clozeChecked ? (
                        <>
                          <CheckCircle2 className="w-5 h-5 shrink-0" />
                          <span>آفرین! دقیقاً درست نوشتی: {currentCard.front}</span>
                        </>
                      ) : (
                        <>
                          <XCircle className="w-5 h-5 shrink-0" />
                          <span>
                            پاسخ صحیح: <strong dir="ltr">{currentCard.front}</strong> (نوشته شما:{' '}
                            <span dir="ltr">{clozeInput || '—'}</span>)
                          </span>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Answer Section / Reveal Button */}
              {!revealed ? (
                <button
                  onClick={() => setRevealed(true)}
                  className="w-full py-4 rounded-2xl bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white font-bold text-sm transition-colors shadow-sm"
                >
                  نمایش معنی و مثال (Space)
                </button>
              ) : (
                <div className="space-y-6 pt-4 border-t border-slate-200 dark:border-slate-800 animate-fade-up">
                  <div className="space-y-2 text-center">
                    <div className="text-xl md:text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
                      {currentCard.meaning_fa}
                    </div>
                    {currentCard.definition_en && (
                      <p
                        dir="ltr"
                        className="text-sm text-slate-600 dark:text-slate-300 max-w-xl mx-auto"
                      >
                        {currentCard.definition_en}
                      </p>
                    )}
                  </div>

                  {currentCard.example_en && (
                    <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 p-4 space-y-2">
                      <div className="flex items-start justify-between gap-3" dir="ltr">
                        <p className="text-sm md:text-base font-medium text-slate-800 dark:text-slate-100">
                          “{currentCard.example_en}”
                        </p>
                        <button
                          type="button"
                          onClick={() => speakEnglish(currentCard.example_en, accent, 1.0)}
                          className="p-2 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/20 shrink-0"
                          title="پخش جمله مثال (کلید E)"
                        >
                          <Volume2 className="w-4 h-4" />
                        </button>
                      </div>
                      {currentCard.example_fa && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {currentCard.example_fa}
                        </p>
                      )}
                    </div>
                  )}

                  {/* SM-2 Rating Buttons */}
                  <div className="space-y-2">
                    <div className="text-center text-xs text-slate-500 dark:text-slate-400">
                      چقدر خوب یادت مونده بود؟ (انتخاب زمان مرور بعدی)
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <button
                        onClick={() => handleRate(1)}
                        className="flex flex-col items-center py-3 px-2 rounded-2xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-600 dark:text-rose-400 transition-colors"
                      >
                        <span className="text-xs font-extrabold">۱. فراموش کردم</span>
                        <span className="text-[11px] opacity-80 mt-0.5">
                          {currentCard.interval_labels?.['1'] || '۱۰ دقیقه'}
                        </span>
                      </button>
                      <button
                        onClick={() => handleRate(2)}
                        className="flex flex-col items-center py-3 px-2 rounded-2xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/25 text-amber-600 dark:text-amber-400 transition-colors"
                      >
                        <span className="text-xs font-extrabold">۲. سخت بود</span>
                        <span className="text-[11px] opacity-80 mt-0.5">
                          {currentCard.interval_labels?.['2'] || '۱ روز'}
                        </span>
                      </button>
                      <button
                        onClick={() => handleRate(3)}
                        className="flex flex-col items-center py-3 px-2 rounded-2xl bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/25 text-indigo-600 dark:text-indigo-400 transition-colors"
                      >
                        <span className="text-xs font-extrabold">۳. خوب بود</span>
                        <span className="text-[11px] opacity-80 mt-0.5">
                          {currentCard.interval_labels?.['3'] || '۳ روز'}
                        </span>
                      </button>
                      <button
                        onClick={() => handleRate(4)}
                        className="flex flex-col items-center py-3 px-2 rounded-2xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 transition-colors"
                      >
                        <span className="text-xs font-extrabold">۴. خیلی راحت</span>
                        <span className="text-[11px] opacity-80 mt-0.5">
                          {currentCard.interval_labels?.['4'] || '۷ روز'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* === BROWSE ALL CARDS === */}
      {subTab === 'browse' && (
        <div className="space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="جستجوی لغت انگلیسی، معنی فارسی یا جمله مثال..."
              className="w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 pr-11 pl-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {allCards.map((card) => (
              <div
                key={card.id}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 flex items-start justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      dir="ltr"
                      className="font-extrabold text-base text-slate-900 dark:text-white"
                    >
                      {card.front}
                    </span>
                    <button
                      onClick={() => speakEnglish(card.front, accent, 1.0)}
                      className="p-1 rounded-lg text-indigo-500 hover:bg-indigo-500/10"
                      title="پخش تلفظ"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                    <span className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500">
                      {card.level} · {card.deck}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                    {card.meaning_fa}
                  </div>
                  {card.example_en && (
                    <p
                      dir="ltr"
                      className="text-xs text-slate-500 dark:text-slate-400 truncate"
                    >
                      {card.example_en}
                    </p>
                  )}
                </div>

                <button
                  onClick={() => handleDeleteCard(card.id)}
                  className="p-2 rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors shrink-0"
                  title="حذف کارت"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* === ADD NEW CARD === */}
      {subTab === 'add' && (
        <div className="max-w-2xl mx-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 md:p-8">
          <h3 className="text-lg font-extrabold text-slate-800 dark:text-slate-100 mb-1">
            افزودن لغت یا اصطلاح جدید به جعبه لایتنر
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-6">
            فقط عبارت انگلیسی را تایپ کن و دکمه «تکمیل هوشمند» را بزن تا تلفظ، معنی و مثال به شکل خودکار پر شود.
          </p>

          {formMessage && (
            <div
              className={`mb-5 p-3.5 rounded-xl text-xs font-semibold ${
                formMessage.type === 'ok'
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
              }`}
            >
              {formMessage.text}
            </div>
          )}

          <form onSubmit={handleAddSubmit} className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                dir="ltr"
                type="text"
                required
                value={form.front}
                onChange={(e) => setForm({ ...form, front: e.target.value })}
                placeholder="e.g. hit the nail on the head"
                className="flex-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-4 py-3 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="button"
                disabled={lookupLoading || !form.front.trim()}
                onClick={handleSmartLookup}
                className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold transition-colors shrink-0"
              >
                <Sparkles className="w-4 h-4" />
                <span>{lookupLoading ? 'در حال دریافت...' : 'تکمیل هوشمند'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  دسته‌بندی (Deck)
                </label>
                <input
                  type="text"
                  value={form.deck}
                  onChange={(e) => setForm({ ...form, deck: e.target.value })}
                  className="w-full rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  فونتیک (IPA)
                </label>
                <input
                  dir="ltr"
                  type="text"
                  value={form.phonetic}
                  onChange={(e) => setForm({ ...form, phonetic: e.target.value })}
                  placeholder="/.../"
                  className="w-full rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">سطح</label>
                <select
                  value={form.level}
                  onChange={(e) => setForm({ ...form, level: e.target.value })}
                  className="w-full rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-xs"
                >
                  <option value="A2">A2</option>
                  <option value="B1">B1</option>
                  <option value="B2">B2</option>
                  <option value="C1">C1</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                معنی دقیق فارسی *
              </label>
              <input
                type="text"
                required
                value={form.meaning_fa}
                onChange={(e) => setForm({ ...form, meaning_fa: e.target.value })}
                placeholder="مثلاً: دقیقاً زدن به هدف / حرف حق را زدن"
                className="w-full rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                توضیح کوتاه به انگلیسی (اختیاری)
              </label>
              <input
                dir="ltr"
                type="text"
                value={form.definition_en}
                onChange={(e) => setForm({ ...form, definition_en: e.target.value })}
                placeholder="Short English definition..."
                className="w-full rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                جمله مثال انگلیسی
              </label>
              <input
                dir="ltr"
                type="text"
                value={form.example_en}
                onChange={(e) => setForm({ ...form, example_en: e.target.value })}
                placeholder="Example sentence in context..."
                className="w-full rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                ترجمه فارسی مثال (اختیاری)
              </label>
              <input
                type="text"
                value={form.example_fa}
                onChange={(e) => setForm({ ...form, example_fa: e.target.value })}
                placeholder="ترجمه روان مثال..."
                className="w-full rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-xs"
              />
            </div>

            <button
              type="submit"
              className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm transition-colors"
            >
              ذخیره در فلش‌کارت‌ها
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
