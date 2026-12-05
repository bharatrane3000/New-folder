import { useEffect, useState } from 'react';
import { Award, CheckCircle2, Clock, Loader2, RotateCcw, XCircle } from 'lucide-react';

const QUESTION_COUNTS = [4, 6, 8, 10];
const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

export default function QuizView({
  quiz = [],
  quizCount,
  isGenerating,
  onChangeQuizCount,
  onCiteSource,
}) {
  const [mode, setMode] = useState('instant'); // instant | exam
  const [answers, setAnswers] = useState({});
  const [examSubmitted, setExamSubmitted] = useState(false);
  const [retrySubsetIds, setRetrySubsetIds] = useState(null);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    setAnswers({});
    setExamSubmitted(false);
    setRetrySubsetIds(null);
    setElapsedSec(0);
  }, [quiz]);

  const displayedQuestions = retrySubsetIds
    ? quiz.filter((q) => retrySubsetIds.includes(q.id))
    : quiz;

  const answeredCount = displayedQuestions.filter((q) => answers[q.id] !== undefined).length;
  const allAnswered = answeredCount === displayedQuestions.length && displayedQuestions.length > 0;
  const showResultsBanner = mode === 'exam' ? examSubmitted : allAnswered;

  useEffect(() => {
    if (!displayedQuestions.length || showResultsBanner) return undefined;
    const id = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [displayedQuestions.length, showResultsBanner]);

  if (!quiz.length) {
    return (
      <div
        className="rounded-2xl border p-8 text-center text-sm"
        style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}
      >
        No quiz questions generated yet.
      </div>
    );
  }

  const formattedTime = `${String(Math.floor(elapsedSec / 60)).padStart(2, '0')}:${String(
    elapsedSec % 60
  ).padStart(2, '0')}`;

  const correctCount = displayedQuestions.filter((q) => answers[q.id] === q.correctIndex).length;
  const missedQuestions = displayedQuestions.filter((q) => answers[q.id] !== q.correctIndex);
  const scorePct = displayedQuestions.length
    ? Math.round((correctCount / displayedQuestions.length) * 100)
    : 0;
  const progressPct = displayedQuestions.length
    ? Math.round((answeredCount / displayedQuestions.length) * 100)
    : 0;

  const handleSelectOption = (qId, optionIdx) => {
    if (mode === 'instant' && answers[qId] !== undefined) return;
    if (mode === 'exam' && examSubmitted) return;
    setAnswers((prev) => ({ ...prev, [qId]: optionIdx }));
  };

  const handleResetQuiz = (subsetIds = null) => {
    setAnswers({});
    setExamSubmitted(false);
    setRetrySubsetIds(subsetIds);
    setElapsedSec(0);
  };

  return (
    <div className="space-y-4">
      {/* Quiz Controls */}
      <div
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5"
        style={{
          backgroundColor: 'var(--bg-card)',
          borderColor: 'var(--border-color)',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
            Mode:
          </span>
          <div className="inline-flex rounded-xl p-1" style={{ backgroundColor: 'var(--bg-subtle)' }}>
            {[
              { id: 'instant', label: 'Instant Check' },
              { id: 'exam', label: 'Exam Mode' },
            ].map((m) => {
              const active = mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setMode(m.id);
                    setAnswers({});
                    setExamSubmitted(false);
                    setRetrySubsetIds(null);
                  }}
                  className="rounded-lg px-3 py-1 text-xs font-semibold transition-colors cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--bg-card)' : 'transparent',
                    color: active ? 'var(--accent)' : 'var(--text-secondary)',
                    boxShadow: active ? 'var(--shadow-sm)' : 'none',
                  }}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
            Questions:
          </span>
          <div className="inline-flex rounded-xl p-1" style={{ backgroundColor: 'var(--bg-subtle)' }}>
            {QUESTION_COUNTS.map((cnt) => {
              const active = quizCount === cnt;
              return (
                <button
                  key={cnt}
                  type="button"
                  disabled={isGenerating}
                  onClick={() => onChangeQuizCount(cnt)}
                  className="rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: active ? 'var(--bg-card)' : 'transparent',
                    color: active ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {cnt}
                </button>
              );
            })}
          </div>
          {isGenerating && <Loader2 className="h-4 w-4 animate-spin" style={{ color: 'var(--accent)' }} />}
        </div>
      </div>

      {/* Progress Bar */}
      <div
        className="rounded-xl border px-4 py-2.5 flex items-center gap-3"
        style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)' }}
      >
        <span className="text-xs font-semibold shrink-0" style={{ color: 'var(--text-secondary)' }}>
          Progress: {answeredCount}/{displayedQuestions.length}
        </span>
        <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-subtle)' }}>
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{ width: `${progressPct}%`, backgroundColor: 'var(--accent)' }}
          />
        </div>
        <span className="inline-flex items-center gap-1 text-xs font-mono font-semibold shrink-0" style={{ color: 'var(--text-muted)' }}>
          <Clock className="h-3.5 w-3.5" />
          {formattedTime}
        </span>
        <span className="text-xs font-mono font-semibold shrink-0" style={{ color: 'var(--accent)' }}>
          {progressPct}%
        </span>
      </div>

      {/* Score Summary Banner */}
      {showResultsBanner && (
        <div
          className="rounded-2xl border p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4"
          style={{
            backgroundColor: scorePct >= 70 ? 'var(--success-soft)' : 'var(--warning-soft)',
            borderColor: scorePct >= 70 ? 'var(--success)' : 'var(--warning)',
          }}
        >
          <div className="flex items-center gap-3">
            <Award
              className="h-8 w-8 shrink-0"
              style={{ color: scorePct >= 70 ? 'var(--success)' : 'var(--warning)' }}
            />
            <div>
              <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                Quiz Score: {correctCount} / {displayedQuestions.length} ({scorePct}%)
              </h3>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                {scorePct >= 80
                  ? 'Excellent mastery of the material!'
                  : scorePct >= 60
                    ? 'Solid progress — drill the missed concepts below.'
                    : 'Review the explanations and retry the missed questions.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {missedQuestions.length > 0 && (
              <button
                type="button"
                onClick={() => handleResetQuiz(missedQuestions.map((m) => m.id))}
                className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Retry Missed ({missedQuestions.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => handleResetQuiz(null)}
              className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer"
              style={{
                borderColor: 'var(--border-strong)',
                backgroundColor: 'var(--bg-card)',
                color: 'var(--text-primary)',
              }}
            >
              Retake Full Quiz
            </button>
          </div>
        </div>
      )}

      {/* Question Cards */}
      <div className="space-y-4">
        {displayedQuestions.map((q, qIdx) => {
          const pickedIdx = answers[q.id];
          const isRevealed =
            mode === 'instant' ? pickedIdx !== undefined : examSubmitted;
          const isCorrect = pickedIdx === q.correctIndex;

          return (
            <div
              key={q.id}
              className="rounded-2xl border p-4 sm:p-5 space-y-3"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-color)',
                boxShadow: 'var(--shadow-sm)',
              }}
            >
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-sm sm:text-base font-bold leading-snug" style={{ color: 'var(--text-primary)' }}>
                  <span className="mr-1.5" style={{ color: 'var(--accent)' }}>
                    Q{qIdx + 1}.
                  </span>
                  {q.question}
                </h3>
                {q.sourceLabel && (
                  <button
                    type="button"
                    onClick={() => onCiteSource?.(q.sourceLabel)}
                    className="shrink-0 rounded-md px-2 py-0.5 text-[10px] font-mono font-semibold cursor-pointer"
                    style={{ backgroundColor: 'var(--secondary-soft)', color: 'var(--secondary)' }}
                  >
                    {q.sourceLabel}
                  </button>
                )}
              </div>

              <div className="space-y-2">
                {(q.options || []).map((opt, optIdx) => {
                  const isSelected = pickedIdx === optIdx;
                  const isCorrectOption = optIdx === q.correctIndex;

                  let borderColor = 'var(--border-color)';
                  let bgColor = 'var(--bg-elevated)';
                  if (isRevealed) {
                    if (isCorrectOption) {
                      borderColor = 'var(--success)';
                      bgColor = 'var(--success-soft)';
                    } else if (isSelected && !isCorrectOption) {
                      borderColor = 'var(--danger)';
                      bgColor = 'var(--danger-soft)';
                    }
                  } else if (isSelected) {
                    borderColor = 'var(--accent)';
                    bgColor = 'var(--bg-accent-soft)';
                  }

                  return (
                    <button
                      key={optIdx}
                      type="button"
                      onClick={() => handleSelectOption(q.id, optIdx)}
                      className="w-full flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left text-xs sm:text-sm transition-colors cursor-pointer"
                      style={{
                        borderColor,
                        backgroundColor: bgColor,
                        color: 'var(--text-primary)',
                      }}
                    >
                      <div className="flex items-start gap-2.5">
                        <span
                          className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[11px] font-bold mt-0.5"
                          style={{
                            backgroundColor: isSelected ? 'var(--accent)' : 'var(--bg-subtle)',
                            color: isSelected ? 'var(--accent-contrast)' : 'var(--text-secondary)',
                          }}
                        >
                          {OPTION_LETTERS[optIdx] || optIdx + 1}
                        </span>
                        <span className="leading-relaxed">{opt}</span>
                      </div>

                      {isRevealed && isCorrectOption && (
                        <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: 'var(--success)' }} />
                      )}
                      {isRevealed && isSelected && !isCorrectOption && (
                        <XCircle className="h-4 w-4 shrink-0" style={{ color: 'var(--danger)' }} />
                      )}
                    </button>
                  );
                })}
              </div>

              {isRevealed && (
                <div
                  className="rounded-xl border p-3 text-xs leading-relaxed"
                  style={{
                    borderColor: isCorrect ? 'var(--success)' : 'var(--border-color)',
                    backgroundColor: 'var(--bg-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <strong style={{ color: isCorrect ? 'var(--success)' : 'var(--text-primary)' }}>
                    {isCorrect ? 'Correct! ' : `Correct Answer: ${OPTION_LETTERS[q.correctIndex]}. `}
                  </strong>
                  {q.explanation}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Exam Mode Submit Footer */}
      {mode === 'exam' && !examSubmitted && (
        <div className="flex items-center justify-between rounded-2xl border p-4" style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)' }}>
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Answered {answeredCount} of {displayedQuestions.length} questions
          </span>
          <button
            type="button"
            disabled={answeredCount === 0}
            onClick={() => setExamSubmitted(true)}
            className="rounded-xl px-5 py-2 text-xs font-semibold transition-opacity disabled:opacity-50 cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
          >
            Submit Exam
          </button>
        </div>
      )}
    </div>
  );
}
