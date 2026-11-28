import React from 'react';
import {
  Flame,
  Trophy,
  Sparkles,
  BookOpen,
  Headphones,
  PenTool,
  CheckCircle2,
  ArrowLeft,
  Layers,
  Zap,
} from 'lucide-react';
import type { DashboardSummary, EnglishLevel } from '../types';

interface DashboardProps {
  summary: DashboardSummary;
  onNavigate: (tab: 'flashcards' | 'listening' | 'journal') => void;
  onChangeLevel: (level: EnglishLevel) => void;
}

const LEVELS: { value: EnglishLevel; label: string }[] = [
  { value: 'ALL', label: 'همه سطوح' },
  { value: 'A2', label: 'مقدماتی (A2)' },
  { value: 'B1', label: 'متوسط (B1)' },
  { value: 'B2', label: 'فرامتوسط (B2)' },
  { value: 'C1', label: 'پیشرفته (C1)' },
];

export const Dashboard: React.FC<DashboardProps> = ({
  summary,
  onNavigate,
  onChangeLevel,
}) => {
  const { today, goals, daily_progress_pct, current_streak, longest_streak, total_xp, card_counts, total_cards } =
    summary;

  const tasks = [
    {
      id: 'review',
      title: 'مرور فلش‌کارت‌ها',
      subtitle:
        summary.due_count > 0
          ? `${summary.due_count} کارت آماده مرور داری`
          : 'مرور کارت‌های سررسیدشده و تثبیت در حافظه بلندمدت',
      current: today.cards_reviewed,
      goal: goals.cards_reviewed,
      icon: BookOpen,
      color: 'indigo',
      targetTab: 'flashcards' as const,
      cta: 'شروع مرور',
    },
    {
      id: 'new_words',
      title: 'یادگیری لغات و اصطلاحات جدید',
      subtitle: `${summary.new_available_count} لغت جدید در بانک لغات منتظرته`,
      current: today.new_cards_learned,
      goal: goals.new_cards_learned,
      icon: Sparkles,
      color: 'cyan',
      targetTab: 'flashcards' as const,
      cta: 'یادگیری لغت جدید',
    },
    {
      id: 'listening',
      title: 'تمرین شنیداری و تلفظ (Dictation & Shadowing)',
      subtitle: 'تقویت گوش، املا و تقلید لحن طبیعی انگلیسی',
      current: today.listening_completed,
      goal: goals.listening_completed,
      icon: Headphones,
      color: 'emerald',
      targetTab: 'listening' as const,
      cta: 'ورود به آزمایشگاه صدا',
    },
    {
      id: 'journal',
      title: 'ژورنال کوتاه روزانه (جمله‌سازی)',
      subtitle: 'نوشتن ۳ تا ۵ جمله انگلیسی با استفاده از لغات امروز',
      current: today.journal_written,
      goal: goals.journal_written,
      icon: PenTool,
      color: 'amber',
      targetTab: 'journal' as const,
      cta: 'نوشتن ژورنال امروز',
    },
  ];

  // Group 140 heatmap days into 20 columns of 7 days
  const weeks: typeof summary.heatmap[] = [];
  for (let i = 0; i < summary.heatmap.length; i += 7) {
    weeks.push(summary.heatmap.slice(i, i + 7));
  }

  const intensityClass = (lvl: number) => {
    switch (lvl) {
      case 1:
        return 'bg-emerald-300 dark:bg-emerald-900/80';
      case 2:
        return 'bg-emerald-400 dark:bg-emerald-700';
      case 3:
        return 'bg-emerald-500 dark:bg-emerald-500';
      case 4:
        return 'bg-emerald-600 dark:bg-emerald-400';
      default:
        return 'bg-slate-200/80 dark:bg-slate-800/80';
    }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Top Hero Card */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-600 via-indigo-700 to-slate-900 text-white p-6 md:p-8 shadow-xl shadow-indigo-950/20">
        <div className="absolute -left-16 -top-16 h-56 w-56 rounded-full bg-cyan-400/15 blur-3xl pointer-events-none" />
        <div className="absolute right-10 -bottom-20 h-56 w-56 rounded-full bg-indigo-400/20 blur-3xl pointer-events-none" />

        <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1 text-xs font-medium backdrop-blur-sm">
              <Zap className="w-3.5 h-3.5 text-amber-300" />
              <span>برنامه روزانه ۱۵ دقیقه‌ای شما</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight">
              {daily_progress_pct >= 100
                ? 'دمت گرم! روتین امروزت کامل شد 🎉'
                : summary.practiced_today
                ? 'شروع عالی! بیا روتین امروز رو کامل کنیم 💪'
                : 'وقتشه انگلیسی امروزت رو استارت بزنی 🚀'}
            </h1>
            <p className="text-indigo-100/90 text-sm md:text-base max-w-2xl leading-relaxed">
              راز مسلط شدن به زبان انگلیسی، تمرین سنگین هفته‌ای یک‌بار نیست؛ پیوستگی روزانه در ۴ مهارت
              واژگان، شنیداری، تلفظ و جمله‌سازیه.
            </p>

            {/* Level Filter Pills */}
            <div className="pt-2 flex flex-wrap items-center gap-2">
              <span className="text-xs text-indigo-200 ml-1">فیلتر سطح تمرین:</span>
              {LEVELS.map((lv) => (
                <button
                  key={lv.value}
                  onClick={() => onChangeLevel(lv.value)}
                  className={`px-3 py-1 rounded-xl text-xs font-semibold transition-all ${
                    summary.preferred_level === lv.value
                      ? 'bg-white text-indigo-700 shadow-sm'
                      : 'bg-white/10 text-indigo-100 hover:bg-white/20'
                  }`}
                >
                  {lv.label}
                </button>
              ))}
            </div>
          </div>

          {/* Stats Cluster */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-4">
            {/* Circular Progress */}
            <div className="flex items-center gap-3 bg-white/10 backdrop-blur-md border border-white/15 rounded-2xl px-4 py-3.5">
              <div className="relative w-14 h-14 flex items-center justify-center">
                <svg className="w-14 h-14 -rotate-90" viewBox="0 0 56 56">
                  <circle
                    cx="28"
                    cy="28"
                    r="23"
                    fill="none"
                    stroke="rgba(255,255,255,0.2)"
                    strokeWidth="5"
                  />
                  <circle
                    cx="28"
                    cy="28"
                    r="23"
                    fill="none"
                    stroke="#34d399"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray={2 * Math.PI * 23}
                    strokeDashoffset={
                      2 * Math.PI * 23 * (1 - Math.min(100, daily_progress_pct) / 100)
                    }
                  />
                </svg>
                <span className="absolute text-xs font-bold">{daily_progress_pct}%</span>
              </div>
              <div>
                <div className="text-xs text-indigo-200">پیشرفت امروز</div>
                <div className="text-base font-bold">{today.xp} XP</div>
              </div>
            </div>

            {/* Streak */}
            <div className="flex items-center gap-3 bg-white/10 backdrop-blur-md border border-white/15 rounded-2xl px-4 py-3.5">
              <div
                className={`p-2.5 rounded-xl ${
                  summary.practiced_today
                    ? 'bg-orange-500/30 text-orange-300'
                    : 'bg-white/10 text-slate-300'
                }`}
              >
                <Flame className="w-6 h-6" />
              </div>
              <div>
                <div className="text-xs text-indigo-200">زنجیره پیوستگی</div>
                <div className="text-lg font-extrabold">
                  {current_streak} <span className="text-xs font-normal">روز</span>
                </div>
                <div className="text-[11px] text-indigo-200/80">رکورد: {longest_streak} روز</div>
              </div>
            </div>

            {/* Total XP */}
            <div className="flex items-center gap-3 bg-white/10 backdrop-blur-md border border-white/15 rounded-2xl px-4 py-3.5">
              <div className="p-2.5 rounded-xl bg-amber-400/25 text-amber-300">
                <Trophy className="w-6 h-6" />
              </div>
              <div>
                <div className="text-xs text-indigo-200">امتیاز کل</div>
                <div className="text-lg font-extrabold">{total_xp}</div>
                <div className="text-[11px] text-indigo-200/80">XP کسب‌شده</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 4 Daily Routine Pillars */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100">
            چک‌لیست تمرین امروز
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            روی هر بخش کلیک کن تا مستقیم وارد تمرین بشی
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {tasks.map((t) => {
            const done = t.current >= t.goal;
            const pct = Math.min(100, Math.round((t.current / t.goal) * 100));
            const Icon = t.icon;

            const badgeColors: Record<string, string> = {
              indigo: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400',
              cyan: 'bg-cyan-500/10 text-cyan-600 dark:text-cyan-400',
              emerald: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
              amber: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
            };
            const barColors: Record<string, string> = {
              indigo: 'bg-indigo-500',
              cyan: 'bg-cyan-500',
              emerald: 'bg-emerald-500',
              amber: 'bg-amber-500',
            };

            return (
              <div
                key={t.id}
                onClick={() => onNavigate(t.targetTab)}
                className={`group cursor-pointer rounded-2xl border p-5 transition-all duration-200 ${
                  done
                    ? 'bg-emerald-50/50 dark:bg-emerald-950/15 border-emerald-300/70 dark:border-emerald-800/60'
                    : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500/60 hover:shadow-md'
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div className={`p-3 rounded-2xl ${badgeColors[t.color]}`}>
                      <Icon className="w-6 h-6" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-bold text-slate-800 dark:text-slate-100">
                          {t.title}
                        </h3>
                        {done && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        {t.subtitle}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 shrink-0">
                    {t.current} از {t.goal}
                  </span>
                </div>

                <div className="mt-4">
                  <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        done ? 'bg-emerald-500' : barColors[t.color]
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="mt-3 flex items-center justify-between text-xs">
                    <span className="text-slate-500 dark:text-slate-400">
                      {done ? 'هدف امروز تکمیل شد ✨' : `${pct}% انجام شده`}
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-indigo-600 dark:text-indigo-400 group-hover:translate-x-[-3px] transition-transform">
                      <span>{t.cta}</span>
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom Row: Activity Heatmap + Vocabulary Mastery */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Heatmap */}
        <div className="lg:col-span-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-bold text-slate-800 dark:text-slate-100">
                نقشه پیوستگی (۲۰ هفته اخیر)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                هر خانه نشان‌دهنده یک روز تمرین شماست؛ سبزتر یعنی فعالیت بیشتر!
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <span>کمتر</span>
              {[0, 1, 2, 3, 4].map((lv) => (
                <span
                  key={lv}
                  className={`w-3 h-3 rounded-sm ${intensityClass(lv)}`}
                />
              ))}
              <span>بیشتر</span>
            </div>
          </div>

          <div className="overflow-x-auto pb-1" dir="ltr">
            <div className="inline-flex gap-1.5 min-w-full justify-end">
              {weeks.map((week, wIdx) => (
                <div key={wIdx} className="flex flex-col gap-1.5">
                  {week.map((day) => (
                    <div
                      key={day.date}
                      title={`${day.date} — ${day.xp} XP | کارت: ${day.cards} | شنیداری: ${day.listening} | ژورنال: ${day.journal}`}
                      className={`w-3.5 h-3.5 rounded-[4px] transition-transform hover:scale-125 ${intensityClass(
                        day.intensity
                      )}`}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Vocabulary Mastery Card */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                <Layers className="w-4 h-4 text-indigo-500" />
                <span>وضعیت بانک واژگان</span>
              </h3>
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                {total_cards} کارت
              </span>
            </div>

            {/* Stacked Progress Bar */}
            <div className="h-3 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex my-4">
              {total_cards > 0 && (
                <>
                  <div
                    className="bg-emerald-500 h-full"
                    style={{ width: `${(card_counts.mastered / total_cards) * 100}%` }}
                    title="تسلط کامل"
                  />
                  <div
                    className="bg-indigo-500 h-full"
                    style={{ width: `${(card_counts.review / total_cards) * 100}%` }}
                    title="در چرخه مرور"
                  />
                  <div
                    className="bg-amber-500 h-full"
                    style={{ width: `${(card_counts.learning / total_cards) * 100}%` }}
                    title="در حال یادگیری"
                  />
                </>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                  تسلط کامل
                </span>
                <span className="font-bold">{card_counts.mastered}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" />
                  در چرخه مرور
                </span>
                <span className="font-bold">{card_counts.review}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                  در حال یادگیری
                </span>
                <span className="font-bold">{card_counts.learning}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-400" />
                  جدید
                </span>
                <span className="font-bold">{card_counts.new}</span>
              </div>
            </div>
          </div>

          <button
            onClick={() => onNavigate('flashcards')}
            className="mt-4 w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-colors"
          >
            مرور و مدیریت فلش‌کارت‌ها
          </button>
        </div>
      </div>
    </div>
  );
};
