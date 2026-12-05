import { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Bot,
  CalendarClock,
  Cpu,
  Flame,
  Gauge,
  HelpCircle,
  Layers,
  Loader2,
  Moon,
  Palette,
  Sparkles,
  Sun,
  Youtube,
  FileText,
} from 'lucide-react';
import AiSettingsModal from './components/AiSettingsModal.jsx';
import ChatTutorView from './components/ChatTutorView.jsx';
import FlashcardsView from './components/FlashcardsView.jsx';
import NotesView from './components/NotesView.jsx';
import PomodoroTimer from './components/PomodoroTimer.jsx';
import QuizView from './components/QuizView.jsx';
import SourceIngestPanel from './components/SourceIngestPanel.jsx';
import StudyPlanView from './components/StudyPlanView.jsx';
import { fetchApiJson } from './utils/exportStudyPack.js';

const THEMES = [
  { id: 'parchment', label: 'Parchment', icon: Sun },
  { id: 'slate', label: 'Slate', icon: Palette },
  { id: 'midnight', label: 'Midnight', icon: Moon },
];

const STUDIO_TABS = [
  { id: 'notes', label: 'Structured Notes', icon: BookOpen },
  { id: 'flashcards', label: 'Flashcards', icon: Layers },
  { id: 'quiz', label: 'MCQ Quiz', icon: HelpCircle },
  { id: 'chat', label: 'AI Study Tutor', icon: Bot },
  { id: 'plan', label: 'Exam Prep', icon: CalendarClock },
];

const STORAGE_KEYS = {
  theme: 'studypulse_theme',
  aiConfig: 'studypulse_ai_config',
  history: 'studypulse_history',
};

const DEFAULT_AI_CONFIG = {
  provider: 'auto',
  geminiApiKey: '',
  geminiModel: 'gemini-2.5-flash',
  openaiBaseUrl: '',
  openaiApiKey: '',
  openaiModel: 'gpt-4o-mini',
};

function readStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.theme) || 'parchment';
    } catch {
      return 'parchment';
    }
  });
  const [aiConfig, setAiConfig] = useState(() =>
    readStorage(STORAGE_KEYS.aiConfig, DEFAULT_AI_CONFIG)
  );
  const [history, setHistory] = useState(() => readStorage(STORAGE_KEYS.history, []));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [serverCapabilities, setServerCapabilities] = useState(null);
  const [samples, setSamples] = useState([]);

  const [activeMaterial, setActiveMaterial] = useState(null);
  const [studyPack, setStudyPack] = useState(null);
  const [activeTab, setActiveTab] = useState('notes');
  const [difficulty, setDifficulty] = useState('standard');
  const [quizCount, setQuizCount] = useState(6);
  const [flashcardCount] = useState(8);

  const [isIngesting, setIsIngesting] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [ingestError, setIngestError] = useState('');
  const [highlightedLabel, setHighlightedLabel] = useState('');

  const [chatMessages, setChatMessages] = useState([]);
  const [isChatSending, setIsChatSending] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(STORAGE_KEYS.theme, theme);
    } catch {
      // Ignore storage failures
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.aiConfig, JSON.stringify(aiConfig));
    } catch {
      // Ignore
    }
  }, [aiConfig]);

  useEffect(() => {
    let trimmed = [...history];
    while (trimmed.length >= 0) {
      try {
        localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(trimmed));
        break;
      } catch {
        if (trimmed.length === 0) break;
        trimmed = trimmed.slice(0, trimmed.length - 1);
      }
    }
  }, [history]);

  useEffect(() => {
    fetchApiJson('/api/health')
      .then((res) => setServerCapabilities(res.providers || null))
      .catch(() => {});
    fetchApiJson('/api/samples')
      .then((res) => setSamples(res.samples || []))
      .catch(() => {});
  }, []);

  const savePackToHistory = (material, pack) => {
    const entry = {
      id: material.id,
      title: pack.notes?.title || material.title,
      sourceType: material.sourceType,
      savedAt: Date.now(),
      material,
      pack,
    };
    setHistory((prev) => [entry, ...prev.filter((h) => h.id !== entry.id)].slice(0, 8));
  };

  const generateFromMaterial = async (
    material,
    {
      nextDifficulty = difficulty,
      nextQuizCount = quizCount,
      resetChat = true,
      bypassCache = false,
    } = {}
  ) => {
    setIsGenerating(true);
    setIngestError('');
    try {
      const pack = await fetchApiJson('/api/study/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          material,
          difficulty: nextDifficulty,
          flashcardCount,
          quizCount: nextQuizCount,
          aiConfig,
          bypassCache,
        }),
      });
      setActiveMaterial(material);
      setStudyPack(pack);
      setHighlightedLabel('');
      if (resetChat) {
        setChatMessages([]);
      }
      savePackToHistory(material, pack);
    } catch (err) {
      setIngestError(err?.message || 'Failed to synthesize study materials.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleIngestYoutube = async (url) => {
    setIsIngesting(true);
    setIngestError('');
    try {
      const { material } = await fetchApiJson('/api/ingest/youtube', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });
      await generateFromMaterial(material);
    } catch (err) {
      setIngestError(err?.message || 'Could not extract YouTube captions.');
    } finally {
      setIsIngesting(false);
    }
  };

  const handleIngestFile = async (file) => {
    setIsIngesting(true);
    setIngestError('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      const { material } = await fetchApiJson('/api/ingest/upload', {
        method: 'POST',
        body: formData,
      });
      await generateFromMaterial(material);
    } catch (err) {
      setIngestError(err?.message || 'Could not parse uploaded document.');
    } finally {
      setIsIngesting(false);
    }
  };

  const handleIngestText = async ({ title, text }) => {
    setIsIngesting(true);
    setIngestError('');
    try {
      const { material } = await fetchApiJson('/api/ingest/text', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, text }),
      });
      await generateFromMaterial(material);
    } catch (err) {
      setIngestError(err?.message || 'Could not process pasted text.');
    } finally {
      setIsIngesting(false);
    }
  };

  const handleLoadSample = async (sample) => {
    await handleIngestText({ title: sample.title, text: sample.text });
  };

  const handleChangeDifficulty = async (nextDiff) => {
    setDifficulty(nextDiff);
    if (activeMaterial) {
      await generateFromMaterial(activeMaterial, {
        nextDifficulty: nextDiff,
        resetChat: false,
      });
    }
  };

  const handleChangeQuizCount = async (nextCount) => {
    setQuizCount(nextCount);
    if (activeMaterial) {
      await generateFromMaterial(activeMaterial, {
        nextQuizCount: nextCount,
        resetChat: false,
      });
    }
  };

  const handleCiteSource = (label) => {
    setHighlightedLabel('');
    requestAnimationFrame(() => {
      setHighlightedLabel(label);
    });
  };

  const handleExplainTerm = async (term) => {
    if (!activeMaterial) return null;
    const res = await fetchApiJson('/api/study/explain-term', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ term, material: activeMaterial, aiConfig }),
    });
    return res.insight || null;
  };

  const handleSendChatQuestion = async (question) => {
    if (!activeMaterial) return;
    const nextHistory = [...chatMessages, { role: 'user', content: question }];
    setChatMessages(nextHistory);
    setIsChatSending(true);
    try {
      const res = await fetchApiJson('/api/study/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question,
          material: activeMaterial,
          history: nextHistory.slice(-6),
          aiConfig,
        }),
      });
      setChatMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.answer,
          citations: res.citations || [],
          followUpSuggestions: res.followUpSuggestions || [],
        },
      ]);
    } catch (err) {
      setChatMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `Could not complete response: ${err?.message || 'Unknown error'}`,
          citations: [],
        },
      ]);
    } finally {
      setIsChatSending(false);
    }
  };

  const activeProviderLabel =
    aiConfig.provider === 'local'
      ? 'Offline Mode'
      : aiConfig.provider === 'gemini'
        ? `Gemini (${aiConfig.geminiModel || '2.5-flash'})`
        : aiConfig.provider === 'openai'
          ? 'OpenAI / Ollama'
          : 'Hybrid Auto';

  const analytics = studyPack?.analytics || null;

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Cognitive Command Rail */}
      <header
        className="sticky top-0 z-30 border-b backdrop-blur-md"
        style={{
          backgroundColor: 'var(--bg-card)',
          borderColor: 'var(--border-color)',
        }}
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="h-10 w-10 rounded-xl flex items-center justify-center shadow-sm"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.1">
                <path d="M4 6.5C4 5.4 4.9 4.5 6 4.5H11v15H6c-1.1 0-2-.9-2-2v-11Z" />
                <path d="M13 4.5h5c1.1 0 2 .9 2 2v11c0 1.1-.9 2-2 2h-5v-15Z" />
                <path d="M7.5 11.5h2l1-2 1.5 4 1-2h2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-lg font-bold font-display tracking-tight" style={{ color: 'var(--text-primary)' }}>
                  StudyPulse AI
                </span>
                <span
                  className="hidden sm:inline-block rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider"
                  style={{ backgroundColor: 'var(--bg-accent-soft)', color: 'var(--accent)' }}
                >
                  Cognitive Studio
                </span>
              </div>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Lectures, PDFs &amp; slides → mapped notes, cloze recall, quizzes &amp; exam plans
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <PomodoroTimer />

            {studyPack && (
              <button
                type="button"
                onClick={() => {
                  setActiveMaterial(null);
                  setStudyPack(null);
                  setChatMessages([]);
                  setHighlightedLabel('');
                  setActiveTab('notes');
                }}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors hover:opacity-90 cursor-pointer"
                style={{
                  borderColor: 'var(--border-color)',
                  backgroundColor: 'var(--bg-elevated)',
                  color: 'var(--text-secondary)',
                }}
              >
                <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                New Pack
              </button>
            )}

            {/* Theme Switcher */}
            <div
              className="inline-flex items-center rounded-xl border p-1"
              style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-elevated)' }}
              role="group"
              aria-label="Theme switcher"
            >
              {THEMES.map((t) => {
                const Icon = t.icon;
                const active = theme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTheme(t.id)}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--accent)' : 'transparent',
                      color: active ? 'var(--accent-contrast)' : 'var(--text-secondary)',
                    }}
                    title={`${t.label} theme`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span className="hidden md:inline">{t.label}</span>
                  </button>
                );
              })}
            </div>

            {/* AI Settings Trigger */}
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
              style={{
                borderColor: 'var(--border-color)',
                backgroundColor: 'var(--bg-elevated)',
                color: 'var(--text-primary)',
              }}
            >
              <Cpu className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
              <span>{activeProviderLabel}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Two-Column Cognitive Workspace */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-[370px_minmax(0,1fr)] gap-6 items-start">
        <SourceIngestPanel
          samples={samples}
          activeMaterial={activeMaterial}
          highlightedLabel={highlightedLabel}
          history={history}
          maxUploadMb={serverCapabilities?.maxUploadMb || 25}
          isIngesting={isIngesting || isGenerating}
          ingestError={ingestError}
          onIngestYoutube={handleIngestYoutube}
          onIngestFile={handleIngestFile}
          onIngestText={handleIngestText}
          onLoadSample={handleLoadSample}
          onSelectHistoryItem={(item) => {
            setActiveMaterial(item.material);
            setStudyPack(item.pack);
            setDifficulty(item.pack?.notes?.difficulty || 'standard');
            setChatMessages([]);
            setHighlightedLabel('');
          }}
          onDeleteHistoryItem={(id) =>
            setHistory((prev) => prev.filter((item) => item.id !== id))
          }
          onClearHistory={() => setHistory([])}
        />

        {/* Right Learning Studio */}
        <section className="min-w-0 space-y-4">
          {/* Telemetry Bento Ribbon when Study Pack is active */}
          {studyPack && analytics && (
            <div className="no-print grid grid-cols-2 sm:grid-cols-4 gap-2.5 animate-fade-up">
              <div
                className="rounded-xl border px-3.5 py-2.5 flex items-center gap-2.5"
                style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)' }}
              >
                <Gauge className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
                <div className="min-w-0">
                  <div className="text-[10px] uppercase font-bold tracking-wider" style={{ color: 'var(--text-muted)' }}>
                    Complexity
                  </div>
                  <div className="text-xs font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                    {analytics.complexityScore}/100 • {analytics.readabilityLabel.split(' ')[0]}
                  </div>
                </div>
              </div>

              <div
                className="rounded-xl border px-3.5 py-2.5 flex items-center gap-2.5"
                style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)' }}
              >
                <Flame className="h-4 w-4 shrink-0" style={{ color: 'var(--secondary)' }} />
                <div className="min-w-0">
                  <div className="text-[10px] uppercase font-bold tracking-wider" style={{ color: 'var(--text-muted)' }}>
                    Study Budget
                  </div>
                  <div className="text-xs font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                    {analytics.focusMinutes} min ({analytics.pomodoroBlocks} sprint{analytics.pomodoroBlocks > 1 ? 's' : ''})
                  </div>
                </div>
              </div>

              <div
                className="rounded-xl border px-3.5 py-2.5 flex items-center gap-2.5"
                style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-color)' }}
              >
                <Sparkles className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
                <div className="min-w-0">
                  <div className="text-[10px] uppercase font-bold tracking-wider" style={{ color: 'var(--text-muted)' }}>
                    Concepts &amp; Math
                  </div>
                  <div className="text-xs font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                    {analytics.uniqueConceptCount} terms • {analytics.formulas?.length || 0} rules
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveTab('plan')}
                className="rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-2 text-left transition-colors hover:opacity-90 cursor-pointer"
                style={{ backgroundColor: 'var(--bg-accent-soft)', borderColor: 'var(--accent)' }}
              >
                <div className="min-w-0">
                  <div className="text-[10px] uppercase font-bold tracking-wider" style={{ color: 'var(--accent)' }}>
                    Exam Traps
                  </div>
                  <div className="text-xs font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                    {analytics.examTraps?.length || 0} alerts &amp; plan
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
              </button>
            </div>
          )}

          {/* 5-Mode Studio Tab Bar */}
          <div
            className="no-print flex flex-wrap items-center gap-1.5 rounded-2xl border p-1.5"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-color)',
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            {STUDIO_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              let badge = null;
              if (tab.id === 'flashcards' && studyPack?.flashcards?.length) {
                badge = studyPack.flashcards.length;
              } else if (tab.id === 'quiz' && studyPack?.quiz?.length) {
                badge = studyPack.quiz.length;
              } else if (tab.id === 'chat' && chatMessages.length > 0) {
                badge = chatMessages.length;
              } else if (tab.id === 'plan' && analytics?.examTraps?.length) {
                badge = analytics.examTraps.length;
              }

              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className="flex-1 min-w-[120px] whitespace-nowrap flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-all cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--accent)' : 'transparent',
                    color: active ? 'var(--accent-contrast)' : 'var(--text-secondary)',
                  }}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{tab.label}</span>
                  {badge !== null && (
                    <span
                      className="rounded-full px-1.5 py-0.5 text-[10px] font-bold"
                      style={{
                        backgroundColor: active ? 'rgba(255,255,255,0.22)' : 'var(--bg-subtle)',
                        color: active ? 'var(--accent-contrast)' : 'var(--text-muted)',
                      }}
                    >
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Studio Body */}
          {!studyPack ? (
            <div className="space-y-4 animate-fade-up">
              {/* Unique Bento Showcase Hero */}
              <div
                className="rounded-2xl border p-6 sm:p-8 space-y-6"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-color)',
                  boxShadow: 'var(--shadow-md)',
                }}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-2 max-w-xl">
                    <span
                      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider"
                      style={{ backgroundColor: 'var(--secondary-soft)', color: 'var(--secondary)' }}
                    >
                      {isIngesting || isGenerating ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      {isIngesting || isGenerating ? 'Synthesizing Study Pack...' : 'Zero-Key Offline + Hybrid Cloud AI'}
                    </span>
                    <h1 className="text-2xl sm:text-3xl font-bold font-display leading-tight" style={{ color: 'var(--text-primary)' }}>
                      Turn any lecture or textbook into an interactive mastery workspace
                    </h1>
                    <p className="text-xs sm:text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                      Upload PDFs, PPT/PPTX slides, DOCX handouts, or YouTube lecture links to generate structured notes, Mermaid concept maps, 3D flashcards, cloze recall drills, timed MCQ quizzes, and a source-cited AI tutor.
                    </p>
                  </div>
                </div>

                {/* 3-Step Pipeline Bento Cards */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div
                    className="rounded-xl border p-4 space-y-1.5"
                    style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-elevated)' }}
                  >
                    <div className="flex items-center gap-2 text-xs font-bold" style={{ color: 'var(--accent)' }}>
                      <Youtube className="h-4 w-4" />
                      1. Multi-Source Ingest
                    </div>
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                      45-second segmented YouTube transcripts, PDF/DOCX/PPTX parsing, and Markdown text.
                    </p>
                  </div>

                  <div
                    className="rounded-xl border p-4 space-y-1.5"
                    style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-elevated)' }}
                  >
                    <div className="flex items-center gap-2 text-xs font-bold" style={{ color: 'var(--secondary)' }}>
                      <FileText className="h-4 w-4" />
                      2. Cognitive Synthesis
                    </div>
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                      Extracts formulas, exam traps, Mermaid hierarchies, and exports styled DOCX &amp; PDF packets.
                    </p>
                  </div>

                  <div
                    className="rounded-xl border p-4 space-y-1.5"
                    style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-elevated)' }}
                  >
                    <div className="flex items-center gap-2 text-xs font-bold" style={{ color: 'var(--accent)' }}>
                      <Layers className="h-4 w-4" />
                      3. Active Recall Drills
                    </div>
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                      3D flip cards, cloze fill-in-the-blank, timed Exam Mode MCQs, and cited Q&amp;A.
                    </p>
                  </div>
                </div>

                {/* Interactive Sample Launchers */}
                {samples.length > 0 && !isIngesting && !isGenerating && (
                  <div className="space-y-2.5 pt-1">
                    <div className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                      Launch Instant Demo Topic
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {samples.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => handleLoadSample(s)}
                          className="group rounded-xl border p-3.5 text-left transition-all hover:-translate-y-0.5 cursor-pointer"
                          style={{
                            borderColor: 'var(--border-color)',
                            backgroundColor: 'var(--bg-elevated)',
                          }}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <span
                              className="rounded-md px-2 py-0.5 text-[10px] font-bold uppercase"
                              style={{ backgroundColor: 'var(--bg-accent-soft)', color: 'var(--accent)' }}
                            >
                              {s.category}
                            </span>
                            <ArrowRight className="h-3.5 w-3.5 opacity-60 group-hover:translate-x-0.5 transition-transform" style={{ color: 'var(--accent)' }} />
                          </div>
                          <div className="text-xs font-bold mb-1" style={{ color: 'var(--text-primary)' }}>
                            {s.title}
                          </div>
                          <p className="text-[11px] line-clamp-2" style={{ color: 'var(--text-muted)' }}>
                            {s.description}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <>
              {activeTab === 'notes' && (
                <NotesView
                  notes={studyPack.notes}
                  material={activeMaterial}
                  flashcards={studyPack.flashcards}
                  quiz={studyPack.quiz}
                  theme={theme}
                  engineUsed={studyPack.engineUsed}
                  modelUsed={studyPack.modelUsed}
                  fallbackReason={studyPack.fallbackReason}
                  isGenerating={isGenerating}
                  onChangeDifficulty={handleChangeDifficulty}
                  onRegenerate={() =>
                    generateFromMaterial(activeMaterial, { resetChat: false, bypassCache: true })
                  }
                  onCiteSource={handleCiteSource}
                  onExplainTerm={handleExplainTerm}
                />
              )}

              {activeTab === 'flashcards' && (
                <FlashcardsView
                  flashcards={studyPack.flashcards}
                  clozeDrills={studyPack.clozeDrills || []}
                  title={studyPack.notes?.title || activeMaterial?.title}
                  onCiteSource={handleCiteSource}
                />
              )}

              {activeTab === 'quiz' && (
                <QuizView
                  quiz={studyPack.quiz}
                  quizCount={quizCount}
                  isGenerating={isGenerating}
                  onChangeQuizCount={handleChangeQuizCount}
                  onCiteSource={handleCiteSource}
                />
              )}

              {activeTab === 'chat' && (
                <ChatTutorView
                  material={activeMaterial}
                  notes={studyPack.notes}
                  messages={chatMessages}
                  isSending={isChatSending}
                  onSendQuestion={handleSendChatQuestion}
                  onCiteSource={handleCiteSource}
                />
              )}

              {activeTab === 'plan' && (
                <StudyPlanView
                  analytics={analytics}
                  onCiteSource={handleCiteSource}
                />
              )}
            </>
          )}
        </section>
      </main>

      <AiSettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        aiConfig={aiConfig}
        onSave={setAiConfig}
        serverCapabilities={serverCapabilities}
      />
    </div>
  );
}
