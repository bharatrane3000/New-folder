import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  FileText,
  FileUp,
  History,
  Link2,
  Loader2,
  Search,
  Sparkles,
  Trash2,
  UploadCloud,
  Youtube,
} from 'lucide-react';

const SOURCE_TABS = [
  { id: 'youtube', label: 'YouTube', icon: Youtube },
  { id: 'document', label: 'Document', icon: FileUp },
  { id: 'text', label: 'Paste Text', icon: FileText },
];

export default function SourceIngestPanel({
  samples,
  activeMaterial,
  highlightedLabel,
  history,
  maxUploadMb = 25,
  isIngesting,
  ingestError,
  onIngestYoutube,
  onIngestFile,
  onIngestText,
  onLoadSample,
  onSelectHistoryItem,
  onDeleteHistoryItem,
  onClearHistory,
}) {
  const [activeInputTab, setActiveInputTab] = useState('youtube');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [inspectorSearch, setInspectorSearch] = useState('');
  const [inspectorOpen, setInspectorOpen] = useState(true);

  const fileInputRef = useRef(null);
  const sectionRefs = useRef({});

  useEffect(() => {
    if (!highlightedLabel) return;
    setInspectorOpen(true);
    const matchEntry = Object.entries(sectionRefs.current).find(
      ([label]) =>
        label.toLowerCase() === highlightedLabel.toLowerCase() ||
        label.toLowerCase().includes(highlightedLabel.toLowerCase()) ||
        highlightedLabel.toLowerCase().includes(label.toLowerCase())
    );
    if (matchEntry && matchEntry[1]) {
      matchEntry[1].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [highlightedLabel]);

  const handleYoutubeSubmit = (e) => {
    e.preventDefault();
    if (!youtubeUrl.trim() || isIngesting) return;
    onIngestYoutube(youtubeUrl.trim());
  };

  const handleFileSubmit = (e) => {
    e.preventDefault();
    if (!selectedFile || isIngesting) return;
    onIngestFile(selectedFile);
  };

  const handleTextSubmit = (e) => {
    e.preventDefault();
    if (pasteText.trim().length < 40 || isIngesting) return;
    onIngestText({ title: pasteTitle.trim() || '', text: pasteText });
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer?.files?.[0];
    if (dropped) {
      setSelectedFile(dropped);
    }
  };

  const filteredSections = (activeMaterial?.sections || []).filter((sec) => {
    if (!inspectorSearch.trim()) return true;
    const q = inspectorSearch.toLowerCase();
    return sec.label.toLowerCase().includes(q) || sec.text.toLowerCase().includes(q);
  });

  const fileTooLarge = selectedFile && selectedFile.size > maxUploadMb * 1024 * 1024;

  return (
    <aside className="space-y-4">
      {/* Input Card */}
      <div
        className="rounded-2xl border p-4 space-y-4"
        style={{
          backgroundColor: 'var(--bg-card)',
          borderColor: 'var(--border-color)',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
            Add Study Source
          </h2>
          <span
            className="text-[11px] font-medium px-2 py-0.5 rounded-full"
            style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
          >
            Max {maxUploadMb} MB
          </span>
        </div>

        {/* Source Input Tabs */}
        <div
          className="grid grid-cols-3 gap-1 rounded-xl p-1"
          style={{ backgroundColor: 'var(--bg-subtle)' }}
        >
          {SOURCE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeInputTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveInputTab(tab.id)}
                className="flex items-center justify-center gap-1.5 rounded-lg py-2 px-2 text-xs font-semibold transition-all cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--bg-card)' : 'transparent',
                  color: active ? 'var(--accent)' : 'var(--text-secondary)',
                  boxShadow: active ? 'var(--shadow-sm)' : 'none',
                }}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* YouTube Form */}
        {activeInputTab === 'youtube' && (
          <form onSubmit={handleYoutubeSubmit} className="space-y-3">
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                YouTube Lecture URL
              </label>
              <div className="relative">
                <Link2 className="absolute left-3 top-2.5 h-4 w-4" style={{ color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  value={youtubeUrl}
                  onChange={(e) => setYoutubeUrl(e.target.value)}
                  placeholder="https://youtube.com/watch?v=... or youtu.be/..."
                  className="w-full rounded-xl border pl-9 pr-3 py-2 text-xs outline-none focus:ring-2"
                  style={{
                    borderColor: 'var(--border-color)',
                    backgroundColor: 'var(--bg-elevated)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
              <p className="mt-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Supports watch, youtu.be, /shorts/, /embed/, and /live/ links with captions.
              </p>
            </div>
            <button
              type="submit"
              disabled={!youtubeUrl.trim() || isIngesting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-opacity disabled:opacity-50 cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
            >
              {isIngesting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {isIngesting ? 'Extracting & Synthesizing...' : 'Extract Lecture & Study Pack'}
            </button>
          </form>
        )}

        {/* Document Upload Form */}
        {activeInputTab === 'document' && (
          <form onSubmit={handleFileSubmit} className="space-y-3">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className="rounded-xl border-2 border-dashed p-5 text-center cursor-pointer transition-colors"
              style={{
                borderColor: isDragging ? 'var(--accent)' : 'var(--border-strong)',
                backgroundColor: isDragging ? 'var(--bg-accent-soft)' : 'var(--bg-elevated)',
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.pptx,.ppt,.txt,.md,.markdown"
                className="hidden"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              />
              <UploadCloud className="mx-auto h-7 w-7 mb-2" style={{ color: 'var(--accent)' }} />
              {selectedFile ? (
                <div>
                  <p className="text-xs font-semibold break-all" style={{ color: 'var(--text-primary)' }}>
                    {selectedFile.name}
                  </p>
                  <p
                    className="text-[11px] mt-0.5"
                    style={{ color: fileTooLarge ? 'var(--danger)' : 'var(--text-muted)' }}
                  >
                    {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
                    {fileTooLarge ? ` — exceeds ${maxUploadMb} MB limit` : ' — Click to change'}
                  </p>
                </div>
              ) : (
                <div>
                  <p className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Drop a document or click to browse
                  </p>
                  <p className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
                    PDF, DOCX, PPTX, PPT, TXT, MD
                  </p>
                </div>
              )}
            </div>
            <button
              type="submit"
              disabled={!selectedFile || fileTooLarge || isIngesting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-opacity disabled:opacity-50 cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
            >
              {isIngesting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
              {isIngesting ? 'Parsing Document...' : 'Upload & Build Study Pack'}
            </button>
          </form>
        )}

        {/* Paste Text Form */}
        {activeInputTab === 'text' && (
          <form onSubmit={handleTextSubmit} className="space-y-3">
            <input
              type="text"
              value={pasteTitle}
              onChange={(e) => setPasteTitle(e.target.value)}
              placeholder="Topic title (optional — auto-detected from heading)"
              className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
              style={{
                borderColor: 'var(--border-color)',
                backgroundColor: 'var(--bg-elevated)',
                color: 'var(--text-primary)',
              }}
            />
            <div>
              <textarea
                rows={5}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder="Paste lecture transcript, textbook excerpt, or Markdown notes (at least 40 characters)..."
                className="w-full rounded-xl border p-3 text-xs leading-relaxed outline-none resize-y"
                style={{
                  borderColor: 'var(--border-color)',
                  backgroundColor: 'var(--bg-elevated)',
                  color: 'var(--text-primary)',
                }}
              />
              <div className="mt-1 flex justify-between text-[11px]" style={{ color: 'var(--text-muted)' }}>
                <span>Supports [Section] and # Heading markers</span>
                <span style={{ color: pasteText.trim().length >= 40 ? 'var(--success)' : 'var(--text-muted)' }}>
                  {pasteText.trim().length} / 40+ chars
                </span>
              </div>
            </div>
            <button
              type="submit"
              disabled={pasteText.trim().length < 40 || isIngesting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-opacity disabled:opacity-50 cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
            >
              {isIngesting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {isIngesting ? 'Synthesizing Notes...' : 'Generate Study Pack'}
            </button>
          </form>
        )}

        {ingestError && (
          <div
            className="rounded-xl border px-3 py-2.5 text-xs leading-relaxed"
            style={{
              borderColor: 'var(--danger)',
              backgroundColor: 'var(--danger-soft)',
              color: 'var(--danger)',
            }}
          >
            {ingestError}
          </div>
        )}

        {/* Ready-Made Sample Presets */}
        {samples?.length > 0 && (
          <div className="pt-2 border-t" style={{ borderColor: 'var(--border-color)' }}>
            <p className="text-[11px] font-semibold uppercase tracking-wider mb-2" style={{ color: 'var(--text-muted)' }}>
              Try a Ready-Made Sample
            </p>
            <div className="space-y-1.5">
              {samples.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  disabled={isIngesting}
                  onClick={() => onLoadSample(s)}
                  className="w-full rounded-xl border px-3 py-2 text-left transition-colors hover:opacity-95 cursor-pointer disabled:opacity-50"
                  style={{
                    borderColor: 'var(--border-color)',
                    backgroundColor: 'var(--bg-elevated)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                      {s.title}
                    </span>
                    <span
                      className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-medium"
                      style={{ backgroundColor: 'var(--bg-accent-soft)', color: 'var(--accent)' }}
                    >
                      {s.category}
                    </span>
                  </div>
                  <p className="text-[11px] mt-0.5 line-clamp-1" style={{ color: 'var(--text-muted)' }}>
                    {s.description}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Source Inspector */}
      {activeMaterial && (
        <div
          className="rounded-2xl border p-4 space-y-3"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-color)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <BookOpen className="h-4 w-4 shrink-0" style={{ color: 'var(--secondary)' }} />
              <h3 className="text-sm font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                Source Inspector
              </h3>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
                {activeMaterial.wordCount || 0} words • {activeMaterial.sections?.length || 0} segs
              </span>
              <button
                type="button"
                onClick={() => setInspectorOpen((o) => !o)}
                className="rounded-lg p-1 hover:opacity-80 cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
                aria-label={inspectorOpen ? 'Collapse Source Inspector' : 'Expand Source Inspector'}
              >
                {inspectorOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {activeMaterial.url && (
            <a
              href={activeMaterial.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-medium hover:underline"
              style={{ color: 'var(--accent)' }}
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open Original YouTube Video
            </a>
          )}

          {inspectorOpen && (
            <>
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5" style={{ color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  value={inspectorSearch}
                  onChange={(e) => setInspectorSearch(e.target.value)}
                  placeholder="Search source segments..."
                  className="w-full rounded-lg border pl-8 pr-3 py-1.5 text-xs outline-none"
                  style={{
                    borderColor: 'var(--border-color)',
                    backgroundColor: 'var(--bg-elevated)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <div className="max-h-72 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
                {filteredSections.length === 0 ? (
                  <p className="text-xs py-4 text-center" style={{ color: 'var(--text-muted)' }}>
                    No matching segments found.
                  </p>
                ) : (
                  filteredSections.map((sec, idx) => {
                    const isHighlighted =
                      highlightedLabel &&
                      (sec.label.toLowerCase() === highlightedLabel.toLowerCase() ||
                        sec.label.toLowerCase().includes(highlightedLabel.toLowerCase()) ||
                        highlightedLabel.toLowerCase().includes(sec.label.toLowerCase()));
                    return (
                      <div
                        key={`${sec.label}-${idx}`}
                        ref={(el) => {
                          if (el) sectionRefs.current[sec.label] = el;
                        }}
                        className={`rounded-xl border p-2.5 text-xs transition-colors ${
                          isHighlighted ? 'citation-highlight' : ''
                        }`}
                        style={{
                          borderColor: 'var(--border-color)',
                          backgroundColor: 'var(--bg-elevated)',
                        }}
                      >
                        <span
                          className="inline-block rounded-md px-1.5 py-0.5 text-[10px] font-mono font-semibold mb-1"
                          style={{
                            backgroundColor: 'var(--secondary-soft)',
                            color: 'var(--secondary)',
                          }}
                        >
                          {sec.label}
                        </span>
                        <p className="leading-relaxed line-clamp-4" style={{ color: 'var(--text-secondary)' }}>
                          {sec.text}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* Study Pack History */}
      {history.length > 0 && (
        <div
          className="rounded-2xl border p-4 space-y-2.5"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-color)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <History className="h-4 w-4" style={{ color: 'var(--text-muted)' }} />
              <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                Recent Study Packs
              </h3>
            </div>
            <button
              type="button"
              onClick={onClearHistory}
              className="text-[11px] hover:underline cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              Clear all
            </button>
          </div>
          <div className="space-y-1.5 max-h-48 overflow-y-auto custom-scrollbar">
            {history.map((item) => {
              const isCurrent = activeMaterial?.id === item.material?.id;
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2"
                  style={{
                    borderColor: isCurrent ? 'var(--accent)' : 'var(--border-color)',
                    backgroundColor: isCurrent ? 'var(--bg-accent-soft)' : 'var(--bg-elevated)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => onSelectHistoryItem(item)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <p className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                      {item.title}
                    </p>
                    <p className="flex items-center gap-1 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      <Clock className="h-3 w-3" />
                      {String(item.sourceType || 'notes').toUpperCase()} • {new Date(item.savedAt).toLocaleDateString()}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteHistoryItem(item.id)}
                    className="p-1 rounded hover:opacity-75 cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                    aria-label={`Remove ${item.title}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </aside>
  );
}
