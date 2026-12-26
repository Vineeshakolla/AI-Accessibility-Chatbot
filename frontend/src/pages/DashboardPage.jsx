import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Camera,
  FileText,
  Globe,
  Mic,
  Settings,
  Sparkles,
  Clock,
  ArrowRight,
  Loader2,
} from 'lucide-react';
import { useAccessibility } from '../context/AccessibilityContext';
import { useAudioNavigation } from '../context/AudioNavigationContext';
import { useSpeech } from '../hooks/useSpeech';
import { api } from '../services/api';
import { SpeechControls } from '../components/SpeechControls';
import { AlertBanner } from '../components/AlertBanner';

export function DashboardPage() {
  const { preferences, updatePreferences } = useAccessibility();
  const { registerPageMetadata } = useAudioNavigation();
  const speech = useSpeech();
  const [health, setHealth] = useState(null);
  const [history, setHistory] = useState({ conversations: [], analyzed_images: [], documents: [] });
  const [quickText, setQuickText] = useState('');
  const [targetLang, setTargetLang] = useState('te');
  const [translated, setTranslated] = useState('');
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState('');

  useEffect(() => {
    api.getHealth().then(setHealth).catch(() => setHealth(null));
    api.getHistory().then(setHistory).catch(() => {});
  }, []);

  useEffect(() => {
    const statusText = health
      ? `API connected. Gemini ${health.gemini_configured ? 'ready' : 'not configured'}.`
      : 'Checking backend connection.';
    return registerPageMetadata('/dashboard', {
      pageName: 'Dashboard',
      purpose: 'Central hub for VisionMate tools, quick multilingual translation, and recent history.',
      stateSummary: statusText,
      resultsText: translated ? `Translated text: ${translated}` : '',
      errorText: translateError,
      availableActions: ['Open AI Vision', 'Open Document Reader', 'Open Voice Assistant', 'Translate text'],
      suggestedCommand: 'Say Open Document Reader or Open AI Vision.',
    });
  }, [registerPageMetadata, health, translated, translateError]);

  const handleQuickTranslate = async (e) => {
    e.preventDefault();
    if (!quickText.trim()) return;
    setTranslating(true);
    setTranslateError('');
    try {
      const res = await api.translate({
        text: quickText,
        targetLanguage: targetLang,
        simplify: preferences.simplified_reading_mode,
      });
      setTranslated(res.translated_text);
    } catch (err) {
      setTranslateError(err.message);
    } finally {
      setTranslating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Welcome Section */}
      <section className="rounded-2xl bg-[#0F2347] text-white p-6 sm:p-8 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-bold">Welcome to VisionMate</h1>
          <p className="text-slate-200 text-sm sm:text-base">
            Choose an assistant tool below or adjust your accessibility settings anytime.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm">
          <span className="px-3 py-1.5 rounded-full bg-white/15 font-medium">
            API: {health ? 'Connected' : 'Offline / Checking'}
          </span>
          {health && (
            <>
              <span className="px-3 py-1.5 rounded-full bg-teal-500/25 text-teal-200 font-medium">
                AI: {health.gemini_configured ? `Gemini Ready (${health.gemini_model || 'gemini-3.5-flash-lite'})` : 'Gemini Key Needed'}
              </span>
              <span className="px-3 py-1.5 rounded-full bg-white/15 text-slate-100 font-medium">
                Voice Input: {health.speech_to_text_available ?? health.whisper_configured ? 'Whisper Ready' : 'Key Needed'}
              </span>
            </>
          )}
        </div>
      </section>

      {health && !health.gemini_configured && (
        <AlertBanner
          type="warning"
          title="Gemini API Key Not Configured"
          message="Add GEMINI_API_KEY to backend/.env and restart the backend to enable Chat, Vision AI, OCR explanations, Summarization, and Translation."
        />
      )}

      {health && !(health.speech_to_text_available ?? health.whisper_configured) && (
        <AlertBanner
          type="warning"
          title="Speech-to-Text Not Configured"
          message="Add GROQ_API_KEY to backend/.env and restart the backend to enable Whisper voice transcription."
        />
      )}

      {/* Primary Feature Cards */}
      <section aria-label="Core Assistant Tools" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        <Link
          to="/vision"
          className="vm-card group bg-white rounded-2xl p-6 shadow-sm border border-slate-200 hover:border-teal-500 transition-all flex flex-col justify-between gap-4"
        >
          <div className="space-y-3">
            <div className="w-12 h-12 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center">
              <Camera className="w-6 h-6" aria-hidden="true" />
            </div>
            <h2 className="text-xl font-bold">AI Image Assistant</h2>
            <p className="vm-muted text-slate-600 text-sm">
              Upload photos or use your camera for scene descriptions, object detection, and follow-up Q&A.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-teal-700 font-semibold text-sm group-hover:translate-x-1 transition-transform">
            Open Image Assistant <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </span>
        </Link>

        <Link
          to="/reader"
          className="vm-card group bg-white rounded-2xl p-6 shadow-sm border border-slate-200 hover:border-teal-500 transition-all flex flex-col justify-between gap-4"
        >
          <div className="space-y-3">
            <div className="w-12 h-12 rounded-xl bg-[#0F2347]/10 text-[#0F2347] flex items-center justify-center">
              <FileText className="w-6 h-6" aria-hidden="true" />
            </div>
            <h2 className="text-xl font-bold">Smart Document Reader</h2>
            <p className="vm-muted text-slate-600 text-sm">
              Extract text from signboards, product labels, and PDFs. Read aloud, simplify, and spot expiry dates.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-teal-700 font-semibold text-sm group-hover:translate-x-1 transition-transform">
            Open Document Reader <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </span>
        </Link>

        <Link
          to="/voice"
          className="vm-card group bg-white rounded-2xl p-6 shadow-sm border border-slate-200 hover:border-teal-500 transition-all flex flex-col justify-between gap-4"
        >
          <div className="space-y-3">
            <div className="w-12 h-12 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center">
              <Mic className="w-6 h-6" aria-hidden="true" />
            </div>
            <h2 className="text-xl font-bold">Voice Assistant</h2>
            <p className="vm-muted text-slate-600 text-sm">
              Ask questions with your microphone, control app features by voice, and listen to spoken replies.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-teal-700 font-semibold text-sm group-hover:translate-x-1 transition-transform">
            Open Voice Assistant <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </span>
        </Link>
      </section>

      {/* Translation Card + Quick Accessibility Settings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Quick Translation Card */}
        <section className="vm-card bg-white rounded-2xl p-6 shadow-sm border border-slate-200 space-y-4">
          <div className="flex items-center gap-3">
            <Globe className="w-6 h-6 text-teal-600" aria-hidden="true" />
            <h2 className="text-lg font-bold">Quick Multilingual Translator</h2>
          </div>
          <form onSubmit={handleQuickTranslate} className="space-y-3">
            <label htmlFor="quick-translate-input" className="sr-only">
              Text to translate
            </label>
            <textarea
              id="quick-translate-input"
              rows={3}
              value={quickText}
              onChange={(e) => setQuickText(e.target.value)}
              placeholder="Type or paste text to translate (e.g., into Telugu or Hindi)..."
              className="vm-input w-full rounded-xl border border-slate-300 p-3 text-sm"
            />
            <div className="flex flex-wrap items-center gap-3">
              <select
                aria-label="Target language"
                value={targetLang}
                onChange={(e) => setTargetLang(e.target.value)}
                className="vm-input rounded-xl border border-slate-300 px-3 py-2.5 text-sm min-h-[44px]"
              >
                <option value="te">Telugu</option>
                <option value="hi">Hindi</option>
                <option value="en">English</option>
                <option value="ta">Tamil</option>
                <option value="kn">Kannada</option>
              </select>
              <button
                type="submit"
                disabled={translating || !quickText.trim()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0F2347] hover:bg-[#1a3668] disabled:opacity-50 text-white font-semibold min-h-[44px]"
              >
                {translating && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                <span>Translate</span>
              </button>
            </div>
          </form>
          {translateError && <AlertBanner type="error" message={translateError} />}
          {translated && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <p className="text-sm whitespace-pre-wrap">{translated}</p>
              <SpeechControls text={translated} speech={speech} language={targetLang} />
            </div>
          )}
        </section>

        {/* Quick Accessibility Settings */}
        <section className="vm-card bg-white rounded-2xl p-6 shadow-sm border border-slate-200 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Settings className="w-6 h-6 text-[#0F2347]" aria-hidden="true" />
              <h2 className="text-lg font-bold">Quick Accessibility</h2>
            </div>
            <Link to="/settings" className="text-sm font-semibold text-teal-700 hover:underline">
              All Settings
            </Link>
          </div>

          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="font-medium text-sm">Text Size</span>
              <div className="flex gap-2" role="group" aria-label="Text size">
                {['small', 'medium', 'large', 'xlarge'].map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => updatePreferences({ text_size: sz })}
                    className={`px-3 py-2 rounded-lg text-xs font-semibold min-h-[44px] border ${
                      preferences.text_size === sz
                        ? 'bg-teal-600 text-white border-teal-600'
                        : 'border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {sz.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="font-medium text-sm">High Contrast Mode</span>
              <button
                type="button"
                role="switch"
                aria-checked={preferences.high_contrast}
                onClick={() => updatePreferences({ high_contrast: !preferences.high_contrast })}
                className={`px-4 py-2 rounded-xl font-semibold text-sm min-h-[44px] ${
                  preferences.high_contrast
                    ? 'bg-amber-400 text-black'
                    : 'bg-slate-200 text-slate-800'
                }`}
              >
                {preferences.high_contrast ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="font-medium text-sm">Simplified Reading Mode</span>
              <button
                type="button"
                role="switch"
                aria-checked={preferences.simplified_reading_mode}
                onClick={() =>
                  updatePreferences({
                    simplified_reading_mode: !preferences.simplified_reading_mode,
                  })
                }
                className={`px-4 py-2 rounded-xl font-semibold text-sm min-h-[44px] ${
                  preferences.simplified_reading_mode
                    ? 'bg-teal-600 text-white'
                    : 'bg-slate-200 text-slate-800'
                }`}
              >
                {preferences.simplified_reading_mode ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Recent Activity */}
      <section className="vm-card bg-white rounded-2xl p-6 shadow-sm border border-slate-200 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Clock className="w-5 h-5 text-teal-600" aria-hidden="true" />
            <h2 className="text-lg font-bold">Recent Activity</h2>
          </div>
          <Link to="/history" className="text-sm font-semibold text-teal-700 hover:underline">
            View Full History
          </Link>
        </div>

        {history.conversations.length === 0 &&
        history.analyzed_images.length === 0 &&
        history.documents.length === 0 ? (
          <p className="vm-muted text-slate-500 text-sm">
            No recent activity yet. Analyze an image, read a document, or start a voice chat to see
            your history here.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <p className="font-bold text-[#0F2347]">
                {history.analyzed_images.length} Analyzed Images
              </p>
              <p className="vm-muted text-slate-600 mt-1 truncate">
                {history.analyzed_images[0]?.filename || 'None yet'}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <p className="font-bold text-[#0F2347]">{history.documents.length} Documents</p>
              <p className="vm-muted text-slate-600 mt-1 truncate">
                {history.documents[0]?.filename || 'None yet'}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <p className="font-bold text-[#0F2347]">
                {history.conversations.length} Conversations
              </p>
              <p className="vm-muted text-slate-600 mt-1 truncate">
                {history.conversations[0]?.title || 'None yet'}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Extra Tools Shortcut */}
      <section className="vm-card bg-white rounded-2xl p-5 border border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Sparkles className="w-6 h-6 text-teal-600 shrink-0" aria-hidden="true" />
          <div>
            <h2 className="font-bold">Additional Accessibility Tools</h2>
            <p className="vm-muted text-sm text-slate-600">
              Currency Reader, Handwriting Reader, Document Summarizer, and Emergency SOS.
            </p>
          </div>
        </div>
        <Link
          to="/tools"
          className="px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold min-h-[44px] inline-flex items-center"
        >
          Open Tools
        </Link>
      </section>
    </div>
  );
}
