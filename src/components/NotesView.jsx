import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Download,
  FileText,
  Lightbulb,
  Loader2,
  Printer,
  RefreshCw,
  Search,
  Sparkles,
  Square,
} from 'lucide-react';
import MermaidDiagram from './MermaidDiagram.jsx';
import { exportNotesAsMarkdown, exportNotesViaApi } from '../utils/exportStudyPack.js';

const DIFFICULTIES = [
  { id: 'simple', label: 'Simple' },
  { id: 'standard', label: 'Standard' },
  { id: 'deep', label: 'Deep Dive' },
];

export default function NotesView({
  notes,
  material,
  flashcards,
  quiz,
  theme,
  engineUsed,
  modelUsed,
  fallbackReason,
  isGenerating,
  onChangeDifficulty,
  onRegenerate,
  onCiteSource,
  onExplainTerm,
}) {
  const [termQuery, setTermQuery] = useState('');
  const [collapsedSections, setCollapsedSections] = useState({});
  const [checkedItems, setCheckedItems] = useState({});
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const [isExporting, setIsExporting] = useState('');
  const [exportError, setExportError] = useState('');
  const [activeTermInsight, setActiveTermInsight] = useState(null);
  const [loadingTerm, setLoadingTerm] = useState('');
  const menuRef = useRef(null);
  const topicRefs = useRef({});

  useEffect(() => {
    setCollapsedSections({});
    setCheckedItems({});
    setActiveTermInsight(null);
  }, [notes?.title, notes?.difficulty]);

  const handleDeepDiveTerm = async (term) => {
    if (!onExplainTerm) return;
    if (activeTermInsight?.term === term) {
      setActiveTermInsight(null);
      return;
    }
    setLoadingTerm(term);
    try {
      const insight = await onExplainTerm(term);
      setActiveTermInsight(insight);
    } catch {
      setActiveTermInsight(null);
    } finally {
      setLoadingTerm('');
    }
  };

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setDownloadMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  if (!notes) return null;

  const filteredTerms = (notes.keyTerms || []).filter((kt) => {
    if (!termQuery.trim()) return true;
    const q = termQuery.toLowerCase();
    return kt.term.toLowerCase().includes(q) || kt.definition.toLowerCase().includes(q);
  });

  const allExpanded = (notes.sections || []).every((s) => !collapsedSections[s.id]);
  const toggleAllSections = () => {
    if (allExpanded) {
      const next = {};
      for (const s of notes.sections || []) next[s.id] = true;
      setCollapsedSections(next);
    } else {
      setCollapsedSections({});
    }
  };

  const handleExport = async (format) => {
    setDownloadMenuOpen(false);
    setExportError('');
    if (format === 'md') {
      exportNotesAsMarkdown(notes, material, flashcards, quiz);
      return;
    }
    try {
      setIsExporting(format);
      await exportNotesViaApi({ format, notes, material, flashcards, quiz });
    } catch (err) {
      setExportError(err?.message || `Could not export ${format.toUpperCase()}.`);
    } finally {
      setIsExporting('');
    }
  };

  const completedChecklistCount = (notes.quickReviewChecklist || []).filter(
    (_, idx) => checkedItems[idx]
  ).length;

  return (
    <div className="space-y-5">
      {/* Top Toolbar */}
      <div
        className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5"
        style={{
          backgroundColor: 'var(--bg-card)',
          borderColor: 'var(--border-color)',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold mr-1" style={{ color: 'var(--text-muted)' }}>
            Depth:
          </span>
          <div className="inline-flex rounded-xl p-1" style={{ backgroundColor: 'var(--bg-subtle)' }}>
            {DIFFICULTIES.map((d) => {
              const active = notes.difficulty === d.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  disabled={isGenerating}
                  onClick={() => onChangeDifficulty(d.id)}
                  className="rounded-lg px-3 py-1 text-xs font-semibold transition-all cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: active ? 'var(--bg-card)' : 'transparent',
                    color: active ? 'var(--accent)' : 'var(--text-secondary)',
                    boxShadow: active ? 'var(--shadow-sm)' : 'none',
                  }}
                >
                  {d.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={isGenerating}
            onClick={onRegenerate}
            className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            style={{
              borderColor: 'var(--border-color)',
              backgroundColor: 'var(--bg-elevated)',
              color: 'var(--text-secondary)',
            }}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isGenerating ? 'animate-spin' : ''}`} />
            Regenerate
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
            style={{
              borderColor: 'var(--border-color)',
              backgroundColor: 'var(--bg-elevated)',
              color: 'var(--text-secondary)',
            }}
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              disabled={Boolean(isExporting)}
              onClick={() => setDownloadMenuOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-opacity hover:opacity-90 cursor-pointer disabled:opacity-60"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
            >
              {isExporting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              {isExporting ? `Exporting ${isExporting.toUpperCase()}...` : 'Download Notes'}
              <ChevronDown className="h-3.5 w-3.5" />
            </button>

            {downloadMenuOpen && (
              <div
                className="absolute right-0 mt-1.5 w-56 rounded-xl border p-1.5 shadow-xl z-30"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-color)',
                }}
              >
                <button
                  type="button"
                  onClick={() => handleExport('docx')}
                  className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <FileText className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
                  <div>
                    <div className="font-semibold">MS Word (.docx)</div>
                    <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      Styled study packet + quiz
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('pdf')}
                  className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <FileText className="h-4 w-4 shrink-0" style={{ color: 'var(--danger)' }} />
                  <div>
                    <div className="font-semibold">PDF Document (.pdf)</div>
                    <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      Paginated A4 printable packet
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('md')}
                  className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <FileText className="h-4 w-4 shrink-0" style={{ color: 'var(--secondary)' }} />
                  <div>
                    <div className="font-semibold">Markdown (.md)</div>
                    <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      Includes Mermaid code &amp; notes
                    </div>
                  </div>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {exportError && (
        <div
          className="rounded-xl border px-3.5 py-2.5 text-xs flex items-center gap-2"
          style={{ borderColor: 'var(--danger)', backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }}
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{exportError}</span>
        </div>
      )}

      {fallbackReason && (
        <div
          className="no-print rounded-xl border px-3.5 py-2 text-xs flex items-center gap-2"
          style={{ borderColor: 'var(--warning)', backgroundColor: 'var(--warning-soft)', color: 'var(--text-primary)' }}
        >
          <AlertCircle className="h-4 w-4 shrink-0" style={{ color: 'var(--warning)' }} />
          <span>{fallbackReason}</span>
        </div>
      )}

      {/* Title & Metadata Header */}
      <div
        className="print-card rounded-2xl border p-5"
        style={{
          backgroundColor: 'var(--bg-card)',
          borderColor: 'var(--border-color)',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <div className="flex flex-wrap items-center gap-2 mb-2">
          <span
            className="rounded-md px-2 py-0.5 text-[11px] font-bold uppercase"
            style={{ backgroundColor: 'var(--bg-accent-soft)', color: 'var(--accent)' }}
          >
            {material?.sourceType || 'Notes'}
          </span>
          <span
            className="rounded-md px-2 py-0.5 text-[11px] font-semibold"
            style={{ backgroundColor: 'var(--secondary-soft)', color: 'var(--secondary)' }}
          >
            {engineUsed === 'local' ? 'Offline Synthesizer' : `${engineUsed} • ${modelUsed}`}
          </span>
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {notes.wordCount || 0} words • ~{notes.estimatedReadMinutes || 1} min read
          </span>
        </div>

        <h1 className="text-xl sm:text-2xl font-bold mb-3" style={{ color: 'var(--text-primary)' }}>
          {notes.title}
        </h1>

        {/* TL;DR Callout */}
        <div
          className="rounded-xl border-l-4 p-4"
          style={{
            borderColor: 'var(--accent)',
            backgroundColor: 'var(--bg-accent-soft)',
          }}
        >
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--accent)' }}>
            <Sparkles className="h-3.5 w-3.5" />
            TL;DR Executive Summary
          </div>
          <p className="text-sm leading-relaxed" style={{ color: 'var(--text-primary)' }}>
            {notes.tldr}
          </p>
        </div>
      </div>

      {/* Mermaid Concept Map */}
      <MermaidDiagram chart={notes.diagram} title={notes.title} theme={theme} />

      {/* Key Concepts Glossary */}
      <section
        className="print-card rounded-2xl border p-4 sm:p-5 space-y-3"
        style={{
          backgroundColor: 'var(--bg-card)',
          borderColor: 'var(--border-color)',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookMarked className="h-4 w-4" style={{ color: 'var(--accent)' }} />
            <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              Key Concepts Glossary ({notes.keyTerms?.length || 0})
            </h2>
          </div>

          <div className="no-print relative w-full sm:w-56">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5" style={{ color: 'var(--text-muted)' }} />
            <input
              type="text"
              value={termQuery}
              onChange={(e) => setTermQuery(e.target.value)}
              placeholder="Filter concepts..."
              className="w-full rounded-lg border pl-8 pr-3 py-1.5 text-xs outline-none"
              style={{
                borderColor: 'var(--border-color)',
                backgroundColor: 'var(--bg-elevated)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredTerms.map((kt, idx) => {
            const isActiveInsight = activeTermInsight?.term === kt.term;
            const isLoadingThis = loadingTerm === kt.term;
            return (
              <div
                key={`${kt.term}-${idx}`}
                className="rounded-xl border p-3.5 flex flex-col justify-between gap-2 transition-colors"
                style={{
                  borderColor: isActiveInsight ? 'var(--accent)' : 'var(--border-color)',
                  backgroundColor: isActiveInsight ? 'var(--bg-accent-soft)' : 'var(--bg-elevated)',
                }}
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                      {kt.term}
                    </h3>
                    {kt.sourceLabel && (
                      <button
                        type="button"
                        onClick={() => onCiteSource(kt.sourceLabel)}
                        className="no-print shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-mono font-semibold hover:opacity-80 cursor-pointer"
                        style={{ backgroundColor: 'var(--secondary-soft)', color: 'var(--secondary)' }}
                        title="Jump to source segment"
                      >
                        {kt.sourceLabel}
                      </button>
                    )}
                  </div>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    {kt.definition}
                  </p>
                </div>

                {onExplainTerm && (
                  <div className="no-print pt-1 flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => handleDeepDiveTerm(kt.term)}
                      disabled={Boolean(loadingTerm)}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition-opacity hover:opacity-85 cursor-pointer"
                      style={{ color: 'var(--accent)' }}
                    >
                      {isLoadingThis ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Sparkles className="h-3 w-3" />
                      )}
                      {isActiveInsight ? 'Close Deep Dive' : 'Deep Dive'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {activeTermInsight && (
          <div
            className="no-print animate-fade-up rounded-2xl border-l-4 p-4 space-y-2.5"
            style={{
              borderColor: 'var(--accent)',
              backgroundColor: 'var(--bg-elevated)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--accent)' }}>
                Concept Deep Dive • {activeTermInsight.term}
              </span>
              <button
                type="button"
                onClick={() => setActiveTermInsight(null)}
                className="text-xs font-semibold hover:underline cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                Close
              </button>
            </div>
            <p className="text-xs sm:text-sm leading-relaxed" style={{ color: 'var(--text-primary)' }}>
              <strong>Intuition:</strong> {activeTermInsight.plainAnalogy}
            </p>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              <strong>Exam Angle:</strong> {activeTermInsight.examConnection}
            </p>
            {activeTermInsight.relatedTerms?.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                  Connected Concepts:
                </span>
                {activeTermInsight.relatedTerms.map((rt, rIdx) => (
                  <button
                    key={rIdx}
                    type="button"
                    onClick={() => handleDeepDiveTerm(rt)}
                    className="rounded-md px-2 py-0.5 text-[11px] font-semibold cursor-pointer"
                    style={{ backgroundColor: 'var(--secondary-soft)', color: 'var(--secondary)' }}
                  >
                    {rt}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Collapsible Structured Topic Sections */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
            Structured Topic Breakdown ({notes.sections?.length || 0})
          </h2>
          <button
            type="button"
            onClick={toggleAllSections}
            className="no-print text-xs font-semibold hover:underline cursor-pointer"
            style={{ color: 'var(--accent)' }}
          >
            {allExpanded ? 'Collapse All' : 'Expand All'}
          </button>
        </div>

        {(notes.sections?.length || 0) > 1 && (
          <div className="no-print flex flex-wrap gap-1.5 px-1">
            {notes.sections.map((sec, idx) => (
              <button
                key={`jump-${sec.id}`}
                type="button"
                onClick={() => {
                  setCollapsedSections((prev) => ({ ...prev, [sec.id]: false }));
                  topicRefs.current[sec.id]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors hover:opacity-90 cursor-pointer"
                style={{
                  borderColor: 'var(--border-color)',
                  backgroundColor: 'var(--bg-card)',
                  color: 'var(--text-secondary)',
                }}
              >
                {idx + 1}. {sec.heading}
              </button>
            ))}
          </div>
        )}

        {(notes.sections || []).map((sec) => {
          const isCollapsed = Boolean(collapsedSections[sec.id]);
          return (
            <article
              key={sec.id}
              ref={(el) => {
                if (el) topicRefs.current[sec.id] = el;
              }}
              className="print-card rounded-2xl border overflow-hidden transition-colors scroll-mt-20"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-color)',
                boxShadow: 'var(--shadow-sm)',
              }}
            >
              <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                <button
                  type="button"
                  onClick={() =>
                    setCollapsedSections((prev) => ({ ...prev, [sec.id]: !prev[sec.id] }))
                  }
                  className="flex flex-1 items-center gap-2 text-left cursor-pointer"
                >
                  {isCollapsed ? (
                    <ChevronRight className="h-4 w-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
                  )}
                  <h3 className="text-sm sm:text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                    {sec.heading}
                  </h3>
                </button>
                {sec.sourceLabel && (
                  <button
                    type="button"
                    onClick={() => onCiteSource(sec.sourceLabel)}
                    className="no-print shrink-0 rounded-md px-2 py-0.5 text-[11px] font-mono font-semibold hover:opacity-80 cursor-pointer"
                    style={{ backgroundColor: 'var(--secondary-soft)', color: 'var(--secondary)' }}
                    title="Highlight in Source Inspector"
                  >
                    {sec.sourceLabel}
                  </button>
                )}
              </div>

              {!isCollapsed && (
                <div className="border-t px-4 pb-4 pt-3 space-y-3" style={{ borderColor: 'var(--border-color)' }}>
                  {sec.summary && (
                    <p className="text-xs sm:text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                      {sec.summary}
                    </p>
                  )}

                  {sec.bulletPoints?.length > 0 && (
                    <ul className="space-y-1.5 pl-4 list-disc text-xs sm:text-sm leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                      {sec.bulletPoints.map((b, bIdx) => (
                        <li key={bIdx}>{b}</li>
                      ))}
                    </ul>
                  )}

                  {sec.keyTakeaway && (
                    <div
                      className="rounded-xl border-l-4 p-3 flex items-start gap-2 text-xs leading-relaxed"
                      style={{
                        borderColor: 'var(--secondary)',
                        backgroundColor: 'var(--secondary-soft)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <Lightbulb className="h-4 w-4 shrink-0 mt-0.5" style={{ color: 'var(--secondary)' }} />
                      <div>
                        <span className="font-bold">Key Takeaway: </span>
                        {sec.keyTakeaway}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </section>

      {/* Active Recall Checklist */}
      {notes.quickReviewChecklist?.length > 0 && (
        <section
          className="print-card rounded-2xl border p-4 sm:p-5 space-y-3"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-color)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              Active Recall Checklist
            </h2>
            <span className="text-xs font-semibold" style={{ color: 'var(--success)' }}>
              {completedChecklistCount} / {notes.quickReviewChecklist.length} mastered
            </span>
          </div>

          <div className="space-y-2">
            {notes.quickReviewChecklist.map((item, idx) => {
              const checked = Boolean(checkedItems[idx]);
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setCheckedItems((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                  className="w-full flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors cursor-pointer"
                  style={{
                    borderColor: checked ? 'var(--success)' : 'var(--border-color)',
                    backgroundColor: checked ? 'var(--success-soft)' : 'var(--bg-elevated)',
                  }}
                >
                  {checked ? (
                    <CheckSquare className="h-4 w-4 shrink-0 mt-0.5" style={{ color: 'var(--success)' }} />
                  ) : (
                    <Square className="h-4 w-4 shrink-0 mt-0.5" style={{ color: 'var(--text-muted)' }} />
                  )}
                  <span
                    className={`text-xs sm:text-sm leading-relaxed ${checked ? 'line-through opacity-75' : ''}`}
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {item}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
