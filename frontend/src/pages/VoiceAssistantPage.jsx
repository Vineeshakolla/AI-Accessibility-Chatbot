import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mic, MicOff, Send, Loader2, Sparkles } from 'lucide-react';
import { useAccessibility } from '../context/AccessibilityContext';
import { useAudioNavigation } from '../context/AudioNavigationContext';
import { useSpeech } from '../hooks/useSpeech';
import { api } from '../services/api';
import { SpeechControls } from '../components/SpeechControls';
import { AlertBanner } from '../components/AlertBanner';

export function VoiceAssistantPage() {
  const navigate = useNavigate();
  const { preferences, activeMedia, setActiveMedia } = useAccessibility();
  const { registerPageMetadata } = useAudioNavigation();
  const speech = useSpeech();

  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [statusText, setStatusText] = useState('Tap the microphone and speak your question or command.');
  const [inputText, setInputText] = useState('');
  const [conversationId, setConversationId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [error, setError] = useState('');

  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);

  const handleVoiceCommand = async (transcript) => {
    const lower = transcript.toLowerCase().trim();

    if (lower.includes('open image') || lower.includes('describe this image') || lower.includes('go to vision')) {
      const msg = 'Opening AI Image Assistant so you can upload or capture an image.';
      setMessages((m) => [...m, { role: 'user', content: transcript }, { role: 'assistant', content: msg }]);
      speech.speak(msg, preferences.preferred_language);
      setTimeout(() => navigate('/vision'), 1000);
      return true;
    }

    if (lower.includes('read this document') || lower.includes('open document') || lower.includes('open reader')) {
      const msg = 'Opening Smart Document Reader.';
      setMessages((m) => [...m, { role: 'user', content: transcript }, { role: 'assistant', content: msg }]);
      speech.speak(msg, preferences.preferred_language);
      setTimeout(() => navigate('/reader'), 1000);
      return true;
    }

    if (lower.includes('open settings') || lower.includes('accessibility settings')) {
      const msg = 'Opening Accessibility Settings.';
      setMessages((m) => [...m, { role: 'user', content: transcript }, { role: 'assistant', content: msg }]);
      speech.speak(msg, preferences.preferred_language);
      setTimeout(() => navigate('/settings'), 1000);
      return true;
    }

    if (lower.includes('emergency') || lower.includes('sos')) {
      const msg = 'Opening Emergency SOS Assistance.';
      setMessages((m) => [...m, { role: 'user', content: transcript }, { role: 'assistant', content: msg }]);
      speech.speak(msg, preferences.preferred_language);
      setTimeout(() => navigate('/tools'), 1000);
      return true;
    }

    return false;
  };

  const sendMessage = async (text) => {
    const clean = text.trim();
    if (!clean) return;
    setError('');

    const handledAsCommand = await handleVoiceCommand(clean);
    if (handledAsCommand) return;

    setProcessing(true);
    setStatusText('Thinking...');
    setMessages((prev) => [...prev, { role: 'user', content: clean }]);

    try {
      const res = await api.chat({
        message: clean,
        conversationId,
        imageId: activeMedia?.imageId || null,
        documentId: activeMedia?.documentId || null,
        language: preferences.preferred_language,
        simpleMode: preferences.simplified_reading_mode,
      });
      setConversationId(res.conversation_id);
      setMessages((prev) => [...prev, { role: 'assistant', content: res.reply }]);
      setStatusText('Response ready.');
      speech.speak(res.reply, preferences.preferred_language);
    } catch (err) {
      setError(err.message);
      setStatusText('Could not reach AI assistant.');
    } finally {
      setProcessing(false);
    }
  };

  const startRecording = async () => {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Microphone recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        setProcessing(true);
        setStatusText('Transcribing speech...');
        try {
          const stt = await api.speechToText(blob, preferences.preferred_language);
          if (stt.text) {
            await sendMessage(stt.text);
          } else {
            setStatusText('No speech detected. Please try again.');
            setProcessing(false);
          }
        } catch (err) {
          setError(err.message);
          setStatusText('Speech transcription failed.');
          setProcessing(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setStatusText('Listening... Tap Stop when finished.');
    } catch (err) {
      setError(`Microphone permission denied or unavailable: ${err.message}`);
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  };

  const lastAssistantMsg = [...messages].reverse().find((m) => m.role === 'assistant')?.content || '';

  useEffect(() => {
    return registerPageMetadata('/voice', {
      pageName: 'Voice Assistant',
      purpose: 'Speak or type questions, request translations, and hold contextual conversations.',
      stateSummary: processing
        ? 'Processing your question.'
        : messages.length > 0
        ? `Conversation has ${messages.length} messages.`
        : 'Ready for your question.',
      resultsText: lastAssistantMsg,
      errorText: error,
      availableActions: ['Start voice recording', 'Replay Last Reply', 'New Conversation'],
      suggestedCommand: 'Tap the microphone or press Alt plus M to speak.',
    });
  }, [registerPageMetadata, processing, messages.length, lastAssistantMsg, error]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#0F2347]">Voice Assistant</h1>
        <p className="vm-muted text-slate-600 mt-1">
          Speak naturally to ask questions, request translations, or navigate hands-free.
        </p>
      </div>

      {/* Microphone Control Card */}
      <section className="vm-card bg-white rounded-2xl p-6 sm:p-8 shadow-sm border border-slate-200 flex flex-col items-center text-center gap-5">
        <button
          type="button"
          onClick={recording ? stopRecording : startRecording}
          disabled={processing}
          aria-label={recording ? 'Stop voice recording' : 'Start voice recording'}
          className={`w-24 h-24 sm:w-28 sm:h-28 rounded-full flex items-center justify-center text-white shadow-lg transition-transform active:scale-95 ${
            recording
              ? 'bg-rose-600 hover:bg-rose-700 animate-pulse'
              : 'bg-teal-600 hover:bg-teal-700'
          } disabled:opacity-50`}
        >
          {processing ? (
            <Loader2 className="w-10 h-10 animate-spin" aria-hidden="true" />
          ) : recording ? (
            <MicOff className="w-10 h-10" aria-hidden="true" />
          ) : (
            <Mic className="w-10 h-10" aria-hidden="true" />
          )}
        </button>

        <p role="status" aria-live="polite" className="font-semibold text-base">
          {statusText}
        </p>

        <SpeechControls
          text={lastAssistantMsg}
          speech={speech}
          language={preferences.preferred_language}
          label="Replay Last Reply"
        />

        <div className="flex flex-wrap justify-center gap-2 text-xs text-slate-600 pt-2">
          <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-slate-100">
            <Sparkles className="w-3.5 h-3.5 text-teal-600" aria-hidden="true" />
            Try: &ldquo;Describe this image&rdquo;
          </span>
          <span className="px-3 py-1 rounded-full bg-slate-100">
            &ldquo;Read this document&rdquo;
          </span>
          <span className="px-3 py-1 rounded-full bg-slate-100">
            &ldquo;Translate Hello into Telugu&rdquo;
          </span>
        </div>
      </section>

      {error && <AlertBanner type="error" message={error} />}

      {/* Conversation Thread */}
      <section className="vm-card bg-white rounded-2xl p-6 shadow-sm border border-slate-200 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-bold text-lg">Conversation</h2>
            {activeMedia && (
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-teal-50 border border-teal-200 text-teal-900 text-xs font-medium">
                <span>
                  Remembering {activeMedia.type}: {activeMedia.filename}
                </span>
                <button
                  type="button"
                  onClick={() => setActiveMedia(null)}
                  className="underline hover:text-rose-700"
                  aria-label="Clear remembered upload"
                >
                  Clear
                </button>
              </span>
            )}
          </div>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                speech.stop();
                setConversationId(null);
                setMessages([]);
                setStatusText('Started a new conversation.');
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 text-xs font-semibold min-h-[36px]"
            >
              New Conversation
            </button>
          )}
        </div>

        {messages.length === 0 ? (
          <p className="vm-muted text-slate-500 text-sm">
            No messages yet. Tap the microphone above or type your question below.
          </p>
        ) : (
          <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`p-4 rounded-2xl text-sm max-w-[88%] ${
                  m.role === 'user'
                    ? 'bg-[#0F2347] text-white ml-auto'
                    : 'bg-slate-100 text-slate-900 mr-auto space-y-2'
                }`}
              >
                <p className="whitespace-pre-wrap">{m.content}</p>
                {m.role === 'assistant' && (
                  <SpeechControls
                    text={m.content}
                    speech={speech}
                    language={preferences.preferred_language}
                    label="Read Aloud"
                  />
                )}
              </div>
            ))}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const txt = inputText;
            setInputText('');
            sendMessage(txt);
          }}
          className="flex flex-col sm:flex-row gap-3 pt-2"
        >
          <label htmlFor="voice-text-input" className="sr-only">
            Type a message to the voice assistant
          </label>
          <input
            id="voice-text-input"
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Or type your question here..."
            className="vm-input flex-1 rounded-xl border border-slate-300 px-4 py-3 text-sm min-h-[44px]"
          />
          <button
            type="submit"
            disabled={processing || !inputText.trim()}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#0F2347] hover:bg-[#1a3668] disabled:opacity-50 text-white font-semibold min-h-[44px]"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            <span>Send</span>
          </button>
        </form>
      </section>
    </div>
  );
}
