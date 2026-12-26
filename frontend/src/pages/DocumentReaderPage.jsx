import React, { useEffect, useMemo, useState } from 'react';
import {
  FileText,
  Upload,
  Loader2,
  Sparkles,
  Globe,
  Send,
  Copy,
  Check,
  CheckCircle2,
  AlertTriangle,
  LayoutList,
  AlignLeft,
} from 'lucide-react';
import { useAccessibility } from '../context/AccessibilityContext';
import { useAudioNavigation } from '../context/AudioNavigationContext';
import { useSpeech } from '../hooks/useSpeech';
import { api, extractErrorMessage } from '../services/api';
import { SpeechControls } from '../components/SpeechControls';
import { AlertBanner } from '../components/AlertBanner';
import { LoadingSkeleton } from '../components/LoadingSkeleton';

const DOC_TYPE_LABELS = {
  payment_receipt: 'Payment Receipt',
  application_form: 'Application Form',
  notice: 'Notice',
  product_label: 'Product Label',
  general_document: 'Document',
};

function buildFormattedPlainText(formattedDoc, fallbackText) {
  if (!formattedDoc) return fallbackText || '';
  const parts = [];
  if (formattedDoc.title) parts.push(formattedDoc.title);
  if (formattedDoc.status_badge) parts.push(`Status: ${formattedDoc.status_badge}`);

  const seen = new Set();
  const addPair = (pair) => {
    const key = `${pair.label}::${pair.value}`;
    if (!seen.has(key)) {
      seen.add(key);
      parts.push(`${pair.label}: ${pair.value}`);
    }
  };

  (formattedDoc.highlights || []).forEach(addPair);
  (formattedDoc.fields || []).forEach(addPair);
  (formattedDoc.sections || []).forEach((sec) => {
    if (sec.heading) parts.push(`${sec.heading}: ${sec.content}`);
    else parts.push(sec.content);
  });
  (formattedDoc.notes || []).forEach((note) => parts.push(note));
  if (formattedDoc.unclear_notice) parts.push(formattedDoc.unclear_notice);

  return parts.join('\n') || fallbackText || '';
}

