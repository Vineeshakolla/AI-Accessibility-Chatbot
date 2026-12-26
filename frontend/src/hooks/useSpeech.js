import { useCallback, useEffect, useRef, useState } from 'react';
import { useAccessibility } from '../context/AccessibilityContext';
import { api } from '../services/api';

function cleanTextForSpeech(text) {
  if (!text) return '';
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/[*_~]+/g, '')
    .replace(/\|/g, ', ')
    .replace(/\n{2,}/g, '. ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function useSpeech() {
  const { preferences, updatePreferences } = useAccessibility();
  const [status, setStatus] = useState('idle'); // idle | loading | playing | paused
  const [activeText, setActiveText] = useState('');
  const [voices, setVoices] = useState([]);
  const audioRef = useRef(null);
  const objectUrlRef = useRef(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const loadVoices = () => {
      setVoices(window.speechSynthesis.getVoices() || []);
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, []);

  const stop = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setActiveText('');
    setStatus('idle');
  }, []);

  const speakWithBrowserFallback = useCallback(
    (rawText, spokenText, language) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setActiveText('');
        setStatus('idle');
        return;
      }
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(spokenText);
      utterance.rate = preferences.speech_speed || 1.0;
      utterance.volume = preferences.speech_volume ?? 1.0;
      utterance.lang = language || preferences.preferred_language || 'en';
      if (preferences.preferred_voice) {
        const matched = voices.find((v) => v.name === preferences.preferred_voice);
        if (matched) utterance.voice = matched;
      }
      utterance.onstart = () => {
        setActiveText(rawText);
        setStatus('playing');
      };
      utterance.onpause = () => setStatus('paused');
      utterance.onresume = () => setStatus('playing');
      utterance.onend = () => {
        setActiveText('');
        setStatus('idle');
      };
      utterance.onerror = () => {
        setActiveText('');
        setStatus('idle');
      };
      window.speechSynthesis.speak(utterance);
    },
    [preferences, voices]
  );

  const speak = useCallback(
    async (text, langOverride) => {
      if (!text || !text.trim()) return;
      stop();
      const spokenText = cleanTextForSpeech(text) || text;
      const lang = langOverride || preferences.preferred_language || 'en';
      setActiveText(text);
      setStatus('loading');

      try {
        const blob = await api.textToSpeech(
          spokenText,
          lang,
          (preferences.speech_speed || 1.0) < 0.85
        );
        const url = URL.createObjectURL(blob);
        objectUrlRef.current = url;
        const audio = new Audio(url);
        audio.playbackRate = preferences.speech_speed || 1.0;
        audio.volume = preferences.speech_volume ?? 1.0;
        audio.onplay = () => setStatus('playing');
        audio.onpause = () => {
          if (!audio.ended) setStatus('paused');
        };
        audio.onended = () => {
          setActiveText('');
          setStatus('idle');
          if (objectUrlRef.current) {
            URL.revokeObjectURL(objectUrlRef.current);
            objectUrlRef.current = null;
          }
        };
        audio.onerror = () => {
          speakWithBrowserFallback(text, spokenText, lang);
        };
        audioRef.current = audio;
        await audio.play();
      } catch {
        speakWithBrowserFallback(text, spokenText, lang);
      }
    },
    [preferences, speakWithBrowserFallback, stop]
  );

  const pause = useCallback(() => {
    if (audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
      setStatus('paused');
    } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.pause();
      setStatus('paused');
    }
  }, []);

  const resume = useCallback(() => {
    if (audioRef.current && audioRef.current.paused) {
      audioRef.current.play();
      setStatus('playing');
    } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.resume();
      setStatus('playing');
    }
  }, []);

  const setSpeed = useCallback(
    (newSpeed) => {
      const rate = Number(newSpeed) || 1.0;
      if (audioRef.current) {
        audioRef.current.playbackRate = rate;
      }
      updatePreferences({ speech_speed: rate });
    },
    [updatePreferences]
  );

  useEffect(() => () => stop(), [stop]);

  return {
    status,
    activeText,
    speed: preferences.speech_speed || 1.0,
    setSpeed,
    voices,
    speak,
    pause,
    resume,
    stop,
  };
}
