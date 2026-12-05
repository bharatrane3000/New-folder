import { useState } from 'react';
import { Cpu, KeyRound, Server, ShieldCheck, X } from 'lucide-react';

const PROVIDERS = [
  {
    id: 'auto',
    label: 'Auto (Recommended)',
    desc: 'Uses configured API key if available, or falls back seamlessly to the offline StudyPulse synthesizer.',
  },
  {
    id: 'local',
    label: 'Zero-Key Offline Engine',
    desc: '100% private deterministic NLP synthesis, Mermaid maps, flashcards, quizzes, and grounded Q&A.',
  },
  {
    id: 'gemini',
    label: 'Google Gemini API',
    desc: 'Supports massive 400,000-character context windows for full textbooks and long lectures.',
  },
  {
    id: 'openai',
    label: 'OpenAI-Compatible / Ollama',
    desc: 'Connect OpenAI or a local Ollama endpoint (e.g. http://localhost:11434/v1).',
  },
];

export default function AiSettingsModal({ isOpen, onClose, aiConfig, onSave, serverCapabilities }) {
  const [draft, setDraft] = useState(aiConfig);

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    onSave(draft);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="AI Engine Settings"
    >
      <div
        className="w-full max-w-lg rounded-2xl border p-5 sm:p-6 shadow-2xl max-h-[90vh] overflow-y-auto custom-scrollbar"
        style={{
          backgroundColor: 'var(--bg-card)',
          borderColor: 'var(--border-color)',
          color: 'var(--text-primary)',
        }}
      >
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <span
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl"
              style={{ backgroundColor: 'var(--bg-accent-soft)', color: 'var(--accent)' }}
            >
              <Cpu className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-lg font-bold">AI Engine Settings</h2>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Configure optional cloud/local LLM providers or run 100% offline
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 hover:opacity-80 cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <label className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Active Engine Mode
            </label>
            <div className="grid grid-cols-1 gap-2">
              {PROVIDERS.map((p) => {
                const selected = draft.provider === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, provider: p.id }))}
                    className="rounded-xl border p-3 text-left transition-all cursor-pointer"
                    style={{
                      borderColor: selected ? 'var(--accent)' : 'var(--border-color)',
                      backgroundColor: selected ? 'var(--bg-accent-soft)' : 'var(--bg-elevated)',
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold">{p.label}</span>
                      {selected && (
                        <span
                          className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                          style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
                        >
                          Selected
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                      {p.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {(draft.provider === 'gemini' || draft.provider === 'auto') && (
            <div
              className="rounded-xl border p-3.5 space-y-3"
              style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-elevated)' }}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                  <KeyRound className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                  Google Gemini Configuration
                </span>
                {serverCapabilities?.envGeminiConfigured && (
                  <span className="text-[11px] font-medium" style={{ color: 'var(--success)' }}>
                    .env key detected
                  </span>
                )}
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Gemini API Key (optional if set in server .env)
                </label>
                <input
                  type="password"
                  value={draft.geminiApiKey || ''}
                  onChange={(e) => setDraft((prev) => ({ ...prev, geminiApiKey: e.target.value }))}
                  placeholder="AIza..."
                  className="w-full rounded-lg border px-3 py-2 text-xs outline-none"
                  style={{
                    borderColor: 'var(--border-color)',
                    backgroundColor: 'var(--bg-card)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Gemini Model
                </label>
                <input
                  type="text"
                  value={draft.geminiModel || 'gemini-2.5-flash'}
                  onChange={(e) => setDraft((prev) => ({ ...prev, geminiModel: e.target.value }))}
                  placeholder="gemini-2.5-flash"
                  className="w-full rounded-lg border px-3 py-2 text-xs font-mono outline-none"
                  style={{
                    borderColor: 'var(--border-color)',
                    backgroundColor: 'var(--bg-card)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            </div>
          )}

          {(draft.provider === 'openai' || draft.provider === 'auto') && (
            <div
              className="rounded-xl border p-3.5 space-y-3"
              style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-elevated)' }}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                  <Server className="h-3.5 w-3.5" style={{ color: 'var(--secondary)' }} />
                  OpenAI-Compatible / Ollama
                </span>
                {serverCapabilities?.envOpenAiConfigured && (
                  <span className="text-[11px] font-medium" style={{ color: 'var(--success)' }}>
                    .env configured
                  </span>
                )}
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Base URL
                </label>
                <input
                  type="text"
                  value={draft.openaiBaseUrl || ''}
                  onChange={(e) => setDraft((prev) => ({ ...prev, openaiBaseUrl: e.target.value }))}
                  placeholder="https://api.openai.com/v1 or http://localhost:11434/v1"
                  className="w-full rounded-lg border px-3 py-2 text-xs font-mono outline-none"
                  style={{
                    borderColor: 'var(--border-color)',
                    backgroundColor: 'var(--bg-card)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
                    API Key (optional for Ollama)
                  </label>
                  <input
                    type="password"
                    value={draft.openaiApiKey || ''}
                    onChange={(e) => setDraft((prev) => ({ ...prev, openaiApiKey: e.target.value }))}
                    placeholder="sk-..."
                    className="w-full rounded-lg border px-3 py-2 text-xs outline-none"
                    style={{
                      borderColor: 'var(--border-color)',
                      backgroundColor: 'var(--bg-card)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
                <div>
                  <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
                    Model Name
                  </label>
                  <input
                    type="text"
                    value={draft.openaiModel || 'gpt-4o-mini'}
                    onChange={(e) => setDraft((prev) => ({ ...prev, openaiModel: e.target.value }))}
                    placeholder="gpt-4o-mini or llama3.2"
                    className="w-full rounded-lg border px-3 py-2 text-xs font-mono outline-none"
                    style={{
                      borderColor: 'var(--border-color)',
                      backgroundColor: 'var(--bg-card)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
              </div>
            </div>
          )}

          <div
            className="flex items-start gap-2 rounded-xl border p-3 text-xs"
            style={{
              borderColor: 'var(--border-color)',
              backgroundColor: 'var(--bg-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" style={{ color: 'var(--success)' }} />
            <span>
              Settings are stored only in your browser&apos;s <code className="font-mono">localStorage</code>. If an external API fails or has no key, StudyPulse automatically falls back to its built-in offline engine.
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border px-4 py-2 text-xs font-semibold cursor-pointer"
              style={{
                borderColor: 'var(--border-color)',
                backgroundColor: 'var(--bg-elevated)',
                color: 'var(--text-secondary)',
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer transition-opacity hover:opacity-90"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-contrast)',
              }}
            >
              Save Settings
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
