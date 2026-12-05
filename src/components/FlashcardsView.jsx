import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  HelpCircle,
  LayoutGrid,
  PenLine,
  RotateCcw,
  Shuffle,
  SquareStack,
  XCircle,
} from 'lucide-react';
import { exportFlashcardsAsAnkiCsv } from '../utils/exportStudyPack.js';

export default function FlashcardsView({ flashcards = [], clozeDrills = [], title, onCiteSource }) {
  const [cardsOrder, setCardsOrder] = useState(flashcards);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [masteryMap, setMasteryMap] = useState({});
  const [filter, setFilter] = useState('all'); // all | review | mastered
  const [viewMode, setViewMode] = useState('single'); // single | grid | cloze
  const [gridFlipped, setGridFlipped] = useState({});

  const [clozeInputs, setClozeInputs] = useState({});
  const [clozeChecked, setClozeChecked] = useState({});

  useEffect(() => {
    setCardsOrder(flashcards);
    setCurrentIndex(0);
    setIsFlipped(false);
    setShowHint(false);
    setMasteryMap({});
    setGridFlipped({});
    setClozeInputs({});
    setClozeChecked({});
  }, [flashcards, clozeDrills]);

  const visibleCards = useMemo(() => {
    if (filter === 'mastered') {
      return cardsOrder.filter((c) => masteryMap[c.id] === 'mastered');
    }
    if (filter === 'review') {
      return cardsOrder.filter((c) => masteryMap[c.id] !== 'mastered');
    }
    return cardsOrder;
  }, [cardsOrder, masteryMap, filter]);

  const activeCard = visibleCards[currentIndex] || visibleCards[0] || null;

  useEffect(() => {
    if (currentIndex >= visibleCards.length && visibleCards.length > 0) {
      setCurrentIndex(0);
    }
  }, [visibleCards.length, currentIndex]);

  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = document.activeElement?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || viewMode !== 'single') return;
      if (visibleCards.length === 0) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setIsFlipped((f) => !f);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        setIsFlipped(false);
        setShowHint(false);
        setCurrentIndex((i) => (i + 1) % visibleCards.length);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        setIsFlipped(false);
        setShowHint(false);
        setCurrentIndex((i) => (i - 1 + visibleCards.length) % visibleCards.length);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visibleCards.length, viewMode]);

  if (!flashcards.length) {
    return (
      <div
        className="rounded-2xl border p-8 text-center text-sm"
        style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}
      >
        No flashcards generated yet.
      </div>
    );
  }

  const masteredCount = cardsOrder.filter((c) => masteryMap[c.id] === 'mastered').length;
  const reviewCount = cardsOrder.length - masteredCount;
  const masteryPct = Math.round((masteredCount / cardsOrder.length) * 100);

  const handleShuffle = () => {
    const shuffled = [...cardsOrder];
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    setCardsOrder(shuffled);
    setCurrentIndex(0);
    setIsFlipped(false);
    setShowHint(false);
  };

  const markCard = (cardId, status) => {
    setMasteryMap((prev) => ({ ...prev, [cardId]: status }));
    if (visibleCards.length > 1) {
      setIsFlipped(false);
      setShowHint(false);
      setCurrentIndex((i) => (i + 1) % visibleCards.length);
    }
  };

  const isClozeCorrect = (drill) => {
    const typed = String(clozeInputs[drill.id] || '').trim().toLowerCase();
    const expected = drill.answer.toLowerCase();
    return typed === expected || (typed.length >= 4 && expected.includes(typed));
  };

  return (
    <div className="space-y-4 animate-fade-up">
      {/* Controls Bar */}
      <div
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5"
        style={{
          backgroundColor: 'var(--bg-card)',
          borderColor: 'var(--border-color)',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: `All (${cardsOrder.length})` },
            { id: 'review', label: `Needs Review (${reviewCount})` },
            { id: 'mastered', label: `Mastered (${masteredCount})` },
          ].map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setFilter(tab.id);
                  setCurrentIndex(0);
                  setIsFlipped(false);
                  setShowHint(false);
                }}
                className="rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--accent)' : 'var(--bg-subtle)',
                  color: active ? 'var(--accent-contrast)' : 'var(--text-secondary)',
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl p-1" style={{ backgroundColor: 'var(--bg-subtle)' }}>
            {[
              { id: 'single', label: 'Deck', icon: SquareStack },
              { id: 'grid', label: 'Grid', icon: LayoutGrid },
              ...(clozeDrills.length > 0 ? [{ id: 'cloze', label: 'Cloze Drill', icon: PenLine }] : []),
            ].map((m) => {
              const Icon = m.icon;
              const active = viewMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setViewMode(m.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--bg-card)' : 'transparent',
                    color: active ? 'var(--accent)' : 'var(--text-secondary)',
                    boxShadow: active ? 'var(--shadow-sm)' : 'none',
                  }}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {m.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleShuffle}
            className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer"
            style={{
              borderColor: 'var(--border-color)',
              backgroundColor: 'var(--bg-elevated)',
              color: 'var(--text-secondary)',
            }}
          >
            <Shuffle className="h-3.5 w-3.5" />
            Shuffle
          </button>

          <button
            type="button"
            onClick={() => exportFlashcardsAsAnkiCsv(cardsOrder, title)}
            className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer"
            style={{
              borderColor: 'var(--border-color)',
              backgroundColor: 'var(--bg-elevated)',
              color: 'var(--text-secondary)',
            }}
          >
            <Download className="h-3.5 w-3.5" />
            Anki CSV
          </button>
        </div>
      </div>

      {/* Mastery Progress Bar */}
      <div
        className="rounded-xl border px-4 py-2.5 flex items-center gap-3"
        style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)' }}
      >
        <span className="text-xs font-semibold shrink-0" style={{ color: 'var(--text-secondary)' }}>
          Mastery: {masteredCount}/{cardsOrder.length}
        </span>
        <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-subtle)' }}>
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{ width: `${masteryPct}%`, backgroundColor: 'var(--success)' }}
          />
        </div>
        <span className="text-xs font-mono font-semibold shrink-0" style={{ color: 'var(--success)' }}>
          {masteryPct}%
        </span>
      </div>

      {viewMode === 'cloze' ? (
        <div className="space-y-3">
          <div
            className="rounded-2xl border p-4 flex items-center justify-between gap-2"
            style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)' }}
          >
            <div>
              <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                Cloze Fill-in-the-Blank Recall Drill
              </h3>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Type the missing concept term from memory to test true recall.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setClozeInputs({});
                setClozeChecked({});
              }}
              className="rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer"
              style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)' }}
            >
              Reset Drill
            </button>
          </div>

          {clozeDrills.map((drill, idx) => {
            const checked = Boolean(clozeChecked[drill.id]);
            const correct = isClozeCorrect(drill);
            return (
              <div
                key={drill.id}
                className="rounded-2xl border p-4 space-y-3"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: checked ? (correct ? 'var(--success)' : 'var(--danger)') : 'var(--border-color)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold" style={{ color: 'var(--accent)' }}>
                    Prompt #{idx + 1}
                  </span>
                  {drill.sourceLabel && (
                    <button
                      type="button"
                      onClick={() => onCiteSource?.(drill.sourceLabel)}
                      className="rounded-md px-2 py-0.5 text-[10px] font-mono font-semibold cursor-pointer"
                      style={{ backgroundColor: 'var(--secondary-soft)', color: 'var(--secondary)' }}
                    >
                      {drill.sourceLabel}
                    </button>
                  )}
                </div>

                <p className="text-xs sm:text-sm leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                  {drill.prompt}
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={clozeInputs[drill.id] || ''}
                    onChange={(e) => setClozeInputs((prev) => ({ ...prev, [drill.id]: e.target.value }))}
                    placeholder="Type missing concept..."
                    className="flex-1 min-w-[180px] rounded-xl border px-3 py-2 text-xs outline-none"
                    style={{
                      borderColor: 'var(--border-color)',
                      backgroundColor: 'var(--bg-elevated)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setClozeChecked((prev) => ({ ...prev, [drill.id]: true }))}
                    className="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
                  >
                    Check
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setClozeInputs((prev) => ({ ...prev, [drill.id]: drill.answer }));
                      setClozeChecked((prev) => ({ ...prev, [drill.id]: true }));
                    }}
                    className="rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer"
                    style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)' }}
                  >
                    Reveal
                  </button>
                </div>

                {!checked && (
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Hint: {drill.hint}
                  </p>
                )}

                {checked && (
                  <div
                    className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold"
                    style={{
                      backgroundColor: correct ? 'var(--success-soft)' : 'var(--danger-soft)',
                      color: correct ? 'var(--success)' : 'var(--danger)',
                    }}
                  >
                    {correct ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <XCircle className="h-4 w-4 shrink-0" />}
                    <span>
                      {correct ? `Correct! (${drill.fullTerm})` : `Expected answer: ${drill.fullTerm}`}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : visibleCards.length === 0 ? (
        <div
          className="rounded-2xl border p-8 text-center space-y-3"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)' }}
        >
          <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            No flashcards in this filter!
          </p>
          <button
            type="button"
            onClick={() => setFilter('all')}
            className="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
          >
            Show All Cards
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleCards.map((card, idx) => {
            const flipped = Boolean(gridFlipped[card.id]);
            const isMastered = masteryMap[card.id] === 'mastered';
            return (
              <div
                key={card.id}
                onClick={() => setGridFlipped((prev) => ({ ...prev, [card.id]: !prev[card.id] }))}
                className="rounded-2xl border p-4 cursor-pointer transition-all flex flex-col justify-between min-h-48"
                style={{
                  backgroundColor: flipped ? 'var(--bg-elevated)' : 'var(--bg-card)',
                  borderColor: isMastered ? 'var(--success)' : 'var(--border-color)',
                  boxShadow: 'var(--shadow-sm)',
                }}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span
                      className="rounded-md px-2 py-0.5 text-[10px] font-bold uppercase"
                      style={{ backgroundColor: 'var(--bg-accent-soft)', color: 'var(--accent)' }}
                    >
                      #{idx + 1} • {card.category}
                    </span>
                    <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {flipped ? 'Answer' : 'Click to flip'}
                    </span>
                  </div>
                  <p className="text-sm font-medium leading-relaxed whitespace-pre-line" style={{ color: 'var(--text-primary)' }}>
                    {flipped ? card.back : card.front}
                  </p>
                </div>

                <div className="mt-4 pt-2 border-t flex items-center justify-between" style={{ borderColor: 'var(--border-color)' }}>
                  <span className="text-[11px] font-mono" style={{ color: 'var(--secondary)' }}>
                    {card.sourceLabel}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setMasteryMap((prev) => ({
                        ...prev,
                        [card.id]: isMastered ? 'review' : 'mastered',
                      }));
                    }}
                    className="text-xs font-semibold cursor-pointer"
                    style={{ color: isMastered ? 'var(--success)' : 'var(--text-muted)' }}
                  >
                    {isMastered ? '✓ Mastered' : 'Mark Mastered'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        activeCard && (
          <div className="space-y-4">
            {/* Progress Row */}
            <div className="flex items-center justify-between text-xs px-1" style={{ color: 'var(--text-muted)' }}>
              <span>
                Card <strong style={{ color: 'var(--text-primary)' }}>{currentIndex + 1}</strong> of {visibleCards.length}
              </span>
              <span>Shortcuts: Space to flip • ← / → to navigate</span>
            </div>

            {/* 3D Flip Card using CSS Grid stacking so tall answers never clip */}
            <div className="perspective-1200">
              <div
                onClick={() => setIsFlipped((f) => !f)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') setIsFlipped((f) => !f);
                }}
                aria-label="Flashcard, click to flip"
                className={`grid w-full min-h-72 sm:min-h-80 transition-transform duration-500 transform-style-3d cursor-pointer ${
                  isFlipped ? 'rotate-y-180' : ''
                }`}
              >
                {/* Front Face */}
                <div
                  className="[grid-area:1/1] backface-hidden rounded-2xl border p-6 sm:p-8 flex flex-col justify-between"
                  style={{
                    backgroundColor: 'var(--bg-card)',
                    borderColor:
                      masteryMap[activeCard.id] === 'mastered' ? 'var(--success)' : 'var(--border-color)',
                    boxShadow: 'var(--shadow-md)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="rounded-lg px-2.5 py-1 text-xs font-bold uppercase tracking-wider"
                      style={{ backgroundColor: 'var(--bg-accent-soft)', color: 'var(--accent)' }}
                    >
                      {activeCard.category}
                    </span>
                    {activeCard.sourceLabel && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onCiteSource?.(activeCard.sourceLabel);
                        }}
                        className="rounded-md px-2 py-0.5 text-xs font-mono font-semibold hover:opacity-80 cursor-pointer"
                        style={{ backgroundColor: 'var(--secondary-soft)', color: 'var(--secondary)' }}
                      >
                        {activeCard.sourceLabel}
                      </button>
                    )}
                  </div>

                  <div className="my-auto py-5 text-center">
                    <p className="text-lg sm:text-xl font-bold leading-snug" style={{ color: 'var(--text-primary)' }}>
                      {activeCard.front}
                    </p>
                    {showHint && activeCard.hint && (
                      <p
                        className="mt-4 inline-block rounded-xl px-3.5 py-2 text-xs"
                        style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-secondary)' }}
                      >
                        Hint: {activeCard.hint}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between">
                    {activeCard.hint ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowHint((h) => !h);
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold hover:underline cursor-pointer"
                        style={{ color: 'var(--accent)' }}
                      >
                        <HelpCircle className="h-3.5 w-3.5" />
                        {showHint ? 'Hide Hint' : 'Show Hint'}
                      </button>
                    ) : (
                      <span />
                    )}
                    <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      Click card or press Space to reveal answer
                    </span>
                  </div>
                </div>

                {/* Back Face */}
                <div
                  className="[grid-area:1/1] backface-hidden rotate-y-180 rounded-2xl border p-6 sm:p-8 flex flex-col justify-between"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--accent)',
                    boxShadow: 'var(--shadow-md)',
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="rounded-lg px-2.5 py-1 text-xs font-bold uppercase tracking-wider"
                      style={{ backgroundColor: 'var(--secondary-soft)', color: 'var(--secondary)' }}
                    >
                      Answer
                    </span>
                    <span className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                      {activeCard.sourceLabel}
                    </span>
                  </div>

                  <div className="my-auto py-5 text-center">
                    <p className="text-sm sm:text-base leading-relaxed whitespace-pre-line" style={{ color: 'var(--text-primary)' }}>
                      {activeCard.back}
                    </p>
                  </div>

                  <div className="flex items-center justify-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        markCard(activeCard.id, 'review');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer"
                      style={{
                        borderColor: 'var(--warning)',
                        backgroundColor: 'var(--warning-soft)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Needs Review
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        markCard(activeCard.id, 'mastered');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer"
                      style={{
                        backgroundColor: 'var(--success)',
                        color: '#ffffff',
                      }}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Got It — Mastered
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Navigation */}
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  setIsFlipped(false);
                  setShowHint(false);
                  setCurrentIndex((i) => (i - 1 + visibleCards.length) % visibleCards.length);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-semibold cursor-pointer"
                style={{
                  borderColor: 'var(--border-color)',
                  backgroundColor: 'var(--bg-card)',
                  color: 'var(--text-primary)',
                }}
              >
                <ChevronLeft className="h-4 w-4" />
                Previous
              </button>

              <button
                type="button"
                onClick={() => setIsFlipped((f) => !f)}
                className="rounded-xl px-5 py-2 text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                Flip Card
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsFlipped(false);
                  setShowHint(false);
                  setCurrentIndex((i) => (i + 1) % visibleCards.length);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-semibold cursor-pointer"
                style={{
                  borderColor: 'var(--border-color)',
                  backgroundColor: 'var(--bg-card)',
                  color: 'var(--text-primary)',
                }}
              >
                Next
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )
      )}
    </div>
  );
}
