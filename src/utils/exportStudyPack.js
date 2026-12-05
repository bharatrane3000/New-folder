const API_BASE = (import.meta.env?.VITE_API_BASE_URL || '').replace(/\/+$/, '');

export function apiUrl(path) {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE}${cleanPath}`;
}

export async function fetchApiJson(path, options = {}) {
  const response = await fetch(apiUrl(path), options);
  const rawText = await response.text();

  let parsed = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      const snippet = rawText.slice(0, 140).replace(/\s+/g, ' ').trim();
      throw new Error(
        `API at ${path} returned non-JSON response (HTTP ${response.status}). ` +
          `Verify the StudyPulse Node backend is running. Preview: "${snippet}"`
      );
    }
  }

  if (!response.ok || (parsed && parsed.ok === false)) {
    throw new Error(parsed?.error || `Request failed with HTTP ${response.status}`);
  }

  return parsed || {};
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function slugifyFilename(title, ext) {
  const slug = String(title || 'studypulse-notes')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${slug || 'studypulse-notes'}.${ext.replace(/^\./, '')}`;
}

export function exportNotesAsMarkdown(notes, material, flashcards = [], quiz = []) {
  if (!notes) return;
  const lines = [];
  lines.push(`# ${notes.title || material?.title || 'StudyPulse AI Notes'}`);
  lines.push('');
  lines.push(
    `> Source: ${String(material?.sourceType || 'notes').toUpperCase()} | Depth: ${notes.difficulty || 'standard'} | ${notes.wordCount || 0} words | ~${notes.estimatedReadMinutes || 1} min read`
  );
  lines.push('');

  if (notes.tldr) {
    lines.push('## TL;DR Summary');
    lines.push(notes.tldr);
    lines.push('');
  }

  if (notes.diagram) {
    lines.push('## Concept Map');
    lines.push('```mermaid');
    lines.push(notes.diagram);
    lines.push('```');
    lines.push('');
  }

  if (Array.isArray(notes.keyTerms) && notes.keyTerms.length > 0) {
    lines.push('## Key Concepts & Definitions');
    for (const kt of notes.keyTerms) {
      lines.push(`- **${kt.term}** _(${kt.sourceLabel || 'Source'})_: ${kt.definition}`);
    }
    lines.push('');
  }

  if (Array.isArray(notes.sections) && notes.sections.length > 0) {
    lines.push('## Structured Study Notes');
    for (const sec of notes.sections) {
      lines.push(`### ${sec.heading}${sec.sourceLabel ? ` (${sec.sourceLabel})` : ''}`);
      if (sec.summary) lines.push(sec.summary);
      lines.push('');
      for (const b of sec.bulletPoints || []) {
        lines.push(`- ${b}`);
      }
      if (sec.keyTakeaway) {
        lines.push('');
        lines.push(`**Key Takeaway:** ${sec.keyTakeaway}`);
      }
      lines.push('');
    }
  }

  if (Array.isArray(notes.quickReviewChecklist) && notes.quickReviewChecklist.length > 0) {
    lines.push('## Active Recall Checklist');
    for (const item of notes.quickReviewChecklist) {
      lines.push(`- [ ] ${item}`);
    }
    lines.push('');
  }

  if (flashcards.length > 0) {
    lines.push('## Flashcards');
    flashcards.forEach((c, idx) => {
      lines.push(`${idx + 1}. **Q (${c.category}):** ${c.front}`);
      lines.push(`   - **A:** ${c.back}`);
    });
    lines.push('');
  }

  if (quiz.length > 0) {
    const letters = ['A', 'B', 'C', 'D'];
    lines.push('## Practice Quiz');
    quiz.forEach((q, idx) => {
      lines.push(`${idx + 1}. **${q.question}**`);
      (q.options || []).forEach((opt, oIdx) => {
        lines.push(`   - ${letters[oIdx] || oIdx + 1}. ${opt}`);
      });
      lines.push(`   - *Answer:* ${letters[q.correctIndex] || 'A'} — ${q.explanation}`);
    });
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  downloadBlob(blob, slugifyFilename(notes.title || material?.title, 'md'));
}

function escapeCsvCell(val) {
  const str = String(val ?? '').replace(/\r?\n/g, '<br>');
  if (/[",]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportFlashcardsAsAnkiCsv(flashcards, title) {
  if (!Array.isArray(flashcards) || flashcards.length === 0) return;
  const rows = ['#separator:comma', '#html:true', 'Front,Back,Tags'];
  for (const card of flashcards) {
    const tag = `studypulse_${String(card.category || 'concept')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')}`;
    const backWithHint = card.hint ? `${card.back} (Hint: ${card.hint})` : card.back;
    rows.push(
      [escapeCsvCell(card.front), escapeCsvCell(backWithHint), escapeCsvCell(tag)].join(',')
    );
  }
  const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
  downloadBlob(blob, slugifyFilename(`${title || 'studypulse'}-anki`, 'csv'));
}

export async function exportNotesViaApi({ format, notes, material, flashcards = [], quiz = [] }) {
  const response = await fetch(apiUrl('/api/study/export'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ format, notes, material, flashcards, quiz }),
  });

  if (!response.ok) {
    const raw = await response.text();
    let msg = `Export failed (HTTP ${response.status})`;
    try {
      const parsed = JSON.parse(raw);
      if (parsed?.error) msg = parsed.error;
    } catch {
      // Keep fallback message
    }
    throw new Error(msg);
  }

  const disposition = response.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const filename = match?.[1] || slugifyFilename(notes?.title || material?.title, format);
  const blob = await response.blob();
  downloadBlob(blob, filename);
}
