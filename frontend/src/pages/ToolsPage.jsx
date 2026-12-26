import React, { useEffect, useState } from 'react';
import { Banknote, PenTool, FileSpreadsheet, AlertOctagon, Loader2, MapPin } from 'lucide-react';
import { useAccessibility } from '../context/AccessibilityContext';
import { useAudioNavigation } from '../context/AudioNavigationContext';
import { useSpeech } from '../hooks/useSpeech';
import { api } from '../services/api';
import { SpeechControls } from '../components/SpeechControls';
import { AlertBanner } from '../components/AlertBanner';

export function ToolsPage() {
  const { preferences } = useAccessibility();
  const { registerPageHandlers, registerPageMetadata, announce } = useAudioNavigation();
  const speech = useSpeech();

  // Feature 1: Currency Reader
  const [currencyResult, setCurrencyResult] = useState(null);
  const [currencyLoading, setCurrencyLoading] = useState(false);

  // Feature 2: Handwriting Reader
  const [handwritingResult, setHandwritingResult] = useState(null);
  const [handwritingLoading, setHandwritingLoading] = useState(false);

  // Feature 3: Document Summarizer
  const [docText, setDocText] = useState('');
  const [summaryResult, setSummaryResult] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(false);

  // Feature 5: Emergency SOS
  const [sosConfirmOpen, setSosConfirmOpen] = useState(false);
  const [sosLocation, setSosLocation] = useState(null);
  const [sosStatus, setSosStatus] = useState('');

  const [error, setError] = useState('');

  const handleCurrencyUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCurrencyLoading(true);
    setError('');
    try {
      const res = await api.readCurrency(file, preferences.preferred_language);
      setCurrencyResult(res);
      speech.speak(res.announcement_text, preferences.preferred_language);
    } catch (err) {
      setError(err.message);
    } finally {
      setCurrencyLoading(false);
    }
  };

  const handleHandwritingUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setHandwritingLoading(true);
    setError('');
    try {
      const res = await api.readHandwriting(file, preferences.preferred_language);
      setHandwritingResult(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setHandwritingLoading(false);
    }
  };

  const handleSummarize = async (e) => {
    e.preventDefault();
    if (!docText.trim()) return;
    setSummaryLoading(true);
    setError('');
    try {
      const res = await api.summarize({
        text: docText,
        language: preferences.preferred_language,
        simpleMode: true,
      });
      setSummaryResult(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setSummaryLoading(false);
    }
  };

  const prepareSOS = () => {
    setSosStatus('');
    setSosConfirmOpen(true);
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setSosLocation({
            lat: pos.coords.latitude.toFixed(5),
            lng: pos.coords.longitude.toFixed(5),
          });
        },
        () => {
          setSosLocation({ unavailable: true });
        }
      );
    }
  };

  const confirmSendSOS = () => {
    const contact = preferences.emergency_contact_phone || 'Registered Emergency Contact (Demo)';
    const locText =
      sosLocation && !sosLocation.unavailable
        ? `Lat ${sosLocation.lat}, Lng ${sosLocation.lng}`
        : 'Location unavailable';
    const alertMsg = `Simulated SOS Alert prepared for ${contact}. Location: ${locText}. Please call local emergency services directly in a real emergency.`;
    setSosStatus(alertMsg);
    setSosConfirmOpen(false);
    speech.speak(alertMsg, preferences.preferred_language);
  };

  useEffect(() => {
    return registerPageHandlers('/tools', {
      trigger_sos: async () => {
        prepareSOS();
        confirmSendSOS();
        return '';
      },
      read_aloud: async () => {
        if (currencyResult?.announcement_text) {
          await announce(currencyResult.announcement_text, { forceSpeak: true });
        } else if (summaryResult?.summary) {
          await announce(summaryResult.summary, { forceSpeak: true });
        }
      },
    });
  });

  useEffect(() => {
    const results =
      currencyResult?.announcement_text ||
      handwritingResult?.extracted_text ||
      summaryResult?.summary ||
      sosStatus ||
      '';
    return registerPageMetadata('/tools', {
      pageName: 'Additional Accessibility Tools',
      purpose: 'Smart Currency Reader, Handwritten Text Reader, Long Document Summarizer, and Emergency SOS.',
      stateSummary: results ? 'Tool output is ready.' : 'All four accessibility tools are ready.',
      resultsText: results,
      errorText: error,
      availableActions: ['Scan Currency Note', 'Upload Handwritten Note', 'Summarize Document', 'Trigger Emergency SOS'],
      suggestedCommand: 'Say Read the page or Emergency SOS.',
    });
  }, [registerPageMetadata, currencyResult, handwritingResult, summaryResult, sosStatus, error]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#0F2347]">Additional Accessibility Tools</h1>
        <p className="vm-muted text-slate-600 mt-1">
          Smart Currency Reader, Handwriting Reader, Document Summarizer, and Emergency SOS.
        </p>
      </div>

      {error && <AlertBanner type="error" message={error} />}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Feature 1: Smart Currency Reader */}
        <section className="vm-card bg-white rounded-2xl p-6 shadow-sm border border-slate-200 space-y-4">
          <div className="flex items-center gap-3">
            <Banknote className="w-6 h-6 text-teal-600" aria-hidden="true" />
            <h2 className="text-lg font-bold">Smart Currency Reader</h2>
          </div>
          <p className="vm-muted text-sm text-slate-600">
            Upload a photo of a banknote to identify its currency and denomination aloud.
          </p>
          <label className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#0F2347] hover:bg-[#1a3668] text-white font-semibold cursor-pointer min-h-[44px]">
            {currencyLoading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            <span>{currencyLoading ? 'Identifying...' : 'Scan Currency Note'}</span>
            <input
              type="file"
              accept="image/*"
              onChange={handleCurrencyUpload}
              className="sr-only"
              aria-label="Upload currency image"
            />
          </label>
          {currencyResult && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-sm">
              <p className="font-bold text-base">
                {currencyResult.denomination} ({currencyResult.currency_detected})
              </p>
              <p>{currencyResult.announcement_text}</p>
              <p className="text-xs text-slate-500">{currencyResult.uncertainty_notice}</p>
              <SpeechControls
                text={currencyResult.announcement_text}
                speech={speech}
                language={preferences.preferred_language}
              />
            </div>
          )}
        </section>

        {/* Feature 2: Handwritten Text Reader */}
        <section className="vm-card bg-white rounded-2xl p-6 shadow-sm border border-slate-200 space-y-4">
          <div className="flex items-center gap-3">
            <PenTool className="w-6 h-6 text-teal-600" aria-hidden="true" />
            <h2 className="text-lg font-bold">Handwritten Text Reader</h2>
          </div>
          <p className="vm-muted text-sm text-slate-600">
            Extract handwritten notes, read them aloud, and get a simple explanation.
          </p>
          <label className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold cursor-pointer min-h-[44px]">
            {handwritingLoading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            <span>{handwritingLoading ? 'Reading...' : 'Upload Handwritten Note'}</span>
            <input
              type="file"
              accept="image/*"
              onChange={handleHandwritingUpload}
              className="sr-only"
              aria-label="Upload handwritten note image"
            />
          </label>
          {handwritingResult && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-sm">
              <p className="font-bold">Extracted Handwriting:</p>
              <p className="whitespace-pre-wrap">{handwritingResult.extracted_text}</p>
              {handwritingResult.explanation && (
                <>
                  <p className="font-bold pt-2">Explanation:</p>
                  <p>{handwritingResult.explanation}</p>
                </>
              )}
              <SpeechControls
                text={
                  handwritingResult.explanation
                    ? `${handwritingResult.extracted_text}. ${handwritingResult.explanation}`
                    : handwritingResult.extracted_text
                }
                speech={speech}
                language={preferences.preferred_language}
              />
            </div>
          )}
        </section>
      </div>

      {/* Feature 3: Document Summarizer */}
      <section className="vm-card bg-white rounded-2xl p-6 shadow-sm border border-slate-200 space-y-4">
        <div className="flex items-center gap-3">
          <FileSpreadsheet className="w-6 h-6 text-[#0F2347]" aria-hidden="true" />
          <h2 className="text-lg font-bold">Long Document Summarizer</h2>
        </div>
        <form onSubmit={handleSummarize} className="space-y-3">
          <label htmlFor="doc-summarize-input" className="sr-only">
            Paste document text to summarize
          </label>
          <textarea
            id="doc-summarize-input"
            rows={4}
            value={docText}
            onChange={(e) => setDocText(e.target.value)}
            placeholder="Paste lengthy document text here to extract key points, dates, amounts, and a simple summary..."
            className="vm-input w-full rounded-xl border border-slate-300 p-3 text-sm"
          />
          <button
            type="submit"
            disabled={summaryLoading || !docText.trim()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0F2347] hover:bg-[#1a3668] disabled:opacity-50 text-white font-semibold min-h-[44px]"
          >
            {summaryLoading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            <span>Summarize Document</span>
          </button>
        </form>
        {summaryResult && (
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-sm">
            <p className="font-bold text-base">Summary</p>
            <p>{summaryResult.summary}</p>
            {summaryResult.key_points?.length > 0 && (
              <ul className="list-disc pl-5 space-y-1">
                {summaryResult.key_points.map((pt, i) => (
                  <li key={i}>{pt}</li>
                ))}
              </ul>
            )}
            <SpeechControls
              text={summaryResult.summary}
              speech={speech}
              language={preferences.preferred_language}
            />
          </div>
        )}
      </section>

      {/* Feature 5: Emergency SOS Assistance */}
      <section className="vm-card bg-rose-50 rounded-2xl p-6 border-2 border-rose-300 space-y-4">
        <div className="flex items-center gap-3 text-rose-900">
          <AlertOctagon className="w-7 h-7 text-rose-600 shrink-0" aria-hidden="true" />
          <div>
            <h2 className="text-lg font-bold">Emergency SOS Assistance (Demo Mode)</h2>
            <p className="text-sm">
              Alerts are only prepared after your explicit confirmation. Never rely on this app as a replacement for emergency services (e.g., 112 / 911).
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={prepareSOS}
          className="px-6 py-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-base min-h-[48px] shadow-sm"
        >
          Trigger Emergency SOS
        </button>

        {sosConfirmOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="sos-confirm-title"
            className="p-5 rounded-xl bg-white border-2 border-rose-500 space-y-3"
          >
            <h3 id="sos-confirm-title" className="font-bold text-rose-900">
              Confirm Emergency Alert
            </h3>
            <p className="text-sm flex items-center gap-2">
              <MapPin className="w-4 h-4 text-rose-600" aria-hidden="true" />
              <span>
                {sosLocation
                  ? sosLocation.unavailable
                    ? 'Location permission unavailable'
                    : `Coordinates: ${sosLocation.lat}, ${sosLocation.lng}`
                  : 'Requesting location...'}
              </span>
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={confirmSendSOS}
                className="px-5 py-2.5 rounded-xl bg-rose-600 text-white font-bold min-h-[44px]"
              >
                Confirm & Send Demo Alert
              </button>
              <button
                type="button"
                onClick={() => setSosConfirmOpen(false)}
                className="px-5 py-2.5 rounded-xl bg-slate-200 text-slate-900 font-semibold min-h-[44px]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {sosStatus && <AlertBanner type="warning" title="SOS Demo Result" message={sosStatus} />}
      </section>
    </div>
  );
}
