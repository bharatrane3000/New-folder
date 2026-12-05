import { useEffect, useId, useState } from 'react';
import { Code2, Check, Copy, Download, Eye, GitBranch } from 'lucide-react';
import { downloadBlob, slugifyFilename } from '../utils/exportStudyPack.js';

const THEME_PALETTES = {
  parchment: {
    darkMode: false,
    background: '#fffdf8',
    primaryColor: '#fef3c7',
    primaryTextColor: '#1f1b16',
    primaryBorderColor: '#b45309',
    lineColor: '#786b59',
    secondaryColor: '#ccfbf1',
    tertiaryColor: '#f7f3ea',
    fontFamily: 'Inter, system-ui, sans-serif',
  },
  slate: {
    darkMode: false,
    background: '#ffffff',
    primaryColor: '#dbeafe',
    primaryTextColor: '#0f172a',
    primaryBorderColor: '#2563eb',
    lineColor: '#475569',
    secondaryColor: '#ccfbf1',
    tertiaryColor: '#f8fafc',
    fontFamily: 'Inter, system-ui, sans-serif',
  },
  midnight: {
    darkMode: true,
    background: '#111827',
    primaryColor: '#1e293b',
    primaryTextColor: '#f1f5f9',
    primaryBorderColor: '#38bdf8',
    lineColor: '#94a3b8',
    secondaryColor: '#0f2937',
    tertiaryColor: '#172033',
    fontFamily: 'Inter, system-ui, sans-serif',
  },
};

export default function MermaidDiagram({ chart, title, theme = 'parchment' }) {
  const reactId = useId().replace(/:/g, '');
  const [svgMarkup, setSvgMarkup] = useState('');
  const [error, setError] = useState('');
  const [showSource, setShowSource] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    async function renderDiagram() {
      if (!chart || !chart.trim()) {
        setSvgMarkup('');
        return;
      }
      try {
        setError('');
        const mermaidModule = await import('mermaid');
        const mermaid = mermaidModule.default;
        const palette = THEME_PALETTES[theme] || THEME_PALETTES.parchment;

        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: 'base',
          themeVariables: palette,
          flowchart: {
            useMaxWidth: true,
            htmlLabels: false,
            curve: 'basis',
          },
        });

        const renderId = `studypulse-mermaid-${reactId}-${Date.now()}`;
        const { svg } = await mermaid.render(renderId, chart);
        if (active) {
          setSvgMarkup(svg);
        }
      } catch (err) {
        if (active) {
          setError(err?.message || 'Unable to render Mermaid concept map.');
          setSvgMarkup('');
        }
      }
    }
    renderDiagram();
    return () => {
      active = false;
    };
  }, [chart, theme, reactId]);

  const handleDownloadSvg = () => {
    if (!svgMarkup) return;
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    downloadBlob(blob, slugifyFilename(`${title || 'concept-map'}`, 'svg'));
  };

  const handleCopySource = async () => {
    if (!chart) return;
    try {
      await navigator.clipboard.writeText(chart);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard permissions gracefully
    }
  };

  if (!chart) return null;

  return (
    <section
      className="print-card rounded-2xl border p-4 sm:p-5 transition-colors"
      style={{
        backgroundColor: 'var(--bg-card)',
        borderColor: 'var(--border-color)',
        boxShadow: 'var(--shadow-sm)',
      }}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg"
            style={{ backgroundColor: 'var(--bg-accent-soft)', color: 'var(--accent)' }}
          >
            <GitBranch className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Visual Concept Map
            </h3>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Interactive Mermaid hierarchy of topics &amp; key terms
            </p>
          </div>
        </div>

        <div className="no-print flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSource((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer"
            style={{
              borderColor: 'var(--border-color)',
              backgroundColor: 'var(--bg-elevated)',
              color: 'var(--text-secondary)',
            }}
          >
            {showSource ? <Eye className="h-3.5 w-3.5" /> : <Code2 className="h-3.5 w-3.5" />}
            {showSource ? 'View Diagram' : 'Mermaid Source'}
          </button>

          {svgMarkup && !showSource && (
            <button
              type="button"
              onClick={handleDownloadSvg}
              className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer"
              style={{
                borderColor: 'var(--border-color)',
                backgroundColor: 'var(--bg-elevated)',
                color: 'var(--text-secondary)',
              }}
            >
              <Download className="h-3.5 w-3.5" />
              SVG
            </button>
          )}
        </div>
      </div>

      {showSource || error ? (
        <div className="space-y-2">
          {error && (
            <div
              className="rounded-lg border px-3 py-2 text-xs"
              style={{
                borderColor: 'var(--warning)',
                backgroundColor: 'var(--warning-soft)',
                color: 'var(--text-primary)',
              }}
            >
              Diagram fallback view: {error}
            </div>
          )}
          <div className="relative">
            <button
              type="button"
              onClick={handleCopySource}
              className="no-print absolute right-2 top-2 inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs cursor-pointer"
              style={{
                borderColor: 'var(--border-color)',
                backgroundColor: 'var(--bg-card)',
                color: 'var(--text-secondary)',
              }}
            >
              {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <pre
              className="overflow-x-auto rounded-xl border p-3.5 text-xs font-mono leading-relaxed"
              style={{
                borderColor: 'var(--border-color)',
                backgroundColor: 'var(--bg-elevated)',
                color: 'var(--text-primary)',
              }}
            >
              {chart}
            </pre>
          </div>
        </div>
      ) : (
        <div
          className="overflow-x-auto rounded-xl border p-3 flex justify-center"
          style={{
            borderColor: 'var(--border-color)',
            backgroundColor: 'var(--mermaid-bg)',
          }}
        >
          {svgMarkup ? (
            <div
              className="w-full max-w-3xl [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-w-full"
              dangerouslySetInnerHTML={{ __html: svgMarkup }}
            />
          ) : (
            <div className="py-8 text-xs" style={{ color: 'var(--text-muted)' }}>
              Rendering concept map...
            </div>
          )}
        </div>
      )}
    </section>
  );
}
