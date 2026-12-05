/**
 * Deterministic Zero-Key Offline Study Synthesizer
 * Transforms ingested material into structured notes, Mermaid concept maps,
 * varied flashcards, 4-option MCQs with in-document distractors, and grounded Q&A.
 */

const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'been', 'being', 'by', 'can', 'could',
  'did', 'do', 'does', 'during', 'each', 'for', 'from', 'had', 'has', 'have', 'how',
  'if', 'in', 'into', 'is', 'it', 'its', 'may', 'might', 'more', 'most', 'must', 'no',
  'not', 'of', 'on', 'or', 'other', 'our', 'out', 'over', 'same', 'she', 'should',
  'so', 'some', 'such', 'than', 'that', 'the', 'their', 'them', 'then', 'there',
  'these', 'they', 'this', 'those', 'through', 'to', 'too', 'under', 'up', 'use',
  'used', 'using', 'very', 'was', 'we', 'were', 'what', 'when', 'where', 'which',
  'while', 'who', 'why', 'will', 'with', 'within', 'without', 'would', 'you', 'your',
  'also', 'between', 'both', 'about', 'after', 'all', 'any', 'because', 'before',
  'only', 'one', 'two', 'three', 'first', 'second', 'third', 'well', 'much', 'many',
]);

const NON_CONCEPT_WORDS = new Set([
  'however', 'therefore', 'thus', 'hence', 'moreover', 'furthermore', 'additionally',
  'meanwhile', 'consequently', 'instead', 'otherwise', 'although', 'though', 'because',
  'since', 'while', 'when', 'where', 'during', 'before', 'after', 'under', 'over',
  'between', 'among', 'within', 'without', 'through', 'across', 'toward', 'towards',
  'first', 'second', 'third', 'finally', 'lastly', 'overall', 'basically', 'actually',
  'generally', 'specifically', 'typically', 'usually', 'often', 'sometimes', 'always',
  'never', 'today', 'yesterday', 'tomorrow', 'here', 'there', 'example', 'examples',
  'note', 'notes', 'summary', 'overview', 'introduction', 'conclusion', 'section',
  'chapter', 'slide', 'page', 'video', 'lecture', 'speaker', 'table', 'figure',
  'part', 'step', 'steps', 'thing', 'things', 'way', 'ways', 'something', 'anything',
  'everything', 'nothing', 'someone', 'everyone', 'people', 'person', 'students',
  'contrast', 'addition', 'comparison', 'result', 'results', 'fact', 'reason', 'case',
]);

const CONVERSATIONAL_FILLER_RE =
  /\b(subscribe|like and subscribe|smash that like|hit the bell|notification bell|patreon|sponsor|sponsored by|merch|discount code|link in the description|links below|comment below|welcome back to|in today's video|hey guys|what is up guys|thanks for watching|don't forget to|check out my channel|before we jump in)\b/i;

const DEFINITION_CUES_RE =
  /\b(is defined as|are defined as|refers to|refer to|is known as|are known as|means|consists of|is a|are a|represents|measures|quantifies|produces|generates|causes|leads to|results in|occurs when|takes place|is called|are called)\b/i;

const CAUSAL_CUES_RE =
  /\b(because|therefore|thus|consequently|causes|leads to|results in|produces|generates|drives|mitigates|prevents|increases|decreases|reduces|stimulates|shifts|converts|transforms|yields|requires)\b/i;

