import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAccessibility } from './AccessibilityContext';
import { useSpeech } from '../hooks/useSpeech';
import { api, extractErrorMessage } from '../services/api';
import { ACTION_SPEC, HELP_COMMAND_LIST, ROUTE_TITLES } from '../services/actionRegistry';
import { buildPageSnapshot } from '../services/pageAwareness';

const AudioNavigationContext = createContext(null);

export const AUDIO_STATES = {
  IDLE: 'idle',
  LISTENING: 'listening',
  TRANSCRIBING: 'transcribing',
  UNDERSTANDING: 'understanding',
  AWAITING_CONFIRMATION: 'awaiting_confirmation',
  EXECUTING: 'executing',
  SPEAKING: 'speaking',
  ERROR_RECOVERY: 'error_recovery',
};

export function AudioNavigationProvider({ children }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { preferences, updatePreferences, activeMedia } = useAccessibility();
  const speech = useSpeech();

  const [lifecycleState, setLifecycleState] = useState(AUDIO_STATES.IDLE);
  const [lastAnnouncement, setLastAnnouncement] = useState('');
  const [liveRegionText, setLiveRegionText] = useState('');
  const [lastTranscript, setLastTranscript] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [pendingConfirmation, setPendingConfirmation] = useState(null); // { intent, prompt }
  const [bktProfile, setBktProfile] = useState(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [readingCursor, setReadingCursor] = useState({
    route: '/',
    sectionIndex: 0,
    totalSections: 0,
    currentHeading: '',
    active: false,
  });

  const pageHandlersRef = useRef({});
  const pageMetadataRef = useRef({});
  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const isSpeakingRef = useRef(false);
  const continuousTimerRef = useRef(null);

  useEffect(() => {
    isSpeakingRef.current = speech.status === 'playing' || speech.status === 'loading';
    if (speech.status === 'playing') {
      setLifecycleState((prev) =>
        prev === AUDIO_STATES.AWAITING_CONFIRMATION ? prev : AUDIO_STATES.SPEAKING
      );
    } else if (speech.status === 'idle') {
      setLifecycleState((prev) =>
        prev === AUDIO_STATES.SPEAKING ? AUDIO_STATES.IDLE : prev
      );
    }
  }, [speech.status]);

  // Load BKT profile on mount
  const refreshBktProfile = useCallback(async () => {
    try {
      const profile = await api.getBktProfile();
      setBktProfile(profile);
      return profile;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    refreshBktProfile();
  }, [refreshBktProfile]);

  const recordObservation = useCallback(
    async (skillId, correct, eventType = 'task_execution') => {
      if (!preferences.adaptive_bkt_enabled || !skillId) return;
      try {
        const updated = await api.observeBktSkill({ skillId, correct, eventType });
        setBktProfile(updated);
      } catch {
        // Never block UX if BKT logging fails
      }
    },
    [preferences.adaptive_bkt_enabled]
  );

  const resetLearningProfile = useCallback(async () => {
    try {
      const fresh = await api.resetBktProfile();
      setBktProfile(fresh);
      return fresh;
    } catch {
      return null;
    }
  }, []);

  const getGuidanceLevel = useCallback(
    (skillId) => {
      if (preferences.guidance_mode === 'detailed') return 'beginner';
      if (preferences.guidance_mode === 'concise') return 'advanced';
      if (!preferences.adaptive_bkt_enabled) return 'intermediate';
      const skill = bktProfile?.skills?.[skillId];
      return skill?.assistance_level || 'beginner';
    },
    [bktProfile, preferences.adaptive_bkt_enabled, preferences.guidance_mode]
  );

  const announce = useCallback(
    async (text, { forceSpeak = false, langOverride } = {}) => {
      if (!text || !text.trim()) return;
      setLastAnnouncement(text);
      const shouldSpeak =
        forceSpeak || (preferences.audio_navigation_enabled && preferences.auto_announcements);
      if (shouldSpeak) {
        // Avoid duplicate screen-reader + TTS chatter when TTS speaks
        setLiveRegionText('');
        await speech.speak(text, langOverride || preferences.preferred_language);
      } else {
        setLiveRegionText(text);
      }
    },
    [preferences.audio_navigation_enabled, preferences.auto_announcements, preferences.preferred_language, speech]
  );

  // Announce page changes
  useEffect(() => {
    const title = ROUTE_TITLES[location.pathname] || 'VisionMate';
    if (!preferences.audio_navigation_enabled || !preferences.auto_announcements) {
      setLiveRegionText(`Navigated to ${title}`);
      return;
    }
    const level = getGuidanceLevel('basic_navigation');
    let msg = `${title}.`;
    if (level === 'beginner') {
      msg = `Opened ${title}. Press Alt plus M to speak a command, or say Help to hear available actions.`;
    } else if (level === 'intermediate') {
      msg = `Opened ${title}.`;
    }
    setLastAnnouncement(msg);
    setLiveRegionText(msg);
  }, [location.pathname, preferences.audio_navigation_enabled, preferences.auto_announcements, getGuidanceLevel]);

  const registerPageHandlers = useCallback((route, handlers) => {
    pageHandlersRef.current[route] = handlers;
    return () => {
      delete pageHandlersRef.current[route];
    };
  }, []);

  const registerPageMetadata = useCallback((route, metadata) => {
    pageMetadataRef.current[route] = metadata;
    return () => {
      delete pageMetadataRef.current[route];
    };
  }, []);

  const getCurrentSnapshot = useCallback(() => {
    return buildPageSnapshot(location.pathname, pageMetadataRef.current[location.pathname] || {});
  }, [location.pathname]);

  const readSectionAt = useCallback(
    async (index) => {
      const snapshot = getCurrentSnapshot();
      const total = snapshot.sections.length;
      if (total === 0) {
        await announce(`You are on ${snapshot.pageName}. No readable sections found.`, { forceSpeak: true });
        return;
      }
      const clamped = Math.max(0, Math.min(index, total - 1));
      const sec = snapshot.sections[clamped];
      if (sec.element && typeof sec.element.scrollIntoView === 'function') {
        sec.element.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
      setReadingCursor({
        route: location.pathname,
        sectionIndex: clamped,
        totalSections: total,
        currentHeading: sec.heading,
        active: true,
      });
      await announce(`Section ${clamped + 1} of ${total}: ${sec.heading}. ${sec.text}`, {
        forceSpeak: true,
      });
    },
    [announce, getCurrentSnapshot, location.pathname]
  );

  const readPage = useCallback(async () => {
    const snapshot = getCurrentSnapshot();
    const parts = [snapshot.pageName];
    if (snapshot.stateSummary) parts.push(snapshot.stateSummary);
    snapshot.sections.forEach((sec, idx) => {
      parts.push(`Section ${idx + 1}: ${sec.heading}. ${sec.text}`);
    });
    if (snapshot.resultsText) {
      parts.push(`Current results: ${snapshot.resultsText}`);
    }
    if (snapshot.errorText) {
      parts.push(`Error notice: ${snapshot.errorText}`);
    }
    setReadingCursor({
      route: location.pathname,
      sectionIndex: 0,
      totalSections: snapshot.sections.length,
      currentHeading: snapshot.sections[0]?.heading || snapshot.pageName,
      active: snapshot.sections.length > 0,
    });
    await announce(parts.join('. '), { forceSpeak: true });
    await recordObservation('page_content_reading', true);
  }, [announce, getCurrentSnapshot, location.pathname, recordObservation]);

  const readPageOverview = useCallback(async () => {
    const snapshot = getCurrentSnapshot();
    const level = getGuidanceLevel('page_overview_requests');
    try {
      const res = await api.getPageOverview({
        page_name: snapshot.pageName,
        route: snapshot.route,
        purpose: snapshot.purpose,
        state_summary: snapshot.stateSummary,
        sections: snapshot.sections.map((s) => s.heading),
        available_actions: snapshot.availableActions,
        suggested_command: snapshot.suggestedCommand,
        language: preferences.preferred_language,
        guidance_level: level,
      });
      await announce(res.overview_text, { forceSpeak: true });
    } catch {
      const fallback = `${snapshot.pageName}. ${snapshot.purpose} ${snapshot.stateSummary} ${snapshot.suggestedCommand}`.trim();
      await announce(fallback, { forceSpeak: true });
    }
    await recordObservation('page_overview_requests', true);
  }, [announce, getCurrentSnapshot, getGuidanceLevel, preferences.preferred_language, recordObservation]);

  // Reset reading cursor and optionally announce overview on route change
  useEffect(() => {
    speech.stop();
    setReadingCursor({
      route: location.pathname,
      sectionIndex: 0,
      totalSections: 0,
      currentHeading: '',
      active: false,
    });
    if (preferences.audio_navigation_enabled && preferences.auto_page_overview) {
      const timer = setTimeout(() => {
        readPageOverview();
      }, 250);
      return () => clearTimeout(timer);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  const stopSpeaking = useCallback(() => {
    speech.stop();
    setLifecycleState(AUDIO_STATES.IDLE);
  }, [speech]);

  const cancelListeningOrConfirmation = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setPendingConfirmation(null);
    stopSpeaking();
    setErrorMessage('');
    setLifecycleState(AUDIO_STATES.IDLE);
  }, [stopSpeaking]);

  const executeValidatedIntent = useCallback(
    async (intent) => {
      const action = intent?.action;
      const spec = ACTION_SPEC[action];
      if (!spec) {
        await announce('That command is not supported. Say Help to hear available commands.', {
          forceSpeak: true,
        });
        setLifecycleState(AUDIO_STATES.IDLE);
        return;
      }

      const params = intent.parameters || {};
      const handlers = pageHandlersRef.current[location.pathname] || {};
      const level = getGuidanceLevel(spec.skillId);

      // Sensitive actions always require explicit confirmation regardless of BKT score
      if (spec.requiresConfirmation && !intent._confirmed) {
        const promptText =
          action === 'trigger_sos'
            ? 'Are you sure you want to prepare an Emergency SOS alert? Say Yes to confirm or No to cancel.'
            : 'Are you sure you want to delete this history item? Say Yes to confirm or No to cancel.';
        setPendingConfirmation({ intent, prompt: promptText });
        setLifecycleState(AUDIO_STATES.AWAITING_CONFIRMATION);
        await announce(promptText, { forceSpeak: true });
        return;
      }

      setLifecycleState(AUDIO_STATES.EXECUTING);
      try {
        switch (action) {
          case 'navigate': {
            const targetRoute = params.route || '/dashboard';
            const label = params.label || ROUTE_TITLES[targetRoute] || 'page';
            navigate(targetRoute);
            await recordObservation('basic_navigation', true);
            const msg =
              level === 'beginner'
                ? `Opening ${label}. You can ask questions or say Help anytime.`
                : `Opened ${label}.`;
            await announce(msg, { forceSpeak: true });
            break;
          }
          case 'scroll': {
            const dir = params.direction || 'down';
            const mainEl = document.getElementById('main-content');
            const target = mainEl && mainEl.scrollHeight > mainEl.clientHeight ? mainEl : window;
            if (dir === 'top') {
              target.scrollTo({ top: 0, behavior: 'smooth' });
            } else if (dir === 'bottom') {
              const maxH = mainEl ? mainEl.scrollHeight : document.body.scrollHeight;
              target.scrollTo({ top: maxH, behavior: 'smooth' });
            } else {
              const delta = dir === 'up' ? -420 : 420;
              target.scrollBy({ top: delta, behavior: 'smooth' });
            }
            await recordObservation('basic_navigation', true);
            await announce(`Scrolled ${dir}.`, { forceSpeak: level !== 'advanced' });
            break;
          }
          case 'open_camera':
          case 'capture_photo':
          case 'close_camera':
          case 'analyze_image':
          case 'switch_view':
          case 'copy_text':
          case 'summarize_document':
          case 'translate_text':
          case 'trigger_sos':
          case 'delete_history': {
            if (handlers[action]) {
              const resultText = await handlers[action](params);
              await recordObservation(spec.skillId, true);
              if (resultText) {
                await announce(resultText, { forceSpeak: true });
              }
            } else if (spec.route && location.pathname !== spec.route) {
              const routeName = ROUTE_TITLES[spec.route] || spec.route;
              navigate(spec.route);
              await announce(
                `Opening ${routeName}. Please repeat that command once the page is ready.`,
                { forceSpeak: true }
              );
            } else {
              await announce('That action is not available on this page right now.', {
                forceSpeak: true,
              });
            }
            break;
          }
          case 'read_aloud': {
            if (handlers.read_aloud) {
              await handlers.read_aloud(params);
            } else if (lastAnnouncement) {
              await announce(lastAnnouncement, { forceSpeak: true });
            } else {
              await announce('Nothing to read aloud on this page yet.', { forceSpeak: true });
            }
            await recordObservation('speech_controls', true);
            break;
          }
          case 'pause_speech':
            speech.pause();
            await recordObservation('speech_controls', true);
            break;
          case 'resume_speech':
            speech.resume();
            await recordObservation('speech_controls', true);
            break;
          case 'stop_speech':
            stopSpeaking();
            await recordObservation('speech_controls', true);
            break;
          case 'set_speech_speed': {
            const nextSpeed = Math.min(1.6, Math.max(0.6, Number(preferences.speech_speed || 1.0) + Number(params.delta || 0)));
            await updatePreferences({ speech_speed: Number(nextSpeed.toFixed(1)) });
            await recordObservation('speech_controls', true);
            await announce(`Speech speed set to ${nextSpeed.toFixed(1)}x.`, { forceSpeak: true });
            break;
          }
          case 'update_accessibility': {
            if (params.setting === 'high_contrast') {
              const nextVal = !preferences.high_contrast;
              await updatePreferences({ high_contrast: nextVal });
              await recordObservation('accessibility_settings', true);
              await announce(`High contrast mode ${nextVal ? 'enabled' : 'disabled'}.`, { forceSpeak: true });
            }
            break;
          }
          case 'repeat_announcement':
            if (lastAnnouncement) {
              await announce(lastAnnouncement, { forceSpeak: true });
            } else {
              await announce('There is no previous announcement to repeat.', { forceSpeak: true });
            }
            break;
          case 'help_commands': {
            setHelpOpen(true);
            const summary =
              'Available commands: Open Dashboard, AI Vision, Document Reader, History, or Settings. ' +
              'Scroll down or up. Read aloud, pause, stop speaking. Or ask any question.';
            await announce(summary, { forceSpeak: true });
            break;
          }
          case 'cancel_action':
            cancelListeningOrConfirmation();
            await announce('Cancelled.', { forceSpeak: true });
            break;
          case 'ask_question': {
            const question = params.question || lastTranscript;
            if (!question) break;
            const res = await api.chat({
              message: question,
              imageId: activeMedia?.imageId || null,
              documentId: activeMedia?.documentId || null,
              language: preferences.preferred_language,
              simpleMode: preferences.simplified_reading_mode,
            });
            await recordObservation('voice_questions', true);
            await announce(res.reply, { forceSpeak: true });
            break;
          }
          case 'read_page':
            await readPage();
            break;
          case 'page_overview':
            await readPageOverview();
            break;
          case 'where_am_i': {
            const snap = getCurrentSnapshot();
            await recordObservation('feature_navigation', true);
            await announce(
              `You are on ${snap.pageName}. ${snap.purpose} ${snap.stateSummary}`.trim(),
              { forceSpeak: true }
            );
            break;
          }
          case 'list_actions': {
            const snap = getCurrentSnapshot();
            await recordObservation('action_discovery', true);
            const list = snap.availableActions.length
              ? snap.availableActions.join(', ')
              : 'Read the page, Give me an overview, or Help';
            await announce(`Available actions on ${snap.pageName}: ${list}.`, { forceSpeak: true });
            break;
          }
          case 'list_buttons': {
            const snap = getCurrentSnapshot();
            await recordObservation('action_discovery', true);
            if (!snap.buttons.length) {
              await announce('No action buttons are visible on this page.', { forceSpeak: true });
            } else {
              const desc = snap.buttons
                .map((b) => (b.disabled ? `${b.label} (disabled)` : b.label))
                .join(', ');
              await announce(`Buttons on ${snap.pageName}: ${desc}.`, { forceSpeak: true });
            }
            break;
          }
          case 'read_headings': {
            const snap = getCurrentSnapshot();
            await recordObservation('page_structure_understanding', true);
            const hText = snap.headings.length
              ? snap.headings.join(', ')
              : 'No headings found on this page.';
            await announce(`Headings on ${snap.pageName}: ${hText}.`, { forceSpeak: true });
            break;
          }
          case 'read_results': {
            const snap = getCurrentSnapshot();
            await recordObservation('page_content_reading', true);
            if (snap.resultsText) {
              await announce(snap.resultsText, { forceSpeak: true });
            } else {
              await announce('There are no generated results on this page yet.', { forceSpeak: true });
            }
            break;
          }
          case 'read_error': {
            const snap = getCurrentSnapshot();
            if (snap.errorText) {
              await announce(`Error: ${snap.errorText}`, { forceSpeak: true });
            } else if (errorMessage) {
              await announce(`Error: ${errorMessage}`, { forceSpeak: true });
            } else {
              await announce('There are no error messages on this page.', { forceSpeak: true });
            }
            break;
          }
          case 'next_section':
          case 'skip_section':
            await recordObservation('section_navigation', true);
            await readSectionAt(readingCursor.active ? readingCursor.sectionIndex + 1 : 0);
            break;
          case 'prev_section':
            await recordObservation('section_navigation', true);
            await readSectionAt(Math.max(0, readingCursor.sectionIndex - 1));
            break;
          case 'repeat_section':
            await readSectionAt(readingCursor.sectionIndex);
            break;
          case 'read_from_beginning':
            await recordObservation('section_navigation', true);
            await readSectionAt(0);
            break;
          default:
            break;
        }
      } catch (err) {
        const msg = extractErrorMessage(err, 'Could not complete that action.');
        setErrorMessage(msg);
        setLifecycleState(AUDIO_STATES.ERROR_RECOVERY);
        await announce(msg, { forceSpeak: true });
      } finally {
        setLifecycleState((prev) =>
          prev === AUDIO_STATES.AWAITING_CONFIRMATION || prev === AUDIO_STATES.ERROR_RECOVERY
            ? prev
            : AUDIO_STATES.IDLE
        );
      }
    },
    [
      activeMedia,
      announce,
      cancelListeningOrConfirmation,
      getGuidanceLevel,
      lastAnnouncement,
      lastTranscript,
      location.pathname,
      navigate,
      preferences.high_contrast,
      preferences.preferred_language,
      preferences.simplified_reading_mode,
      preferences.speech_speed,
      recordObservation,
      speech,
      stopSpeaking,
      updatePreferences,
    ]
  );

  const confirmPending = useCallback(async () => {
    if (!pendingConfirmation) return;
    const confirmedIntent = { ...pendingConfirmation.intent, _confirmed: true };
    setPendingConfirmation(null);
    await executeValidatedIntent(confirmedIntent);
  }, [executeValidatedIntent, pendingConfirmation]);

  const cancelPending = useCallback(async () => {
    setPendingConfirmation(null);
    setLifecycleState(AUDIO_STATES.IDLE);
    await announce('Action cancelled.', { forceSpeak: true });
  }, [announce]);

  const processTranscript = useCallback(
    async (transcript) => {
      const clean = (transcript || '').trim();
      if (!clean) {
        setLifecycleState(AUDIO_STATES.IDLE);
        await announce('No speech was detected. Please try again.', { forceSpeak: true });
        return;
      }
      setLastTranscript(clean);
      setLifecycleState(AUDIO_STATES.UNDERSTANDING);

      try {
        const intent = await api.recognizeIntent({
          transcript: clean,
          currentRoute: location.pathname,
          language: preferences.voice_command_language || preferences.preferred_language,
        });

        // Handle confirmation response while awaiting confirmation
        if (pendingConfirmation) {
          if (intent.action === 'confirm_action') {
            await confirmPending();
            return;
          }
          if (intent.action === 'cancel_action') {
            await cancelPending();
            return;
          }
          await announce('Please say Yes to confirm or No to cancel.', { forceSpeak: true });
          return;
        }

        if (intent.ambiguous && intent.clarification_prompt) {
          await announce(intent.clarification_prompt, { forceSpeak: true });
          setLifecycleState(AUDIO_STATES.IDLE);
          return;
        }

        await executeValidatedIntent(intent);
      } catch (err) {
        const msg = extractErrorMessage(err, 'Could not understand that command.');
        setErrorMessage(msg);
        setLifecycleState(AUDIO_STATES.ERROR_RECOVERY);
        await announce(msg, { forceSpeak: true });
      }
    },
    [
      announce,
      cancelPending,
      confirmPending,
      executeValidatedIntent,
      location.pathname,
      pendingConfirmation,
      preferences.preferred_language,
      preferences.voice_command_language,
    ]
  );

  const stopListening = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  }, []);

  const startListening = useCallback(async () => {
    if (!preferences.audio_navigation_enabled) return;
    // Prevent microphone from hearing application's own TTS output
    if (isSpeakingRef.current) {
      speech.stop();
    }
    setErrorMessage('');

    if (!navigator.mediaDevices?.getUserMedia) {
      const msg = 'Microphone recording is not supported in this browser.';
      setErrorMessage(msg);
      setLifecycleState(AUDIO_STATES.ERROR_RECOVERY);
      await announce(msg, { forceSpeak: true });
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
        setLifecycleState(AUDIO_STATES.TRANSCRIBING);
        try {
          const stt = await api.speechToText(
            blob,
            preferences.voice_command_language || preferences.preferred_language
          );
          await processTranscript(stt.text);
        } catch (err) {
          // Do NOT penalize BKT mastery on microphone/STT/network errors
          const msg = extractErrorMessage(err, 'Voice transcription failed. Please try again.');
          setErrorMessage(msg);
          setLifecycleState(AUDIO_STATES.ERROR_RECOVERY);
          await announce(msg, { forceSpeak: true });
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setLifecycleState(AUDIO_STATES.LISTENING);

      if (preferences.continuous_listening) {
        if (continuousTimerRef.current) clearTimeout(continuousTimerRef.current);
        continuousTimerRef.current = setTimeout(() => {
          if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
            mediaRecorderRef.current.stop();
          }
        }, 6000);
      }
    } catch (err) {
      const msg = `Microphone permission denied or unavailable: ${err.message}`;
      setErrorMessage(msg);
      setLifecycleState(AUDIO_STATES.ERROR_RECOVERY);
      await announce(msg, { forceSpeak: true });
    }
  }, [
    announce,
    preferences.audio_navigation_enabled,
    preferences.continuous_listening,
    preferences.preferred_language,
    preferences.voice_command_language,
    processTranscript,
    speech,
  ]);

  const toggleListening = useCallback(() => {
    if (lifecycleState === AUDIO_STATES.LISTENING) {
      stopListening();
    } else {
      startListening();
    }
  }, [lifecycleState, startListening, stopListening]);

  // Global keyboard shortcuts (Alt+M: Mic, Alt+R: Repeat, Alt+H: Help, Escape: Stop/Cancel)
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.altKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        toggleListening();
      } else if (e.altKey && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        if (lastAnnouncement) announce(lastAnnouncement, { forceSpeak: true });
      } else if (e.altKey && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        setHelpOpen((o) => !o);
      } else if (e.key === 'Escape') {
        cancelListeningOrConfirmation();
        setHelpOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [announce, cancelListeningOrConfirmation, lastAnnouncement, toggleListening]);

  useEffect(() => {
    return () => {
      if (continuousTimerRef.current) clearTimeout(continuousTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  return (
    <AudioNavigationContext.Provider
      value={{
        lifecycleState,
        lastAnnouncement,
        lastTranscript,
        errorMessage,
        pendingConfirmation,
        bktProfile,
        helpOpen,
        setHelpOpen,
        helpCommands: HELP_COMMAND_LIST,
        readingCursor,
        speech,
        announce,
        readPage,
        readPageOverview,
        readSectionAt,
        startListening,
        stopListening,
        toggleListening,
        stopSpeaking,
        confirmPending,
        cancelPending,
        cancelListeningOrConfirmation,
        registerPageHandlers,
        registerPageMetadata,
        recordObservation,
        refreshBktProfile,
        resetLearningProfile,
        getGuidanceLevel,
      }}
    >
      {/* Single ARIA live region for screen readers */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveRegionText}
      </div>
      {children}
    </AudioNavigationContext.Provider>
  );
}

export function useAudioNavigation() {
  const ctx = useContext(AudioNavigationContext);
  if (!ctx) {
    throw new Error('useAudioNavigation must be used inside AudioNavigationProvider');
  }
  return ctx;
}
