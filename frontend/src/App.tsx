import React, { useEffect, useState, useCallback } from 'react';
import {
  LayoutDashboard,
  BookOpen,
  Headphones,
  PenTool,
  Settings,
  Sun,
  Moon,
  Flame,
  Globe2,
} from 'lucide-react';
import { api } from './api';
import type { AppSettings, DashboardSummary, EnglishLevel } from './types';
import { Dashboard } from './components/Dashboard';
import { Flashcards } from './components/Flashcards';
import { ListeningLab } from './components/ListeningLab';
import { JournalCoach } from './components/JournalCoach';
import { SettingsModal } from './components/SettingsModal';

type MainTab = 'dashboard' | 'flashcards' | 'listening' | 'journal';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<MainTab>('dashboard');
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refreshData = useCallback(async () => {
    try {
      const [dashRes, setRes] = await Promise.all([
        api.getDashboard(),
        api.getSettings(),
      ]);
      setSummary(dashRes);
      setSettings(setRes);
      setError(null);
      if (setRes.theme === 'light') {
        document.documentElement.classList.remove('dark');
      } else {
        document.documentElement.classList.add('dark');
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'عدم ارتباط با سرور لوکال AirEnglish'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  const toggleTheme = async () => {
    if (!settings) return;
    const nextTheme = settings.theme === 'dark' ? 'light' : 'dark';
    if (nextTheme === 'light') {
      document.documentElement.classList.remove('dark');
    } else {
      document.documentElement.classList.add('dark');
    }
    const updated = await api.saveSettings({ theme: nextTheme });
    setSettings(updated);
  };

  const toggleAccent = async () => {
    if (!settings) return;
    const nextAccent = settings.preferred_accent === 'en-US' ? 'en-GB' : 'en-US';
    const updated = await api.saveSettings({ preferred_accent: nextAccent });
    setSettings(updated);
    refreshData();
  };

  const handleChangeLevel = async (level: EnglishLevel) => {
    await api.saveSettings({ preferred_level: level });
    refreshData();
  };

  const navItems: { id: MainTab; label: string; icon: React.ElementType; badge?: number }[] = [
    { id: 'dashboard', label: 'روتین امروز', icon: LayoutDashboard },
    {
      id: 'flashcards',
      label: 'فلش‌کارت هوشمند',
      icon: BookOpen,
      badge: summary?.due_count || undefined,
    },
    { id: 'listening', label: 'شنیداری و تلفظ', icon: Headphones },
    { id: 'journal', label: 'ژورنال و مکالمه', icon: PenTool },
  ];

  const hasAiConfigured = Boolean(
    settings && (settings.has_api_key || settings.ai_provider === 'ollama')
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-40 backdrop-blur-xl bg-white/85 dark:bg-slate-950/85 border-b border-slate-200/80 dark:border-slate-800/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          {/* Brand */}
          <div
            onClick={() => setActiveTab('dashboard')}
            className="flex items-center gap-2.5 cursor-pointer shrink-0"
          >
            <img src="/favicon.svg" alt="AirEnglish" className="w-9 h-9 rounded-xl shadow-sm" />
            <div className="hidden sm:block">
              <div className="font-extrabold text-base tracking-tight leading-none">
                AirEnglish
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                تمرین روزانه زبان
              </div>
            </div>
          </div>

          {/* Center Tabs */}
          <nav className="flex items-center gap-1 sm:gap-1.5 overflow-x-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`relative inline-flex items-center gap-2 px-3 sm:px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                    active
                      ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/25'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${
                        active
                          ? 'bg-white text-indigo-700'
                          : 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Action Controls */}
          <div className="flex items-center gap-1.5 shrink-0">
            {summary && (
              <div
                title="زنجیره پیوستگی روزانه"
                className={`hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold ${
                  summary.practiced_today
                    ? 'bg-orange-500/15 text-orange-600 dark:text-orange-400'
                    : 'bg-slate-100 dark:bg-slate-900 text-slate-500'
                }`}
              >
                <Flame className="w-4 h-4" />
                <span>{summary.current_streak}</span>
              </div>
            )}

            {settings && (
              <button
                onClick={toggleAccent}
                title="تغییر لهجه تلفظ (آمریکایی / بریتانیایی)"
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-300"
              >
                <Globe2 className="w-3.5 h-3.5 text-indigo-500" />
                <span dir="ltr">
                  {settings.preferred_accent === 'en-US' ? 'US' : 'UK'}
                </span>
              </button>
            )}

            <button
              onClick={toggleTheme}
              title="تغییر حالت شب و روز"
              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
            >
              {settings?.theme === 'light' ? (
                <Moon className="w-4 h-4" />
              ) : (
                <Sun className="w-4 h-4" />
              )}
            </button>

            <button
              onClick={() => setShowSettings(true)}
              title="تنظیمات و هوش مصنوعی"
              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 md:py-8">
        {loading ? (
          <div className="py-24 text-center text-sm text-slate-500">
            در حال بارگذاری AirEnglish...
          </div>
        ) : error ? (
          <div className="max-w-lg mx-auto my-16 rounded-2xl bg-rose-500/10 border border-rose-500/30 p-6 text-center space-y-3">
            <div className="text-sm font-extrabold text-rose-600 dark:text-rose-400">
              {error}
            </div>
            <button
              onClick={refreshData}
              className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold"
            >
              تلاش مجدد
            </button>
          </div>
        ) : (
          summary &&
          settings && (
            <>
              {activeTab === 'dashboard' && (
                <Dashboard
                  summary={summary}
                  onNavigate={(t) => setActiveTab(t)}
                  onChangeLevel={handleChangeLevel}
                />
              )}

              {activeTab === 'flashcards' && (
                <Flashcards
                  accent={settings.preferred_accent}
                  preferredLevel={settings.preferred_level}
                  onActivityRecorded={refreshData}
                />
              )}

              {activeTab === 'listening' && (
                <ListeningLab
                  accent={settings.preferred_accent}
                  preferredLevel={settings.preferred_level}
                  onActivityRecorded={refreshData}
                />
              )}

              {activeTab === 'journal' && (
                <JournalCoach
                  accent={settings.preferred_accent}
                  hasAiConfigured={hasAiConfigured}
                  onOpenSettings={() => setShowSettings(true)}
                  onActivityRecorded={refreshData}
                />
              )}
            </>
          )
        )}
      </main>

      {showSettings && settings && (
        <SettingsModal
          settings={settings}
          onClose={() => setShowSettings(false)}
          onSaved={(updated) => {
            setSettings(updated);
            refreshData();
          }}
        />
      )}
    </div>
  );
};