export function fnv1aHash(str) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function deterministicShuffle(items, seedStr) {
  const arr = [...items];
  let seed = fnv1aHash(seedStr);
  for (let i = arr.length - 1; i > 0; i -= 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function sanitizeMermaidLabel(text, maxLen = 40) {
  const cleaned = String(text || 'Concept')
    .replace(/["'`[\](){}<>|;#&\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'Concept';
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 3).trim()}...`;
}

export function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
}

export function splitSentences(text) {
  const normalized = String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) return [];

  // Protect common decimal numbers & abbreviations before splitting
  const protectedText = normalized
    .replace(/\b(e\.g|i\.e|vs|Dr|Prof|Fig|Eq|etc)\./gi, '$1__DOT__')
    .replace(/(\d)\.(\d)/g, '$1__DOT__$2');

  return protectedText
    .split(/(?<=[.!?])\s+(?=[A-Z0-9(\["'])/)
    .map((s) => s.replace(/__DOT__/g, '.').trim())
    .filter((s) => s.length >= 24 && !CONVERSATIONAL_FILLER_RE.test(s));
}

export function normalizeMaterial(material) {
  if (!material || typeof material !== 'object') {
    throw new Error('Material payload is required.');
  }

  const title = String(material.title || 'Untitled Study Material').trim();
  const rawSections = Array.isArray(material.sections) ? material.sections : [];
  let sections = rawSections
    .map((s, idx) => ({
      label: String(s?.label || `Section ${idx + 1}`).trim(),
      text: String(s?.text || '').trim(),
    }))
    .filter((s) => s.text.length > 0);

  if (sections.length === 0 && typeof material.text === 'string' && material.text.trim()) {
    sections = parseTextIntoSections(material.text);
  }

  if (sections.length === 0) {
    throw new Error('Study material contains no readable text sections.');
  }

  const fullText = sections.map((s) => `[${s.label}]\n${s.text}`).join('\n\n');
  const wordCount =
    Number(material.wordCount) ||
    fullText
      .replace(/\[[^\]]+\]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;

  return {
    id: material.id || `mat-${Date.now()}`,
    sourceType: material.sourceType || 'text',
    title,
    url: material.url || null,
    sections,
    text: fullText,
    wordCount,
    charCount: fullText.length,
  };
}

export function parseTextIntoSections(rawText) {
  const lines = String(rawText || '').replace(/\r\n/g, '\n').split('\n');
  const sections = [];
  let currentLabel = 'Overview';
  let buffer = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    const bracketMatch = line.match(/^\[([^\]]{2,80})\]$/);
    const mdMatch = line.match(/^#{1,4}\s+(.{2,90})$/);
    if (bracketMatch) {
      if (buffer.length) {
        sections.push({ label: currentLabel, text: buffer.join('\n').trim() });
        buffer = [];
      }
      currentLabel = bracketMatch[1].trim();
    } else if (mdMatch) {
      if (buffer.length) {
        sections.push({ label: currentLabel, text: buffer.join('\n').trim() });
        buffer = [];
      }
      currentLabel = mdMatch[1].trim();
    } else if (line) {
      buffer.push(line);
    }
  }

  if (buffer.length) {
    sections.push({ label: currentLabel, text: buffer.join('\n').trim() });
  }

  const cleaned = sections.filter((s) => s.text.length > 0);
  if (cleaned.length <= 1 && cleaned[0]?.text.length > 900) {
    // Split long unstructured prose into logical chunks
    const sentences = splitSentences(cleaned[0].text);
    const chunked = [];
    const perChunk = Math.max(3, Math.ceil(sentences.length / 4));
    for (let i = 0; i < sentences.length; i += perChunk) {
      const slice = sentences.slice(i, i + perChunk);
      chunked.push({
        label: `Part ${chunked.length + 1}`,
        text: slice.join(' '),
      });
    }
    if (chunked.length > 1) return chunked;
  }

  return cleaned;
}

function computeWordFrequencies(sections) {
  const docFreq = new Map();
  const termFreq = new Map();
  const numDocs = Math.max(1, sections.length);

  for (const sec of sections) {
    const tokens = tokenize(sec.text);
    const seenInSec = new Set();
    for (const tok of tokens) {
      termFreq.set(tok, (termFreq.get(tok) || 0) + 1);
      if (!seenInSec.has(tok)) {
        seenInSec.add(tok);
        docFreq.set(tok, (docFreq.get(tok) || 0) + 1);
      }
    }
  }

  const tfidf = new Map();
  for (const [tok, tf] of termFreq.entries()) {
    const df = docFreq.get(tok) || 1;
    const idf = Math.log(1 + numDocs / df);
    tfidf.set(tok, tf * idf);
  }
  return { termFreq, tfidf };
}

function scoreSentence(sentence, idxInSection, tfidf) {
  if (CONVERSATIONAL_FILLER_RE.test(sentence)) return -50;
  const uniqueTokens = Array.from(new Set(tokenize(sentence)));
  if (uniqueTokens.length < 3) return -10;

  let score = 0;
  for (const tok of uniqueTokens) {
    score += tfidf.get(tok) || 0.5;
  }
  score /= Math.sqrt(uniqueTokens.length + 1);

  if (idxInSection === 0) score += 2.2;
  else if (idxInSection === 1) score += 1.0;

  if (DEFINITION_CUES_RE.test(sentence)) score += 2.6;
  if (CAUSAL_CUES_RE.test(sentence)) score += 1.5;
  if (/\d/.test(sentence)) score += 0.6;
  if (sentence.length > 340) score -= 1.2;
  if (sentence.length < 40) score -= 1.5;

  return score;
}

function isValidConceptCandidate(rawTerm) {
  const term = String(rawTerm || '').replace(/^["'({\[]+|["')}\]]+$/g, '').trim();
  if (term.length < 2 || term.length > 48) return false;
  const words = term.split(/\s+/);
  if (words.length > 5) return false;

  const firstLower = words[0].toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!firstLower || NON_CONCEPT_WORDS.has(firstLower) || STOPWORDS.has(firstLower)) {
    return false;
  }

  const allStop = words.every((w) => {
    const clean = w.toLowerCase().replace(/[^a-z0-9]/g, '');
    return !clean || STOPWORDS.has(clean) || NON_CONCEPT_WORDS.has(clean);
  });
  if (allStop) return false;
  if (/^\d+$/.test(term)) return false;

  return true;
}

export function extractKeyTerms(material, limit = 10) {
  const { tfidf, termFreq } = computeWordFrequencies(material.sections);
  const found = new Map(); // normalized key -> { term, definition, sourceLabel, score }

  const registerTerm = (rawTerm, definition, sourceLabel, score) => {
    const cleanedTerm = rawTerm
      .replace(/^(?:the|a|an)\s+/i, '')
      .replace(/[.,:;!?]+$/, '')
      .trim();
    if (!isValidConceptCandidate(cleanedTerm)) return;
    const key = cleanedTerm.toLowerCase();
    const existing = found.get(key);
    if (!existing || score > existing.score) {
      found.set(key, {
        term: cleanedTerm,
        definition: definition.trim(),
        sourceLabel,
        score,
      });
    }
  };

  // Pass 1: Explicit definition & acronym-expansion patterns
  const defPatterns = [
    /^([A-Z][A-Za-z0-9/-]*(?:\s+[A-Z]?[A-Za-z0-9/-]+){0,3})\s*\(([A-Z0-9-]{2,12})\)\s+(?:is|are|refers to|means|represents|computes|measures|converts|uses)\b/,
    /^([A-Z][A-Za-z0-9/-]*(?:\s+[A-Z]?[A-Za-z0-9/-]+){0,3})\s+(?:is defined as|are defined as|refers to|refer to|is known as|means|quantifies|represents|measures|occurs when|takes place|combines|updates|computes)\b/,
    /^(?:The\s+)?([A-Z][A-Za-z0-9/-]*(?:\s+[A-Z][A-Za-z0-9/-]+){0,3})\s+(?:is|are|uses|generates|produces|converts|drains|injects)\b/,
  ];

  for (const sec of material.sections) {
    const sentences = splitSentences(sec.text);
    for (const sentence of sentences) {
      for (const pattern of defPatterns) {
        const match = sentence.match(pattern);
        if (match) {
          const candidate = match[2] ? `${match[1].trim()} (${match[2]})` : match[1].trim();
          registerTerm(candidate, sentence, sec.label, 12);
          break;
        }
      }

      // Inline "X (also known as Y)" or "called X"
      const akaMatch = sentence.match(/\b([A-Z][A-Za-z0-9-]+(?:\s+[A-Z][A-Za-z0-9-]+){0,2})\s+\((?:also known as|abbreviated)\s+([^)]+)\)/);
      if (akaMatch) {
        registerTerm(akaMatch[1], sentence, sec.label, 11);
      }
    }
  }

  // Pass 2: Mixed-case acronyms (ReLU, ATP, NADH, GDP, etc.) and high-TFIDF capitalized/frequent terms
  const allSentences = [];
  for (const sec of material.sections) {
    for (const s of splitSentences(sec.text)) {
      allSentences.push({ text: s, label: sec.label, score: scoreSentence(s, 0, tfidf) });
    }
  }

  const acronymRe = /\b([A-Z]{2,}[0-9A-Za-z-]*|[A-Z][a-z]+[A-Z][A-Za-z0-9]*)\b/g;
  for (const item of allSentences) {
    let m;
    while ((m = acronymRe.exec(item.text)) !== null) {
      const acro = m[1];
      if (NON_CONCEPT_WORDS.has(acro.toLowerCase()) || acro.length > 14) continue;
      // Check not already part of a registered "Full Name (ACRO)"
      const alreadyCovered = Array.from(found.keys()).some(
        (k) => k === acro.toLowerCase() || k.includes(`(${acro.toLowerCase()})`)
      );
      if (!alreadyCovered) {
        registerTerm(acro, item.text, item.label, 8.5 + (item.score > 4 ? 1 : 0));
      }
    }
  }

  if (found.size < limit) {
    const rankedTokens = Array.from(tfidf.entries())
      .filter(([tok]) => !NON_CONCEPT_WORDS.has(tok) && (termFreq.get(tok) || 0) >= 2)
      .sort((a, b) => b[1] - a[1]);

    for (const [tok, weight] of rankedTokens) {
      if (found.size >= limit * 2) break;
      const already = Array.from(found.keys()).some((k) => k.split(/\W+/).includes(tok));
      if (already) continue;
      const bestSentence = allSentences
        .filter((s) => new RegExp(`\\b${tok}\\b`, 'i').test(s.text))
        .sort((a, b) => b.score - a.score)[0];
      if (bestSentence) {
        const titleCased = tok.charAt(0).toUpperCase() + tok.slice(1);
        registerTerm(titleCased, bestSentence.text, bestSentence.label, Math.min(8, weight));
      }
    }
  }

  return Array.from(found.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ term, definition, sourceLabel }) => ({
      term,
      definition,
      sourceLabel,
    }));
}

export function generateStudyDiagram(title, sections, keyTerms) {
  const lines = ['flowchart TD'];
  const rootLabel = sanitizeMermaidLabel(title, 38);
  lines.push(`  root(["${rootLabel}"])`);

  const topSections = sections.slice(0, 5);
  topSections.forEach((sec, idx) => {
    const secId = `S${idx + 1}`;
    const secHeading = sanitizeMermaidLabel(sec.heading || sec.label || `Topic ${idx + 1}`, 34);
    lines.push(`  ${secId}["${secHeading}"]`);
    lines.push(`  root --> ${secId}`);

    const matchedTerms = keyTerms
      .filter((kt) => {
        if (kt.sourceLabel === sec.sourceLabel || kt.sourceLabel === sec.label) return true;
        const baseTerm = kt.term.replace(/\s*\([^)]+\)/, '').toLowerCase();
        return (sec.summary || sec.text || '').toLowerCase().includes(baseTerm);
      })
      .slice(0, 2);

    matchedTerms.forEach((kt, tIdx) => {
      const termId = `T${idx + 1}_${tIdx + 1}`;
      const termLabel = sanitizeMermaidLabel(kt.term, 30);
      lines.push(`  ${termId}("${termLabel}")`);
      lines.push(`  ${secId} --> ${termId}`);
    });
  });

  return lines.join('\n');
}

function groupSectionsForNotes(sections, maxSections = 6) {
  if (sections.length <= maxSections) return sections;
  const groupSize = Math.ceil(sections.length / maxSections);
  const grouped = [];
  for (let i = 0; i < sections.length; i += groupSize) {
    const slice = sections.slice(i, i + groupSize);
    const firstLabel = slice[0].label;
    const lastLabel = slice[slice.length - 1].label;
    const label = slice.length > 1 ? `${firstLabel} – ${lastLabel}` : firstLabel;
    grouped.push({
      label,
      sourceLabel: firstLabel,
      text: slice.map((s) => s.text).join(' '),
    });
  }
  return grouped;
}

export function generateLocalNotes(material, difficulty = 'standard') {
  const norm = normalizeMaterial(material);
  const diff = ['simple', 'standard', 'deep'].includes(difficulty) ? difficulty : 'standard';
  const { tfidf } = computeWordFrequencies(norm.sections);

  const bulletCap = diff === 'simple' ? 3 : diff === 'deep' ? 5 : 4;
  const termCap = diff === 'simple' ? 7 : diff === 'deep' ? 12 : 9;
  const groupedSections = groupSectionsForNotes(norm.sections, diff === 'deep' ? 7 : 6);

  const keyTerms = extractKeyTerms(norm, termCap);

  const structuredSections = groupedSections.map((sec, idx) => {
    const sentences = splitSentences(sec.text);
    const scored = sentences
      .map((s, sIdx) => ({ text: s, idx: sIdx, score: scoreSentence(s, sIdx, tfidf) }))
      .sort((a, b) => b.score - a.score);

    const leadSentence = sentences[0] || scored[0]?.text || sec.text.slice(0, 220);
    const summary =
      diff === 'simple'
        ? `In simple terms: ${leadSentence}`
        : diff === 'deep' && sentences[1]
          ? `${leadSentence} ${sentences[1]}`
          : leadSentence;

    const pickedBullets = [];
    const seenText = new Set([leadSentence]);
    for (const cand of scored) {
      if (pickedBullets.length >= bulletCap) break;
      if (!seenText.has(cand.text)) {
        seenText.add(cand.text);
        pickedBullets.push(cand.text);
      }
    }
    if (pickedBullets.length === 0 && leadSentence) {
      pickedBullets.push(leadSentence);
    }

    const causalBest =
      scored.find((c) => CAUSAL_CUES_RE.test(c.text) || DEFINITION_CUES_RE.test(c.text))?.text ||
      scored[0]?.text ||
      leadSentence;

    return {
      id: `sec-${idx + 1}`,
      heading: sec.label,
      sourceLabel: sec.sourceLabel || sec.label,
      summary,
      bulletPoints: pickedBullets,
      keyTakeaway: causalBest,
    };
  });

  // Build TL;DR from top-scoring non-overlapping sentences across sections
  const allTop = [];
  for (const sec of norm.sections) {
    const sents = splitSentences(sec.text);
    sents.forEach((s, idx) => {
      allTop.push({ text: s, score: scoreSentence(s, idx, tfidf) });
    });
  }
  allTop.sort((a, b) => b.score - a.score);
  const tldrCount = diff === 'simple' ? 2 : diff === 'deep' ? 3 : 2;
  const tldrPicked = [];
  for (const item of allTop) {
    if (tldrPicked.length >= tldrCount) break;
    if (!tldrPicked.some((p) => p === item.text)) {
      tldrPicked.push(item.text);
    }
  }
  const tldr =
    tldrPicked.join(' ') ||
    `${norm.title} covers ${structuredSections.map((s) => s.heading).join(', ')}.`;

  const checklist = [];
  for (const term of keyTerms.slice(0, 4)) {
    checklist.push(`Define "${term.term}" in your own words and explain its role (${term.sourceLabel}).`);
  }
  for (const sec of structuredSections.slice(0, 3)) {
    checklist.push(`Summarize the key mechanism or takeaway from "${sec.heading}" without looking at notes.`);
  }

  const diagram = generateStudyDiagram(norm.title, structuredSections, keyTerms);
  const estimatedReadMinutes = Math.max(1, Math.round(norm.wordCount / 180));

  return {
    title: norm.title,
    difficulty: diff,
    tldr,
    estimatedReadMinutes,
    wordCount: norm.wordCount,
    diagram,
    keyTerms,
    sections: structuredSections,
    quickReviewChecklist: checklist,
  };
}

export function generateFlashcards(material, notes, requestedCount = 8) {
  const norm = normalizeMaterial(material);
  const count = Math.max(4, Math.min(20, Number(requestedCount) || 8));
  const cards = [];
  const seenFronts = new Set();

  const addCard = (category, front, back, hint, sourceLabel) => {
    const cleanFront = String(front || '').trim();
    const cleanBack = String(back || '').trim();
    if (!cleanFront || !cleanBack || seenFronts.has(cleanFront.toLowerCase())) return;
    seenFronts.add(cleanFront.toLowerCase());
    cards.push({
      id: `fc-${cards.length + 1}`,
      category,
      front: cleanFront,
      back: cleanBack,
      hint: hint || `Review section: ${sourceLabel}`,
      sourceLabel,
    });
  };

  // 1. Definition cards from keyTerms
  for (const kt of notes.keyTerms || []) {
    if (cards.length >= count) break;
    addCard(
      'Definition',
      `What is ${kt.term}, and why does it matter?`,
      kt.definition,
      `Found in "${kt.sourceLabel}"`,
      kt.sourceLabel
    );
  }

  // 2. Mechanism / Causal cards from section sentences
  for (const sec of notes.sections || []) {
    if (cards.length >= count) break;
    const causal = (sec.bulletPoints || []).find((b) => CAUSAL_CUES_RE.test(b));
    if (causal) {
      addCard(
        'Mechanism',
        `In "${sec.heading}", what key process or cause-and-effect relationship is described?`,
        causal,
        `Key mechanism from ${sec.sourceLabel}`,
        sec.sourceLabel
      );
    }
  }

  // 3. Comparison card if >= 2 key terms exist
  if ((notes.keyTerms || []).length >= 2 && cards.length < count) {
    const first = notes.keyTerms[0];
    const second = notes.keyTerms[1];
    addCard(
      'Comparison',
      `How do ${first.term} and ${second.term} differ or relate?`,
      `${first.term}: ${first.definition}\n\n${second.term}: ${second.definition}`,
      `Compare "${first.sourceLabel}" and "${second.sourceLabel}"`,
      `${first.sourceLabel} / ${second.sourceLabel}`
    );
  }

  // 4. Active Recall cards per section
  for (const sec of notes.sections || []) {
    if (cards.length >= count) break;
    addCard(
      'Active Recall',
      `Summarize the core takeaway of "${sec.heading}".`,
      sec.keyTakeaway || sec.summary,
      `Think about the main outcome in ${sec.sourceLabel}`,
      sec.sourceLabel
    );
  }

  // 5. Additional sentence synthesis cards if count still not reached
  for (const sec of norm.sections) {
    if (cards.length >= count) break;
    for (const sent of splitSentences(sec.text)) {
      if (cards.length >= count) break;
      const words = sent.split(/\s+/);
      if (words.length >= 8) {
        addCard(
          'Concept Check',
          `Explain the significance of this principle from "${sec.label}": "${words.slice(0, 6).join(' ')}..."`,
          sent,
          `Look closely at ${sec.label}`,
          sec.label
        );
      }
    }
  }

  return cards.slice(0, count);
}

export function redactTerm(sentence, term) {
  if (!sentence || !term) return sentence;
  const baseTerm = term.replace(/\s*\([^)]+\)/g, '').trim();
  const acroMatch = term.match(/\(([^)]+)\)/);
  let masked = sentence;

  if (baseTerm.length >= 2) {
    const escaped = baseTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    masked = masked.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), '______');
  }
  if (acroMatch && acroMatch[1].length >= 2) {
    const escapedAcro = acroMatch[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    masked = masked.replace(new RegExp(`\\b${escapedAcro}\\b`, 'g'), '______');
  }
  return masked;
}

export function generateQuiz(material, notes, requestedCount = 6) {
  const norm = normalizeMaterial(material);
  const count = Math.max(2, Math.min(12, Number(requestedCount) || 6));
  const questions = [];
  const seenQuestions = new Set();

  const keyTerms = notes.keyTerms || [];
  const allTermNames = keyTerms.map((k) => k.term);
  const fallbackDistractorTerms = Array.from(
    new Set(
      norm.sections
        .flatMap((s) => tokenize(s.text))
        .filter((w) => w.length >= 5 && !NON_CONCEPT_WORDS.has(w))
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    )
  );

  const pickDistractorTerms = (correctTerm, needed = 3) => {
    const correctTokens = new Set(tokenize(correctTerm));
    const tooSimilar = (candidate) => {
      const cLow = candidate.toLowerCase();
      const kLow = correctTerm.toLowerCase();
      if (cLow === kLow || cLow.includes(kLow) || kLow.includes(cLow)) return true;
      const candTokens = tokenize(candidate);
      if (candTokens.length === 0 || correctTokens.size === 0) return false;
      const overlap = candTokens.filter((t) => correctTokens.has(t)).length;
      return overlap / Math.max(candTokens.length, correctTokens.size) >= 0.7;
    };

    const pool = [...allTermNames, ...fallbackDistractorTerms].filter((t) => !tooSimilar(t));
    const unique = Array.from(new Set(pool));
    return deterministicShuffle(unique, `${norm.title}:${correctTerm}`).slice(0, needed);
  };

  // Type A: Term-to-definition (masked stem)
  for (const kt of keyTerms) {
    if (questions.length >= count) break;
    const maskedDef = redactTerm(kt.definition, kt.term);
    if (maskedDef === kt.definition && kt.definition.length < 40) continue;

    const distractors = pickDistractorTerms(kt.term, 3);
    if (distractors.length < 3) continue;

    const stem = maskedDef.includes('______')
      ? `Fill in the blank based on "${kt.sourceLabel}": "${maskedDef}"`
      : `Which concept from "${kt.sourceLabel}" matches this description: "${kt.definition}"`;

    if (seenQuestions.has(stem)) continue;
    seenQuestions.add(stem);

    const rawOptions = [kt.term, ...distractors];
    const options = deterministicShuffle(rawOptions, `${stem}:opts`);
    const correctIndex = options.indexOf(kt.term);

    questions.push({
      id: `q-${questions.length + 1}`,
      question: stem,
      options,
      correctIndex,
      explanation: `${kt.term}: ${kt.definition} (Source: ${kt.sourceLabel})`,
      sourceLabel: kt.sourceLabel,
    });
  }

  // Type B: Section comprehension MCQs using other sections' takeaways as distractors
  const sectionTakeaways = (notes.sections || []).map((s) => ({
    heading: s.heading,
    sourceLabel: s.sourceLabel,
    takeaway: s.keyTakeaway || s.summary,
  }));

  for (const sec of sectionTakeaways) {
    if (questions.length >= count) break;
    const otherTakeaways = sectionTakeaways
      .filter((o) => o.heading !== sec.heading && o.takeaway !== sec.takeaway)
      .map((o) => o.takeaway);

    if (otherTakeaways.length < 2) continue;
    const distractors = deterministicShuffle(otherTakeaways, `${sec.heading}:dist`).slice(0, 3);
    while (distractors.length < 3) {
      distractors.push('None of the principles described in the source material apply to this section.');
    }

    const stem = `Which statement accurately reflects a key takeaway from "${sec.heading}"?`;
    if (seenQuestions.has(stem)) continue;
    seenQuestions.add(stem);

    const options = deterministicShuffle([sec.takeaway, ...distractors], `${stem}:opts`);
    const correctIndex = options.indexOf(sec.takeaway);

    questions.push({
      id: `q-${questions.length + 1}`,
      question: stem,
      options,
      correctIndex,
      explanation: `In "${sec.heading}" (${sec.sourceLabel}), the core takeaway is: ${sec.takeaway}`,
      sourceLabel: sec.sourceLabel,
    });
  }

  // Type C: Definition match reverse (Term -> correct definition vs other terms' definitions)
  for (const kt of keyTerms) {
    if (questions.length >= count) break;
    const otherDefs = keyTerms
      .filter((o) => o.term !== kt.term)
      .map((o) => redactTerm(o.definition, o.term));
    if (otherDefs.length < 3) continue;

    const stem = `Which description accurately explains "${kt.term}"?`;
    if (seenQuestions.has(stem)) continue;
    seenQuestions.add(stem);

    const distractors = deterministicShuffle(otherDefs, `${kt.term}:rev`).slice(0, 3);
    const correctText = kt.definition;
    const options = deterministicShuffle([correctText, ...distractors], `${stem}:opts`);
    const correctIndex = options.indexOf(correctText);

    questions.push({
      id: `q-${questions.length + 1}`,
      question: stem,
      options,
      correctIndex,
      explanation: `${kt.term} is explained in "${kt.sourceLabel}": ${kt.definition}`,
      sourceLabel: kt.sourceLabel,
    });
  }

  return questions.slice(0, count);
}

export function generateClozeDrills(material, keyTerms = [], limit = 6) {
  const norm = normalizeMaterial(material);
  const drills = [];
  const seen = new Set();

  for (const kt of keyTerms) {
    if (drills.length >= limit) break;
    const masked = redactTerm(kt.definition, kt.term);
    if (!masked.includes('______')) continue;
    const cleanAnswer = kt.term.replace(/\s*\([^)]+\)/g, '').trim();
    if (!cleanAnswer || seen.has(cleanAnswer.toLowerCase())) continue;
    seen.add(cleanAnswer.toLowerCase());
    drills.push({
      id: `cloze-${drills.length + 1}`,
      prompt: masked,
      answer: cleanAnswer,
      fullTerm: kt.term,
      hint: `${cleanAnswer.charAt(0).toUpperCase()}... (${cleanAnswer.length} chars, from ${kt.sourceLabel})`,
      sourceLabel: kt.sourceLabel,
    });
  }

  return drills;
}

export function analyzeStudyMaterial(material, notes) {
  const norm = normalizeMaterial(material);
  const allSentences = norm.sections.flatMap((sec) =>
    splitSentences(sec.text).map((text) => ({ text, label: sec.label }))
  );

  const avgWordsPerSentence =
    allSentences.length > 0
      ? Math.round(
          (allSentences.reduce((sum, s) => sum + s.text.split(/\s+/).length, 0) / allSentences.length) *
            10
        ) / 10
      : 16;

  const uniqueTokens = new Set(tokenize(norm.text));
  const lexicalDensity = norm.wordCount > 0 ? Math.min(1, uniqueTokens.size / Math.max(1, norm.wordCount * 0.55)) : 0.5;
  const complexityScore = Math.max(
    25,
    Math.min(96, Math.round(avgWordsPerSentence * 2.1 + lexicalDensity * 38))
  );
  const readabilityLabel =
    complexityScore >= 72
      ? 'Advanced Academic'
      : complexityScore >= 52
        ? 'Intermediate University'
        : 'Foundational';

  // Extract equations, quantitative rules & symbolic formulas cleanly without surrounding prose
  const formulas = [];
  const seenFormulas = new Set();
  const formulaPatterns = [
    /\b[A-Za-z][A-Za-z0-9_]*\([^()]{1,12}\)\s*=\s*(?:[A-Za-z0-9_]+\([^()]{1,20}\)|[A-Za-z0-9_+\-*/^().\s]{1,24}?)(?=\s+(?:and|or|is|are|for|in|with|where|which|that|because|when|so)\b|[.,;]|$)/g,
    /\b[A-Z][A-Za-z0-9]{0,12}\s*=\s*[A-Za-z0-9+\-*/()\s]{2,28}?(?=\s*\(|\s+(?:and|or|is|are|for|in|with|where|which|that|because|when|so)\b|[.,;]|$)/g,
    /\b[A-Z0-9]+(?:\s*\+\s*\d*\s*[A-Z0-9]+)+\s*->\s*[A-Z0-9\s+]+?(?=\s+(?:plus|and)\b|[.,;]|$)/g,
    /\b\d+\s*\/\s*\([^)]{3,20}\)/g,
    /\b\d+(?:\.\d+)?\s*(?:percent|%|ATP|NADH|FADH2)\b/gi,
  ];

  for (const item of allSentences) {
    if (formulas.length >= 6) break;
    for (const pat of formulaPatterns) {
      pat.lastIndex = 0;
      let m;
      while ((m = pat.exec(item.text)) !== null) {
        if (formulas.length >= 6) break;
        const expr = m[0].replace(/\s+/g, ' ').trim();
        if (expr.length >= 4 && !seenFormulas.has(expr.toLowerCase())) {
          seenFormulas.add(expr.toLowerCase());
          formulas.push({
            expression: expr,
            context: item.text,
            sourceLabel: item.label,
          });
        }
      }
    }
  }

  // Extract exam pitfalls / contrast caveats
  const trapCueRe =
    /\b(without|however|by contrast|whereas|conversely|too large|overly small|overfitting|halts|saturation|mistake|unlike|instead|crowding-out|scarce|attempts? to)\b/i;
  const examTraps = [];
  for (const item of allSentences) {
    if (examTraps.length >= 4) break;
    if (trapCueRe.test(item.text)) {
      const titleMatch = notes.keyTerms?.find((k) =>
        item.text.toLowerCase().includes(k.term.replace(/\s*\([^)]+\)/g, '').toLowerCase())
      );
      examTraps.push({
        title: titleMatch ? `Pitfall: ${titleMatch.term}` : `Watch Out (${item.label})`,
        detail: item.text,
        sourceLabel: item.label,
      });
    }
  }

  const focusMinutes = Math.max(10, Math.min(90, Math.round(norm.wordCount / 35)));
  const pomodoroBlocks = Math.max(1, Math.ceil(focusMinutes / 25));

  const studyPlan = [
    {
      phase: 'Day 1 • First Pass & Mapping',
      duration: `${focusMinutes} min`,
      tasks: [
        `Read the TL;DR and trace the ${notes.sections?.length || 1} branches in the Visual Concept Map.`,
        `Review ${notes.keyTerms?.length || 0} glossary concepts and test deep-dive explanations on unfamiliar terms.`,
      ],
    },
    {
      phase: 'Day 3 • Active Recall Sprint',
      duration: `${Math.max(10, Math.round(focusMinutes * 0.7))} min`,
      tasks: [
        `Drill all flashcards in Needs Review mode + complete the Cloze Fill-in-the-Blank recall test.`,
        `Check off every item in the Active Recall Checklist without peeking at section summaries.`,
      ],
    },
    {
      phase: 'Day 7 • Exam Simulation',
      duration: `${Math.max(10, Math.round(focusMinutes * 0.6))} min`,
      tasks: [
        `Switch MCQ Quiz to Exam Mode (8–10 questions) and target >= 85% before checking answers.`,
        `Ask the AI Study Tutor to quiz you on high-yield pitfalls from ${notes.sections?.[0]?.heading || 'the material'}.`,
      ],
    },
  ];

  return {
    readabilityLabel,
    avgWordsPerSentence,
    complexityScore,
    focusMinutes,
    pomodoroBlocks,
    uniqueConceptCount: notes.keyTerms?.length || 0,
    formulas,
    examTraps,
    studyPlan,
  };
}

export function explainTermDeepDive({ term, material }) {
  const norm = normalizeMaterial(material);
  const queryTerm = String(term || '').trim();
  if (!queryTerm) {
    throw new Error('Term is required for deep-dive explanation.');
  }

  const baseTerm = queryTerm.replace(/\s*\([^)]+\)/g, '').trim();
  const notes = generateLocalNotes(norm, 'standard');
  const escaped = baseTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matchRe = new RegExp(`\\b${escaped}\\b`, 'i');

  const matchingCitations = [];
  for (const sec of norm.sections) {
    for (const sent of splitSentences(sec.text)) {
      if (matchRe.test(sent)) {
        matchingCitations.push({ label: sec.label, snippet: sent });
      }
    }
  }

  const glossaryEntry = notes.keyTerms.find(
    (k) => k.term.toLowerCase() === queryTerm.toLowerCase() || k.term.toLowerCase().includes(baseTerm.toLowerCase())
  );

  const primaryDefinition =
    glossaryEntry?.definition ||
    matchingCitations[0]?.snippet ||
    `${queryTerm} is a core concept covered in ${norm.title}.`;

  const relatedTerms = notes.keyTerms
    .filter((k) => k.term.toLowerCase() !== queryTerm.toLowerCase())
    .filter((k) =>
      matchingCitations.some((c) =>
        c.snippet.toLowerCase().includes(k.term.replace(/\s*\([^)]+\)/g, '').toLowerCase())
      )
    )
    .map((k) => k.term)
    .slice(0, 4);

  const finalRelated =
    relatedTerms.length > 0
      ? relatedTerms
      : notes.keyTerms
          .filter((k) => k.term.toLowerCase() !== queryTerm.toLowerCase())
          .slice(0, 3)
          .map((k) => k.term);

  const examConnection =
    matchingCitations.find((c) => CAUSAL_CUES_RE.test(c.snippet))?.snippet ||
    `Expect exam questions testing what ${baseTerm} causes, requires, or contrasts with inside ${matchingCitations[0]?.label || norm.title}.`;

  return {
    term: queryTerm,
    definition: primaryDefinition,
    plainAnalogy: `Think of ${baseTerm} as a key building block within "${matchingCitations[0]?.label || norm.title}" that connects the surrounding mechanism directly to the section's outcome.`,
    examConnection,
    relatedTerms: finalRelated,
    citations: matchingCitations.slice(0, 3),
    engineUsed: 'local',
  };
}

export function generateStudyPackLocal(material, options = {}) {
  const difficulty = options.difficulty || 'standard';
  const flashcardCount = options.flashcardCount || 8;
  const quizCount = options.quizCount || 6;

  const norm = normalizeMaterial(material);
  const notes = generateLocalNotes(norm, difficulty);
  const flashcards = generateFlashcards(norm, notes, flashcardCount);
  const quiz = generateQuiz(norm, notes, quizCount);
  const analytics = analyzeStudyMaterial(norm, notes);
  const clozeDrills = generateClozeDrills(norm, notes.keyTerms, 6);

  return {
    notes,
    flashcards,
    quiz,
    analytics,
    clozeDrills,
    engineUsed: 'local',
    modelUsed: 'StudyPulse Local Synthesizer v2',
    fallbackReason: null,
  };
}

export function answerStudyQuestion({ question, material, history = [] }) {
  const norm = normalizeMaterial(material);
  const query = String(question || '').trim();
  if (!query) {
    throw new Error('Please ask a question about your study material.');
  }

  const notes = generateLocalNotes(norm, 'standard');
  const qLower = query.toLowerCase();

  const isSummaryIntent = /\b(summar(y|ize)|tldr|tl;dr|overview|main points|key points|what is this about)\b/i.test(qLower);
  const isEli5Intent = /\b(eli5|simple|simply|beginner|explain like|plain english)\b/i.test(qLower);
  const isExamIntent = /\b(exam|test me|practice question|quiz me|likely question)\b/i.test(qLower);

  const queryTokens = Array.from(new Set(tokenize(query)));

  // Score every section using BM25-inspired term overlap + key term boosts
  const numDocs = Math.max(1, norm.sections.length);
  const dfMap = new Map();
  const secTokens = norm.sections.map((sec) => {
    const toks = tokenize(`${sec.label} ${sec.text}`);
    const unique = new Set(toks);
    for (const t of unique) dfMap.set(t, (dfMap.get(t) || 0) + 1);
    return { sec, toks, unique };
  });
  const avgLen = secTokens.reduce((acc, s) => acc + s.toks.length, 0) / numDocs || 1;

  const scoredSections = secTokens.map(({ sec, toks }) => {
    let bm25 = 0;
    let overlapCount = 0;
    const k1 = 1.4;
    const b = 0.75;

    for (const qt of queryTokens) {
      const tf = toks.filter((t) => t === qt).length;
      if (tf > 0) {
        overlapCount += 1;
        const df = dfMap.get(qt) || 1;
        const idf = Math.log(1 + (numDocs - df + 0.5) / (df + 0.5));
        bm25 += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * toks.length) / avgLen)));
      }
    }

    // Substring match for short acronyms or hyphenated words
    for (const word of query.split(/\s+/)) {
      const cleanW = word.replace(/[^a-zA-Z0-9-]/g, '');
      if (cleanW.length >= 2 && new RegExp(`\\b${cleanW.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(sec.text)) {
        if (!STOPWORDS.has(cleanW.toLowerCase())) {
          bm25 += 0.6;
          overlapCount += 0.5;
        }
      }
    }

    return { sec, bm25, overlapCount };
  });

  scoredSections.sort((a, b) => b.bm25 - a.bm25);
  const topOverlap = scoredSections[0]?.overlapCount || 0;

  // Off-topic refusal guard
  if (topOverlap === 0 && !isSummaryIntent && !isEli5Intent && !isExamIntent) {
    const coveredTopics = norm.sections.slice(0, 4).map((s) => `**${s.label}**`).join(', ');
    return {
      answer:
        `I could not find information about **"${query}"** in your loaded study material (**${norm.title}**).\n\n` +
        `This source focuses on: ${coveredTopics}.\n\n` +
        `- Try asking a question using concepts from the uploaded source, or switch to **AI Engine Settings** to explore related topics.`,
      citations: [],
      followUpSuggestions: notes.keyTerms.slice(0, 3).map((k) => `Explain ${k.term} from this material`),
      engineUsed: 'local',
      modelUsed: 'StudyPulse Local Grounded QA',
    };
  }

  const topSections =
    topOverlap > 0 ? scoredSections.filter((s) => s.bm25 > 0).slice(0, 3) : scoredSections.slice(0, 3);

  const citations = topSections.map(({ sec }) => {
    const sents = splitSentences(sec.text);
    const bestSent =
      sents
        .map((s) => ({
          s,
          hits: queryTokens.filter((qt) => s.toLowerCase().includes(qt)).length,
        }))
        .sort((a, b) => b.hits - a.hits)[0]?.s || sec.text.slice(0, 180);
    return {
      label: sec.label,
      snippet: bestSent,
    };
  });

  let answer = '';
  if (isSummaryIntent) {
    answer = `**Overview of ${norm.title}**\n\n${notes.tldr}\n\n**Key Sections Covered:**\n` +
      notes.sections.slice(0, 5).map((s) => `- **${s.heading}**: ${s.keyTakeaway}`).join('\n');
  } else if (isExamIntent) {
    const sampleQ = notes.quickReviewChecklist.slice(0, 3);
    answer = `**Exam Practice Prompts from ${norm.title}**\n\nHere are high-yield questions grounded in your material:\n` +
      sampleQ.map((q) => `- ${q}`).join('\n');
  } else {
    const leadLine = isEli5Intent
      ? `**Simple Explanation (Grounded in ${norm.title})**\n\n`
      : `**Answer from ${norm.title}**\n\n`;

    const bodyBullets = citations
      .map((c) => `- **${c.label}**: ${c.snippet}`)
      .join('\n');

    const matchedTerms = notes.keyTerms
      .filter((kt) =>
        queryTokens.some((qt) => kt.term.toLowerCase().includes(qt) || kt.definition.toLowerCase().includes(qt))
      )
      .slice(0, 2);

    const termNote =
      matchedTerms.length > 0
        ? `\n\n**Related Key Concept${matchedTerms.length > 1 ? 's' : ''}:**\n` +
          matchedTerms.map((t) => `- **${t.term}**: ${t.definition}`).join('\n')
        : '';

    answer = `${leadLine}${bodyBullets}${termNote}`;
  }

  const followUpSuggestions = [
    ...notes.keyTerms
      .filter((kt) => !qLower.includes(kt.term.toLowerCase()))
      .slice(0, 2)
      .map((kt) => `How does ${kt.term} work?`),
    notes.sections[0] ? `What are likely exam questions on ${notes.sections[0].heading}?` : 'Summarize the main takeaways',
  ].slice(0, 3);

  return {
    answer,
    citations,
    followUpSuggestions,
    engineUsed: 'local',
    modelUsed: 'StudyPulse Local Grounded QA',
  };
}
