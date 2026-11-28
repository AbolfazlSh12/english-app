import React, { useState, useRef } from 'react';
import {
  X,
  Save,
  Sparkles,
  Download,
  Upload,
  Bell,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { api } from '../api';
import type { AppSettings } from '../types';

interface SettingsModalProps {
  settings: AppSettings;
  onClose: () => void;
  onSaved: (updated: AppSettings) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onClose,
  onSaved,
}) => {
  const [form, setForm] = useState<AppSettings>({ ...settings });
  const [saving, setSaving] = useState(false);
  const [testingAi, setTestingAi] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const updated = await api.saveSettings(form);
      onSaved(updated);
      setMsg({ type: 'ok', text: 'تنظیمات با موفقیت ذخیره شد ✨' });
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'خطا در ذخیره تنظیمات',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTestAi = async () => {
    setTestingAi(true);
    setMsg(null);
    try {
      const res = await api.testAIConnection(form);
      setMsg({
        type: 'ok',
        text: `اتصال به هوش مصنوعی برقرار است! (${res.reply})`,
      });
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'خطا در اتصال به سرویس هوش مصنوعی',
      });
    } finally {
      setTestingAi(false);
    }
  };

  const handleExport = async () => {
    const data = await api.exportBackup();
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `airenglish-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await api.importBackup(parsed);
      setMsg({
        type: 'ok',
        text: `فایل پشتیبان با موفقیت بازیابی شد (${res.imported.cards} کارت، ${res.imported.journal_entries} ژورنال).`,
      });
      const freshSettings = await api.getSettings();
      onSaved(freshSettings);
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'فایل پشتیبان نامعتبر است.',
      });
    }
  };

  const handleNotifyTest = async () => {
    const res = await api.testDesktopNotification();
    if (res.method === 'browser' && 'Notification' in window) {
      const perm =
        Notification.permission === 'granted'
          ? 'granted'
          : await Notification.requestPermission();
      if (perm === 'granted') {
        new Notification('AirEnglish — یادآور تمرین روزانه 🚀', {
          body: 'فقط ۱۵ دقیقه برای حفظ زنجیره تمرین انگلیسی امروزت کافیه!',
          icon: '/favicon.svg',
        });
      }
    }
    setMsg({
      type: 'ok',
      text: 'نوتیفیکیشن یادآور دسکتاپ ارسال شد!',
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 md:p-7 space-y-6 animate-fade-up">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
            تنظیمات برنامه و اتصال هوش مصنوعی
          </h3>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {msg && (
          <div
            className={`p-3.5 rounded-xl text-xs font-bold flex items-center gap-2 ${
              msg.type === 'ok'
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
            }`}
          >
            {msg.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{msg.text}</span>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-6">
          {/* Daily Goals & Accent */}
          <div className="space-y-3">
            <h4 className="text-xs font-extrabold text-indigo-600 dark:text-indigo-400">
              ۱. اهداف روزانه و لهجه صوتی
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  مرور کارت در روز
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={form.daily_review_goal}
                  onChange={(e) =>
                    setForm({ ...form, daily_review_goal: e.target.value })
                  }
                  className="w-full rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  لغت جدید در روز
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={form.daily_new_goal}
                  onChange={(e) => setForm({ ...form, daily_new_goal: e.target.value })}
                  className="w-full rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  تمرین شنیداری
                </label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={form.daily_listening_goal}
                  onChange={(e) =>
                    setForm({ ...form, daily_listening_goal: e.target.value })
                  }
                  className="w-full rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  لهجه تلفظ
                </label>
                <select
                  value={form.preferred_accent}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      preferred_accent: e.target.value as 'en-US' | 'en-GB',
                    })
                  }
                  className="w-full rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-bold"
                >
                  <option value="en-US">آمریکایی (US)</option>
                  <option value="en-GB">بریتانیایی (UK)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Optional AI Settings */}
          <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-extrabold text-indigo-600 dark:text-indigo-400">
                ۲. هوش مصنوعی اختیاری (تصحیح ژورنال، مکالمه و تکمیل لغت)
              </h4>
              <button
                type="button"
                disabled={testingAi}
                onClick={handleTestAi}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 text-xs font-bold"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{testingAi ? 'در حال تست...' : 'تست اتصال'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  ارائه‌دهنده هوش مصنوعی
                </label>
                <select
                  value={form.ai_provider}
                  onChange={(e) => {
                    const p = e.target.value as 'gemini' | 'openai' | 'ollama';
                    setForm({
                      ...form,
                      ai_provider: p,
                      ai_model:
                        p === 'gemini'
                          ? 'gemini-2.5-flash'
                          : p === 'ollama'
                          ? 'llama3.1'
                          : 'gpt-4o-mini',
                    });
                  }}
                  className="w-full rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-xs font-semibold"
                >
                  <option value="gemini">Google Gemini API (پیشنهادی - سریع و رایگان/ارزان)</option>
                  <option value="openai">OpenAI / OpenRouter / سرویس سازگار</option>
                  <option value="ollama">Ollama لوکال روی سیستم (بدون کلید API)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  نام مدل (Model)
                </label>
                <input
                  dir="ltr"
                  type="text"
                  value={form.ai_model}
                  onChange={(e) => setForm({ ...form, ai_model: e.target.value })}
                  placeholder="gemini-2.5-flash"
                  className="w-full rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-xs font-mono"
                />
              </div>
            </div>

            {form.ai_provider !== 'ollama' && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  کلید API (فقط روی سیستم شخصی شما ذخیره می‌شود)
                </label>
                <input
                  dir="ltr"
                  type="password"
                  value={form.ai_api_key}
                  onChange={(e) => setForm({ ...form, ai_api_key: e.target.value })}
                  placeholder="AIzaSy... / sk-..."
                  className="w-full rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-xs font-mono"
                />
              </div>
            )}

            {form.ai_provider !== 'gemini' && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  آدرس سرور (Base URL اختیاری)
                </label>
                <input
                  dir="ltr"
                  type="text"
                  value={form.ai_base_url}
                  onChange={(e) => setForm({ ...form, ai_base_url: e.target.value })}
                  placeholder={
                    form.ai_provider === 'ollama'
                      ? 'http://127.0.0.1:11434/v1'
                      : 'https://api.openai.com/v1'
                  }
                  className="w-full rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-xs font-mono"
                />
              </div>
            )}
          </div>

          {/* Desktop Notification & Backup */}
          <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
            <h4 className="text-xs font-extrabold text-indigo-600 dark:text-indigo-400">
              ۳. یادآور دسکتاپ و پشتیبان‌گیری دیتابیس
            </h4>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={handleNotifyTest}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold"
              >
                <Bell className="w-4 h-4 text-amber-500" />
                <span>تست نوتیفیکیشن دسکتاپ</span>
              </button>

              <button
                type="button"
                onClick={handleExport}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold"
              >
                <Download className="w-4 h-4 text-emerald-500" />
                <span>دریافت فایل پشتیبان (Export JSON)</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold"
              >
                <Upload className="w-4 h-4 text-indigo-500" />
                <span>بازیابی پشتیبان (Import JSON)</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json"
                onChange={handleImport}
                className="hidden"
              />
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
            >
              بستن
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'در حال ذخیره...' : 'ذخیره تنظیمات'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
