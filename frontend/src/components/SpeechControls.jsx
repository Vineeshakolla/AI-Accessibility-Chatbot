import React from 'react';
import { Volume2, Pause, Play, Square, Loader2, Gauge } from 'lucide-react';

const SPEED_OPTIONS = [0.75, 1.0, 1.25, 1.5];

export function SpeechControls({ text, speech, language, label = 'Read Aloud' }) {
  const { status, activeText, speed = 1.0, setSpeed, speak, pause, resume, stop } = speech;
  const disabled = !text || !text.trim();
  const isCurrent = activeText === text;
  const isLoading = isCurrent && status === 'loading';
  const isPlaying = isCurrent && status === 'playing';
  const isPaused = isCurrent && status === 'paused';

  const speedChoices = SPEED_OPTIONS.includes(Number(speed))
    ? SPEED_OPTIONS
    : [...SPEED_OPTIONS, Number(speed)].sort((a, b) => a - b);

  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Speech playback controls">
      <button
        type="button"
        disabled={disabled || isLoading}
        onClick={() => speak(text, language)}
        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-semibold min-h-[44px] transition-colors"
      >
        {isLoading ? (
          <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
        ) : (
          <Volume2 className="w-5 h-5" aria-hidden="true" />
        )}
        <span>{isLoading ? 'Generating Audio...' : label}</span>
      </button>

      {isPlaying && (
        <button
          type="button"
          onClick={pause}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F2347] hover:bg-[#1a3668] text-white font-medium min-h-[44px]"
          aria-label="Pause speech"
        >
          <Pause className="w-5 h-5" aria-hidden="true" />
          <span>Pause</span>
        </button>
      )}

      {isPaused && (
        <button
          type="button"
          onClick={resume}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F2347] hover:bg-[#1a3668] text-white font-medium min-h-[44px]"
          aria-label="Resume speech"
        >
          <Play className="w-5 h-5" aria-hidden="true" />
          <span>Resume</span>
        </button>
      )}

      {(isPlaying || isPaused) && (
        <button
          type="button"
          onClick={stop}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-medium min-h-[44px]"
          aria-label="Stop speech"
        >
          <Square className="w-4 h-4" aria-hidden="true" />
          <span>Stop</span>
        </button>
      )}

      {setSpeed && (
        <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-medium min-h-[44px]">
          <Gauge className="w-4 h-4 text-teal-600" aria-hidden="true" />
          <span className="sr-only">Speech speed</span>
          <select
            aria-label="Speech speed"
            value={speed}
            onChange={(e) => setSpeed(parseFloat(e.target.value))}
            className="bg-transparent focus:outline-none cursor-pointer"
          >
            {speedChoices.map((opt) => (
              <option key={opt} value={opt}>
                {opt}x
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