export function DocumentReaderPage() {
  const { preferences, reopenPayload, setReopenPayload, setActiveMedia } = useAccessibility();
  const { registerPageHandlers, registerPageMetadata, announce, recordObservation } = useAudioNavigation();
  const speech = useSpeech();

  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [ocrResult, setOcrResult] = useState(null);
  const [activeView, setActiveView] = useState('formatted'); // 'formatted' | 'raw'
  const [copiedMode, setCopiedMode] = useState(''); // 'formatted' | 'raw' | ''
  const [summaryResult, setSummaryResult] = useState(null);
  const [summarizing, setSummarizing] = useState(false);
  const [targetLang, setTargetLang] = useState('te');
  const [translatedText, setTranslatedText] = useState('');
  const [translatedLang, setTranslatedLang] = useState('');
  const [translating, setTranslating] = useState(false);
  const [error, setError] = useState('');

  // Follow-up contextual Q&A about the uploaded document
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [docConversationId, setDocConversationId] = useState(null);
  const [docChatHistory, setDocChatHistory] = useState([]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    if (reopenPayload?.type === 'document') {
      const doc = reopenPayload.data;
      const hasFormatted = Boolean(doc.formatted_document);
      setOcrResult({
        document_id: doc.document_id,
        filename: doc.filename,
        extracted_text: doc.extracted_text,
        simple_explanation: doc.summary,
        important_information: doc.important_information || {},
        formatted_document: doc.formatted_document || null,
        uncertainty_notice: 'Verify critical dates, prices, and instructions independently.',
      });
      setActiveView(hasFormatted ? 'formatted' : 'raw');
      setActiveMedia({
        type: 'document',
        imageId: null,
        documentId: doc.document_id,
        filename: doc.filename || 'Reopened document',
      });
      setReopenPayload(null);
    }
  }, [reopenPayload, setReopenPayload, setActiveMedia]);

  const handleExtract = async (selectedFile) => {
    const target = selectedFile || file;
    if (!target) return;

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (target.type?.startsWith('image/')) {
      setPreviewUrl(URL.createObjectURL(target));
    } else {
      setPreviewUrl('');
    }

    setLoading(true);
    setError('');
    setSummaryResult(null);
    setTranslatedText('');
    setTranslatedLang('');
    setDocConversationId(null);
    setDocChatHistory([]);
    setCopiedMode('');
    try {
      const res = await api.extractOCR(target, preferences.preferred_language, true);
      setOcrResult(res);
      setActiveView(res.formatted_document ? 'formatted' : 'raw');
      setActiveMedia({
        type: 'document',
        imageId: null,
        documentId: res.document_id,
        filename: res.filename || target.name,
      });
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not extract document text.'));
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async (textToCopy, mode) => {
    if (!textToCopy) return;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopiedMode(mode);
      setTimeout(() => setCopiedMode(''), 2000);
    } catch {
      setError('Could not copy text to clipboard.');
    }
  };

  const handleSummarize = async () => {
    if (!ocrResult?.extracted_text) return;
    setSummarizing(true);
    setError('');
    try {
      const res = await api.summarize({
        text: ocrResult.extracted_text,
        language: preferences.preferred_language,
        simpleMode: preferences.simplified_reading_mode,
      });
      setSummaryResult(res);
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not summarize document.'));
    } finally {
      setSummarizing(false);
    }
  };

  const handleTranslate = async () => {
    if (translating) return;
    const textToTranslate =
      activeView === 'formatted' && formattedDoc
        ? formattedPlainText
        : ocrResult?.extracted_text || '';
    if (!textToTranslate.trim()) {
      setError('No document text available to translate.');
      return;
    }
    if (!targetLang) {
      setError('Please select a target language.');
      return;
    }
    setTranslating(true);
    setError('');
    try {
      const res = await api.translate({
        text: textToTranslate,
        targetLanguage: targetLang,
        simplify: preferences.simplified_reading_mode,
      });
      setTranslatedText(res.translated_text || '');
      setTranslatedLang(res.target_language || targetLang);
    } catch (err) {
      setError(extractErrorMessage(err, 'Translation failed. Please try again.'));
    } finally {
      setTranslating(false);
    }
  };

  const handleAskDocumentQuestion = async (e) => {
    e.preventDefault();
    if (!question.trim() || !ocrResult?.document_id) return;
    const userQ = question.trim();
    setQuestion('');
    setAsking(true);
    setError('');
    try {
      const res = await api.chat({
        message: userQ,
        conversationId: docConversationId,
        documentId: ocrResult.document_id,
        language: preferences.preferred_language,
        simpleMode: preferences.simplified_reading_mode,
      });
      setDocConversationId(res.conversation_id);
      setDocChatHistory((prev) => [
        ...prev,
        { role: 'user', content: userQ },
        { role: 'assistant', content: res.reply },
      ]);
    } catch (err) {
      setError(err.message);
    } finally {
      setAsking(false);
    }
  };

  const info = ocrResult?.important_information || {};
  const formattedDoc = ocrResult?.formatted_document || null;
  const hasRawText = Boolean(ocrResult?.extracted_text && ocrResult.extracted_text.trim());

  const formattedPlainText = useMemo(
    () => buildFormattedPlainText(formattedDoc, ocrResult?.extracted_text),
    [formattedDoc, ocrResult?.extracted_text]
  );

  const activeSpeechText =
    activeView === 'formatted' && formattedDoc
      ? formattedPlainText
      : ocrResult?.extracted_text || '';

  useEffect(() => {
    return registerPageHandlers('/reader', {
      switch_view: async (params) => {
        const nextView = params?.view === 'raw' ? 'raw' : 'formatted';
        setActiveView(nextView);
        return `Switched to ${nextView === 'raw' ? 'Original OCR Text' : 'Formatted View'}.`;
      },
      copy_text: async () => {
        if (!activeSpeechText) return 'No document text available to copy.';
        await handleCopy(activeSpeechText, activeView);
        return 'Copied document text.';
      },
      summarize_document: async () => {
        await handleSummarize();
        recordObservation('summarization', true);
        return '';
      },
      translate_text: async (params) => {
        if (params?.target_language) setTargetLang(params.target_language);
        await handleTranslate();
        recordObservation('translation', true);
        return '';
      },
      read_aloud: async () => {
        if (activeSpeechText) {
          await announce(activeSpeechText, { forceSpeak: true });
        }
      },
    });
  });

  useEffect(() => {
    let stateSummary = 'You can upload a PDF or image to extract and read its text.';
    if (loading) {
      stateSummary = 'Your document is being processed. Please wait.';
    } else if (error) {
      stateSummary = 'Document processing encountered an error. You can say read the error message or retry.';
    } else if (translating) {
      stateSummary = 'Translating your document. Please wait.';
    } else if (translatedText) {
      stateSummary = `Your document has been translated into ${(translatedLang || targetLang).toUpperCase()}. You can listen to the translation or return to the original text.`;
    } else if (ocrResult) {
      stateSummary = `Your document has been processed. ${activeView === 'formatted' ? 'Formatted View' : 'Original OCR Text'} is active. You can read, translate, summarize, or ask questions about it.`;
    }

    return registerPageMetadata('/reader', {
      pageName: 'Smart Document Reader',
      purpose: 'Extract text from images and PDFs, view formatted or raw OCR text, translate, summarize, and ask questions.',
      stateSummary,
      resultsText: translatedText || activeSpeechText,
      errorText: error,
      availableActions: ['Read the page', 'Formatted view', 'Original OCR text', 'Translate', 'Summarize', 'Copy text'],
      suggestedCommand: ocrResult
        ? 'Say Read the page, Translate to Telugu, or Summarize.'
        : 'Upload a PDF or image to get started.',
    });
  }, [registerPageMetadata, loading, error, translating, translatedText, translatedLang, targetLang, ocrResult, activeView, activeSpeechText]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#0F2347]">Smart Document Reader</h1>
        <p className="vm-muted text-slate-600 mt-1">
          Upload receipts, forms, notices, product labels, or PDFs to view structured details, raw OCR text, read aloud, or ask questions.
        </p>
      </div>

      {/* Upload Bar */}
      <div className="vm-card bg-white rounded-2xl p-6 shadow-sm border border-slate-200 flex flex-wrap items-center gap-4">
        <label className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#0F2347] hover:bg-[#1a3668] text-white font-semibold cursor-pointer min-h-[44px]">
          <Upload className="w-5 h-5" aria-hidden="true" />
          <span>Upload Image or PDF</span>
          <input
            type="file"
            accept="image/*,application/pdf"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                setFile(f);
                handleExtract(f);
              }
            }}
            className="sr-only"
            aria-label="Upload document or image for OCR"
          />
        </label>
        {file && <span className="text-sm font-medium truncate max-w-xs">{file.name}</span>}
      </div>

      {error && <AlertBanner type="error" message={error} />}

      {loading && (
        <div className="vm-card bg-white rounded-2xl p-6 border border-slate-200">
          <LoadingSkeleton lines={6} />
        </div>
      )}

      {ocrResult && !loading && (
        <div className="space-y-6">
          {/* Document Preview + OCR Display Modes */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Uploaded Document Preview */}
            {(previewUrl || ocrResult.filename) && (
              <section className="lg:col-span-4 vm-card bg-white rounded-2xl p-5 shadow-sm border border-slate-200 space-y-3">
                <h2 className="text-base font-bold text-[#0F2347]">Uploaded Document</h2>
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt={`Uploaded document preview: ${ocrResult.filename}`}
                    className="w-full max-h-80 object-contain rounded-xl bg-slate-100 border border-slate-200"
                  />
                ) : (
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-3">
                    <FileText className="w-8 h-8 text-teal-600 shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="font-semibold text-sm truncate">{ocrResult.filename}</p>
                      <p className="vm-muted text-xs text-slate-500">Document Preview</p>
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* Dual-Mode OCR Content Panel */}
            <section
              className={`${
                previewUrl || ocrResult.filename ? 'lg:col-span-8' : 'lg:col-span-12'
              } vm-card bg-white rounded-2xl p-5 sm:p-6 shadow-sm border border-slate-200 space-y-4`}
            >
              {/* View Switcher Tabs + Read Aloud */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <div
                  role="tablist"
                  aria-label="OCR Display Mode"
                  className="inline-flex rounded-xl bg-slate-100 p-1 gap-1 self-start"
                >
                  <button
                    type="button"
                    role="tab"
                    id="tab-formatted"
                    aria-selected={activeView === 'formatted'}
                    aria-controls="panel-formatted"
                    onClick={() => setActiveView('formatted')}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold min-h-[40px] transition-colors ${
                      activeView === 'formatted'
                        ? 'bg-[#0F2347] text-white shadow-sm'
                        : 'text-slate-700 hover:bg-white'
                    }`}
                  >
                    <LayoutList className="w-4 h-4" aria-hidden="true" />
                    <span>Formatted View</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    id="tab-raw"
                    aria-selected={activeView === 'raw'}
                    aria-controls="panel-raw"
                    onClick={() => setActiveView('raw')}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold min-h-[40px] transition-colors ${
                      activeView === 'raw'
                        ? 'bg-[#0F2347] text-white shadow-sm'
                        : 'text-slate-700 hover:bg-white'
                    }`}
                  >
                    <AlignLeft className="w-4 h-4" aria-hidden="true" />
                    <span>Original OCR Text</span>
                  </button>
                </div>

                <SpeechControls
                  text={activeSpeechText}
                  speech={speech}
                  language={preferences.preferred_language}
                  label="Read Aloud"
                />
              </div>

              {!hasRawText ? (
                <div className="p-6 rounded-xl bg-slate-50 border border-slate-200 text-center space-y-2">
                  <p className="font-semibold text-[#0F2347]">No readable text was found in this document.</p>
                  <p className="vm-muted text-sm text-slate-600">
                    Try uploading a clearer image with good lighting and sharp focus.
                  </p>
                </div>
              ) : activeView === 'formatted' ? (
                <div
                  role="tabpanel"
                  id="panel-formatted"
                  aria-labelledby="tab-formatted"
                  className="space-y-4"
                >
                  {!formattedDoc ? (
                    <div className="space-y-3">
                      <AlertBanner
                        type="info"
                        message="Structured formatting was not available for this document. Showing Original OCR Text."
                      />
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 whitespace-pre-wrap break-words leading-relaxed max-h-96 overflow-y-auto">
                        {ocrResult.extracted_text}
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Header & Copy Formatted Text */}
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-1">
                          <span className="inline-block text-xs font-semibold uppercase tracking-wide px-2.5 py-1 rounded-full bg-teal-100 text-teal-900">
                            {DOC_TYPE_LABELS[formattedDoc.document_type] || 'Document'}
                          </span>
                          {formattedDoc.title && (
                            <h2 className="text-lg sm:text-xl font-bold text-[#0F2347]">
                              {formattedDoc.title}
                            </h2>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy(formattedPlainText, 'formatted')}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold min-h-[40px]"
                        >
                          {copiedMode === 'formatted' ? (
                            <Check className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                          ) : (
                            <Copy className="w-4 h-4 text-[#0F2347]" aria-hidden="true" />
                          )}
                          <span>{copiedMode === 'formatted' ? 'Copied!' : 'Copy Formatted Text'}</span>
                        </button>
                      </div>

                      {/* Status Badge */}
                      {formattedDoc.status_badge && (
                        <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-950 font-semibold text-sm">
                          <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" aria-hidden="true" />
                          <span>Status: {formattedDoc.status_badge}</span>
                        </div>
                      )}

                      {/* Highlighted Key Information */}
                      {formattedDoc.highlights?.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {formattedDoc.highlights.map((item, idx) => (
                            <div
                              key={idx}
                              className="p-3.5 rounded-xl bg-[#0F2347]/5 border-l-4 border-teal-600 space-y-0.5"
                            >
                              <p className="text-xs font-bold uppercase tracking-wide text-teal-800">
                                {item.label}
                              </p>
                              <p className="text-base font-bold text-[#0F2347] break-words">
                                {item.value}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Structured Label-Value Fields (Responsive Cards on Mobile, Table on Tablet/Desktop) */}
                      {formattedDoc.fields?.length > 0 && (
                        <div className="rounded-xl border border-slate-200 overflow-hidden">
                          <div className="hidden sm:block">
                            <table className="w-full text-sm text-left border-collapse">
                              <tbody>
                                {formattedDoc.fields.map((field, idx) => (
                                  <tr
                                    key={idx}
                                    className={idx % 2 === 0 ? 'bg-slate-50' : 'bg-white'}
                                  >
                                    <th
                                      scope="row"
                                      className="px-4 py-3 font-semibold text-[#0F2347] w-2/5 align-top border-b border-slate-200"
                                    >
                                      {field.label}
                                    </th>
                                    <td className="px-4 py-3 text-slate-900 break-words border-b border-slate-200">
                                      {field.value}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                          <div className="sm:hidden divide-y divide-slate-200">
                            {formattedDoc.fields.map((field, idx) => (
                              <div key={idx} className="p-3.5 bg-white space-y-1">
                                <p className="text-xs font-bold text-[#0F2347]">{field.label}</p>
                                <p className="text-sm text-slate-900 break-words">{field.value}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Document Sections */}
                      {formattedDoc.sections?.length > 0 && (
                        <div className="space-y-3">
                          {formattedDoc.sections.map((sec, idx) => (
                            <div
                              key={idx}
                              className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1"
                            >
                              {sec.heading && (
                                <h3 className="font-bold text-sm text-[#0F2347]">{sec.heading}</h3>
                              )}
                              <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                                {sec.content}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Important Notes & Next Steps */}
                      {formattedDoc.notes?.length > 0 && (
                        <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 space-y-2">
                          <h3 className="font-bold text-sm text-amber-950">Important Notes</h3>
                          <ul className="space-y-1.5 text-sm text-amber-950">
                            {formattedDoc.notes.map((note, idx) => (
                              <li key={idx} className="leading-relaxed break-words">
                                {note}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* Unclear OCR Verification Notice */}
                      {formattedDoc.unclear_notice && (
                        <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-sm">
                          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>{formattedDoc.unclear_notice}</span>
                        </div>
                      )}
                    </>
                  )}
                </div>
              ) : (
                <div
                  role="tabpanel"
                  id="panel-raw"
                  aria-labelledby="tab-raw"
                  className="space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-[#0F2347]">Original OCR Text</h2>
                    <button
                      type="button"
                      onClick={() => handleCopy(ocrResult.extracted_text, 'raw')}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold min-h-[40px]"
                    >
                      {copiedMode === 'raw' ? (
                        <Check className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                      ) : (
                        <Copy className="w-4 h-4 text-[#0F2347]" aria-hidden="true" />
                      )}
                      <span>{copiedMode === 'raw' ? 'Copied!' : 'Copy Original Text'}</span>
                    </button>
                  </div>
                  <pre className="p-4 rounded-xl bg-slate-50 border border-slate-200 whitespace-pre-wrap break-words select-text font-mono text-sm leading-relaxed max-h-96 overflow-y-auto">
                    {ocrResult.extracted_text}
                  </pre>
                </div>
              )}

              {/* Action Buttons: Summarize & Translate */}
              {hasRawText && (
                <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={handleSummarize}
                    disabled={summarizing}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0F2347] hover:bg-[#1a3668] text-white font-semibold min-h-[44px]"
                  >
                    {summarizing ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>Summarize</span>
                  </button>

                  <select
                    aria-label="Select translation language"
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
                    type="button"
                    onClick={handleTranslate}
                    disabled={translating || !hasRawText}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-semibold min-h-[44px]"
                  >
                    {translating ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Globe className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>{translating ? 'Translating document...' : 'Translate'}</span>
                  </button>
                </div>
              )}
            </section>
          </div>

          {/* Simple Explanation & Important Info */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {ocrResult.simple_explanation && (
              <section className="vm-card bg-white rounded-2xl p-6 shadow-sm border border-slate-200 space-y-3">
                <h2 className="text-lg font-bold">Simple Explanation</h2>
                <p className="leading-relaxed whitespace-pre-wrap">{ocrResult.simple_explanation}</p>
                <SpeechControls
                  text={ocrResult.simple_explanation}
                  speech={speech}
                  language={preferences.preferred_language}
                  label="Read Aloud"
                />
              </section>
            )}

            <section className="vm-card bg-white rounded-2xl p-6 shadow-sm border border-slate-200 space-y-3">
              <h2 className="text-lg font-bold">Important Information Detected</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="font-bold text-[#0F2347]">Prices / Amounts</p>
                  <p className="mt-1">{info.prices?.length ? info.prices.join(', ') : 'None found'}</p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="font-bold text-[#0F2347]">Expiry Dates</p>
                  <p className="mt-1">
                    {info.expiry_dates?.length ? info.expiry_dates.join(', ') : 'None found'}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="font-bold text-[#0F2347]">Product / Entity Names</p>
                  <p className="mt-1">
                    {info.product_names?.length ? info.product_names.join(', ') : 'None found'}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="font-bold text-[#0F2347]">Other Dates</p>
                  <p className="mt-1">{info.dates?.length ? info.dates.join(', ') : 'None found'}</p>
                </div>
              </div>
            </section>
          </div>

          {/* Summary Result */}
          {summaryResult && (
            <section className="vm-card bg-white rounded-2xl p-6 shadow-sm border border-slate-200 space-y-3">
              <h2 className="text-lg font-bold">Document Summary</h2>
              <p className="leading-relaxed">{summaryResult.summary}</p>
              {summaryResult.key_points?.length > 0 && (
                <ul className="list-disc pl-5 space-y-1 text-sm">
                  {summaryResult.key_points.map((pt, idx) => (
                    <li key={idx}>{pt}</li>
                  ))}
                </ul>
              )}
              <SpeechControls
                text={summaryResult.summary}
                speech={speech}
                language={preferences.preferred_language}
                label="Read Aloud"
              />
            </section>
          )}

          {/* Translated Text */}
          {translatedText && (
            <section
              aria-live="polite"
              className="vm-card bg-white rounded-2xl p-6 shadow-sm border border-slate-200 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold">
                  Translated Text ({(translatedLang || targetLang).toUpperCase()})
                </h2>
                <button
                  type="button"
                  onClick={() => handleCopy(translatedText, 'translated')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold min-h-[40px]"
                >
                  {copiedMode === 'translated' ? (
                    <Check className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <Copy className="w-4 h-4 text-[#0F2347]" aria-hidden="true" />
                  )}
                  <span>{copiedMode === 'translated' ? 'Copied!' : 'Copy Translated Text'}</span>
                </button>
              </div>
              <p className="leading-relaxed whitespace-pre-wrap break-words">{translatedText}</p>
              <SpeechControls
                text={translatedText}
                speech={speech}
                language={translatedLang || targetLang}
                label="Read Translation Aloud"
              />
            </section>
          )}

          <AlertBanner type="info" title="Accuracy Notice" message={ocrResult.uncertainty_notice} />

          {/* Contextual Follow-Up Questions on Document */}
          <section className="vm-card bg-white rounded-2xl p-6 shadow-sm border border-slate-200 space-y-4">
            <h2 className="font-bold text-lg">Ask a Follow-Up Question About This Document</h2>
            {docChatHistory.length > 0 && (
              <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                {docChatHistory.map((msg, i) => (
                  <div
                    key={i}
                    className={`p-3.5 rounded-xl text-sm ${
                      msg.role === 'user'
                        ? 'bg-[#0F2347] text-white ml-auto max-w-[85%]'
                        : 'bg-slate-100 text-slate-900 mr-auto max-w-[85%] space-y-2'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                    {msg.role === 'assistant' && (
                      <SpeechControls
                        text={msg.content}
                        speech={speech}
                        language={preferences.preferred_language}
                        label="Read Aloud"
                      />
                    )}
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleAskDocumentQuestion} className="flex flex-col sm:flex-row gap-3">
              <label htmlFor="doc-followup-input" className="sr-only">
                Ask a question about this document
              </label>
              <input
                id="doc-followup-input"
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder='e.g., "What is the total amount?" or "Explain the instructions simply"'
                className="vm-input flex-1 rounded-xl border border-slate-300 px-4 py-3 text-sm min-h-[44px]"
              />
              <button
                type="submit"
                disabled={asking || !question.trim()}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-semibold min-h-[44px]"
              >
                {asking ? (
                  <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="w-5 h-5" aria-hidden="true" />
                )}
                <span>Ask</span>
              </button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
