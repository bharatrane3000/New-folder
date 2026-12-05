import { useEffect, useState } from 'react';
import { Pause, Play, RotateCcw, Timer } from 'lucide-react';

const PRESET_MINUTES = [15, 25, 45];

export default function PomodoroTimer() {
  const [presetIdx, setPresetIdx] = useState(1); // 25 min default
  const [secondsLeft, setSecondsLeft] = useState(PRESET_MINUTES[1] * 60);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running]);

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  const cyclePreset = () => {
    const nextIdx = (presetIdx + 1) % PRESET_MINUTES.length;
    setPresetIdx(nextIdx);
    setRunning(false);
    setSecondsLeft(PRESET_MINUTES[nextIdx] * 60);
  };

  return (
    <div
      className="hidden md:inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs"
      style={{
        borderColor: running ? 'var(--accent)' : 'var(--border-color)',
        backgroundColor: running ? 'var(--bg-accent-soft)' : 'var(--bg-elevated)',
        color: 'var(--text-primary)',
      }}
      title="Study Focus Pomodoro Timer"
    >
      <button
        type="button"
        onClick={cyclePreset}
        className="inline-flex items-center gap-1 font-mono font-semibold cursor-pointer hover:opacity-80"
        title="Click to switch sprint length (15m / 25m / 45m)"
      >
        <Timer className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
        <span>
          {mins}:{secs}
        </span>
      </button>

      <button
        type="button"
        onClick={() => setRunning((r) => !r)}
        className="rounded-md p-1 hover:opacity-80 cursor-pointer"
        style={{ color: 'var(--accent)' }}
        aria-label={running ? 'Pause focus timer' : 'Start focus timer'}
      >
        {running ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
      </button>

      <button
        type="button"
        onClick={() => {
          setRunning(false);
          setSecondsLeft(PRESET_MINUTES[presetIdx] * 60);
        }}
        className="rounded-md p-1 hover:opacity-80 cursor-pointer"
        style={{ color: 'var(--text-muted)' }}
        aria-label="Reset focus timer"
      >
        <RotateCcw className="h-3 w-3" />
      </button>
    </div>
  );
}
