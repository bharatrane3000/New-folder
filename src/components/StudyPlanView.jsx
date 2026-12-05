import { useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Circle,
  Compass,
  Flame,
  FunctionSquare,
  Gauge,
} from 'lucide-react';

export default function StudyPlanView({ analytics, onCiteSource }) {
  const [completedTasks, setCompletedTasks] = useState({});

  if (!analytics) {
    return (
      <div
        className="rounded-2xl border p-8 text-center text-sm"
        style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}
      >
        Load or generate a study pack to unlock Cognitive Analytics &amp; Exam Roadmap.
      </div>
    );
  }

  const toggleTask = (key) => {
    setCompletedTasks((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const formulas = analytics.formulas || [];
  const examTraps = analytics.examTraps || [];
  const studyPlan = analytics.studyPlan || [];

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Cognitive Analytics Bento Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div
          className="rounded-2xl border p-4"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)', boxShadow: 'var(--shadow-sm)' }}
        >
          <div className="flex items-center gap-2 text-xs font-semibold mb-1.5" style={{ color: 'var(--text-muted)' }}>
            <Gauge className="h-4 w-4" style={{ color: 'var(--accent)' }} />
            Complexity Index
          </div>
          <div className="text-2xl font-bold font-display" style={{ color: 'var(--text-primary)' }}>
            {analytics.complexityScore}/100
          </div>
          <div className="text-[11px] mt-0.5 font-medium" style={{ color: 'var(--accent)' }}>
            {analytics.readabilityLabel}
          </div>
        </div>

        <div
          className="rounded-2xl border p-4"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)', boxShadow: 'var(--shadow-sm)' }}
        >
          <div className="flex items-center gap-2 text-xs font-semibold mb-1.5" style={{ color: 'var(--text-muted)' }}>
            <Flame className="h-4 w-4" style={{ color: 'var(--secondary)' }} />
            Focus Budget
          </div>
          <div className="text-2xl font-bold font-display" style={{ color: 'var(--text-primary)' }}>
            {analytics.focusMinutes} min
          </div>
          <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {analytics.pomodoroBlocks} Pomodoro sprint{analytics.pomodoroBlocks > 1 ? 's' : ''}
          </div>
        </div>

        <div
          className="rounded-2xl border p-4"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)', boxShadow: 'var(--shadow-sm)' }}
        >
          <div className="flex items-center gap-2 text-xs font-semibold mb-1.5" style={{ color: 'var(--text-muted)' }}>
            <FunctionSquare className="h-4 w-4" style={{ color: 'var(--accent)' }} />
            Equations &amp; Metrics
          </div>
          <div className="text-2xl font-bold font-display" style={{ color: 'var(--text-primary)' }}>
            {formulas.length}
          </div>
          <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
            Extracted expressions
          </div>
        </div>

        <div
          className="rounded-2xl border p-4"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)', boxShadow: 'var(--shadow-sm)' }}
        >
          <div className="flex items-center gap-2 text-xs font-semibold mb-1.5" style={{ color: 'var(--text-muted)' }}>
            <Compass className="h-4 w-4" style={{ color: 'var(--secondary)' }} />
            Avg Sentence Length
          </div>
          <div className="text-2xl font-bold font-display" style={{ color: 'var(--text-primary)' }}>
            {analytics.avgWordsPerSentence}w
          </div>
          <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {analytics.uniqueConceptCount} core concepts
          </div>
        </div>
      </div>

      {/* Key Formulas & Quantitative Facts */}
      {formulas.length > 0 && (
        <section
          className="rounded-2xl border p-4 sm:p-5 space-y-3"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)', boxShadow: 'var(--shadow-sm)' }}
        >
          <div className="flex items-center gap-2">
            <FunctionSquare className="h-4 w-4" style={{ color: 'var(--accent)' }} />
            <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              Key Formulas, Equations &amp; Quantitative Rules
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {formulas.map((f, idx) => (
              <div
                key={idx}
                className="rounded-xl border p-3.5 space-y-1.5"
                style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-elevated)' }}
              >
                <div className="flex items-center justify-between gap-2">
                  <code
                    className="rounded-md px-2 py-1 text-xs font-mono font-bold"
                    style={{ backgroundColor: 'var(--bg-accent-soft)', color: 'var(--accent)' }}
                  >
                    {f.expression}
                  </code>
                  {f.sourceLabel && (
                    <button
                      type="button"
                      onClick={() => onCiteSource?.(f.sourceLabel)}
                      className="rounded-md px-2 py-0.5 text-[10px] font-mono font-semibold cursor-pointer"
                      style={{ backgroundColor: 'var(--secondary-soft)', color: 'var(--secondary)' }}
                    >
                      {f.sourceLabel}
                    </button>
                  )}
                </div>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {f.context}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* High-Yield Exam Pitfalls & Traps */}
      {examTraps.length > 0 && (
        <section
          className="rounded-2xl border p-4 sm:p-5 space-y-3"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)', boxShadow: 'var(--shadow-sm)' }}
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" style={{ color: 'var(--warning)' }} />
            <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              High-Yield Exam Pitfalls &amp; Subtle Contrasts
            </h2>
          </div>

          <div className="space-y-2.5">
            {examTraps.map((trap, idx) => (
              <div
                key={idx}
                className="rounded-xl border-l-4 p-3.5 space-y-1"
                style={{
                  borderColor: 'var(--warning)',
                  backgroundColor: 'var(--warning-soft)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                    {trap.title}
                  </span>
                  {trap.sourceLabel && (
                    <button
                      type="button"
                      onClick={() => onCiteSource?.(trap.sourceLabel)}
                      className="rounded-md px-2 py-0.5 text-[10px] font-mono font-semibold cursor-pointer"
                      style={{ backgroundColor: 'var(--bg-card)', color: 'var(--secondary)' }}
                    >
                      {trap.sourceLabel}
                    </button>
                  )}
                </div>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {trap.detail}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Spaced-Repetition Roadmap */}
      <section
        className="rounded-2xl border p-4 sm:p-5 space-y-3"
        style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)', boxShadow: 'var(--shadow-sm)' }}
      >
        <div className="flex items-center gap-2">
          <CalendarClock className="h-4 w-4" style={{ color: 'var(--secondary)' }} />
          <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
            3-Stage Spaced-Repetition Study Roadmap
          </h2>
        </div>

        <div className="space-y-3">
          {studyPlan.map((stage, sIdx) => (
            <div
              key={sIdx}
              className="rounded-xl border p-4 space-y-2.5"
              style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-elevated)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                  {stage.phase}
                </h3>
                <span
                  className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                  style={{ backgroundColor: 'var(--secondary-soft)', color: 'var(--secondary)' }}
                >
                  {stage.duration}
                </span>
              </div>

              <div className="space-y-1.5">
                {stage.tasks.map((task, tIdx) => {
                  const key = `${sIdx}-${tIdx}`;
                  const done = Boolean(completedTasks[key]);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => toggleTask(key)}
                      className="w-full flex items-start gap-2 rounded-lg p-2 text-left text-xs transition-colors cursor-pointer"
                      style={{
                        backgroundColor: done ? 'var(--success-soft)' : 'var(--bg-card)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {done ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" style={{ color: 'var(--success)' }} />
                      ) : (
                        <Circle className="h-4 w-4 shrink-0 mt-0.5" style={{ color: 'var(--text-muted)' }} />
                      )}
                      <span className={done ? 'line-through opacity-75' : ''}>{task}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
