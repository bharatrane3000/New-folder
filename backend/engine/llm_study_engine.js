/**
 * Optional Google Gemini (up to 400k chars) & OpenAI-compatible / Ollama study engine
 * with strict JSON normalization and automatic fallback to the offline Local Study Synthesizer.
 */

import {
  analyzeStudyMaterial,
  answerStudyQuestion,
  explainTermDeepDive,
  generateClozeDrills,
  generateFlashcards,
  generateQuiz,
  generateStudyDiagram,
  generateStudyPackLocal,
  normalizeMaterial,
  sanitizeMermaidLabel,
} from './local_study_engine.js';

const GEMINI_MAX_CHARS = 400000;
const OPENAI_MAX_CHARS = 100000;

export function resolveAiConfiguration(requestAiConfig = {}) {
  const reqProvider = String(requestAiConfig?.provider || '').toLowerCase().trim();
  const envGeminiKey = process.env.GEMINI_API_KEY || '';
  const envOpenAiKey = process.env.OPENAI_API_KEY || '';
  const envOpenAiBase = process.env.OPENAI_BASE_URL || '';

  let provider = reqProvider || 'auto';
  if (provider === 'auto') {
    if (requestAiConfig?.geminiApiKey || envGeminiKey) provider = 'gemini';
    else if (requestAiConfig?.openaiApiKey || requestAiConfig?.openaiBaseUrl || envOpenAiKey || envOpenAiBase) {
      provider = 'openai';
    } else {
      provider = 'local';
    }
  }

  return {
    provider,
    geminiApiKey: requestAiConfig?.geminiApiKey || envGeminiKey,
    geminiModel: requestAiConfig?.geminiModel || process.env.GEMINI_MODEL || 'gemini-2.5-flash',
    openaiApiKey: requestAiConfig?.openaiApiKey || envOpenAiKey,
    openaiBaseUrl: (
      requestAiConfig?.openaiBaseUrl ||
      envOpenAiBase ||
      'https://api.openai.com/v1'
    ).replace(/\/+$/, ''),
    openaiModel: requestAiConfig?.openaiModel || process.env.OPENAI_MODEL || 'gpt-4o-mini',
  };
}

export function getProviderCapabilities() {
  return {
    localAvailable: true,
    envGeminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    envOpenAiConfigured: Boolean(process.env.OPENAI_API_KEY || process.env.OPENAI_BASE_URL),
    defaultGeminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
    defaultOpenAiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    geminiContextLimitChars: GEMINI_MAX_CHARS,
    openaiContextLimitChars: OPENAI_MAX_CHARS,
  };
}

function buildSourceExcerpt(material, maxChars) {
  const full = material.sections.map((s) => `[${s.label}]\n${s.text}`).join('\n\n');
  if (full.length <= maxChars) return full;
  return `${full.slice(0, maxChars - 120)}\n\n[Truncated at ${maxChars} characters for context window]`;
}

function stripJsonFence(rawText) {
  const trimmed = String(rawText || '').trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return (fenced ? fenced[1] : trimmed).trim();
}

function normalizeLlmStudyResponse(rawParsed, normMaterial, difficulty, flashcardCount, quizCount) {
  const localBaseline = generateStudyPackLocal(normMaterial, {
    difficulty,
    flashcardCount,
    quizCount,
  });

  const rawNotes = rawParsed?.notes || rawParsed || {};
  const title = String(rawNotes.title || normMaterial.title).trim();
  const tldr = String(rawNotes.tldr || localBaseline.notes.tldr).trim();

  const keyTerms = Array.isArray(rawNotes.keyTerms) && rawNotes.keyTerms.length >= 2
    ? rawNotes.keyTerms
        .filter((k) => k && k.term && k.definition)
        .map((k) => ({
          term: String(k.term).trim(),
          definition: String(k.definition).trim(),
          sourceLabel: String(k.sourceLabel || normMaterial.sections[0]?.label || 'Source').trim(),
        }))
    : localBaseline.notes.keyTerms;

  const sections = Array.isArray(rawNotes.sections) && rawNotes.sections.length >= 1
    ? rawNotes.sections.map((s, idx) => ({
        id: `sec-${idx + 1}`,
        heading: String(s.heading || `Topic ${idx + 1}`).trim(),
        sourceLabel: String(s.sourceLabel || normMaterial.sections[idx]?.label || 'Source').trim(),
        summary: String(s.summary || '').trim(),
        bulletPoints: Array.isArray(s.bulletPoints)
          ? s.bulletPoints.map((b) => String(b).trim()).filter(Boolean)
          : [],
        keyTakeaway: String(s.keyTakeaway || s.summary || '').trim(),
      }))
    : localBaseline.notes.sections;

  // Ensure Mermaid diagram uses sanitized labels and valid header
  let diagram = typeof rawNotes.diagram === 'string' ? rawNotes.diagram.trim() : '';
  if (!/^flowchart\s+(TD|LR)/i.test(diagram) || diagram.length < 25) {
    diagram = generateStudyDiagram(title, sections, keyTerms);
  } else {
    diagram = diagram
      .split('\n')
      .map((line) =>
        line.replace(/\["([^"]*)"\]/g, (_, lbl) => `["${sanitizeMermaidLabel(lbl, 38)}"]`)
      )
      .join('\n');
  }

  const checklist =
    Array.isArray(rawNotes.quickReviewChecklist) && rawNotes.quickReviewChecklist.length > 0
      ? rawNotes.quickReviewChecklist.map((c) => String(c).trim()).filter(Boolean)
      : localBaseline.notes.quickReviewChecklist;

  const notes = {
    title,
    difficulty,
    tldr,
    estimatedReadMinutes: Math.max(1, Math.round(normMaterial.wordCount / 180)),
    wordCount: normMaterial.wordCount,
    diagram,
    keyTerms,
    sections,
    quickReviewChecklist: checklist,
  };

  let flashcards = Array.isArray(rawParsed?.flashcards)
    ? rawParsed.flashcards
        .filter((f) => f && f.front && f.back)
        .map((f, idx) => ({
          id: `fc-${idx + 1}`,
          category: String(f.category || 'Concept').trim(),
          front: String(f.front).trim(),
          back: String(f.back).trim(),
          hint: String(f.hint || '').trim(),
          sourceLabel: String(f.sourceLabel || normMaterial.sections[0]?.label || 'Source').trim(),
        }))
    : [];

  if (flashcards.length < 3) {
    flashcards = generateFlashcards(normMaterial, notes, flashcardCount);
  }

  let quiz = Array.isArray(rawParsed?.quiz)
    ? rawParsed.quiz
        .filter(
          (q) =>
            q &&
            q.question &&
            Array.isArray(q.options) &&
            q.options.length === 4 &&
            Number.isInteger(Number(q.correctIndex))
        )
        .map((q, idx) => {
          const ci = Number(q.correctIndex);
          return {
            id: `q-${idx + 1}`,
            question: String(q.question).trim(),
            options: q.options.map((o) => String(o).trim()),
            correctIndex: ci >= 0 && ci < 4 ? ci : 0,
            explanation: String(q.explanation || '').trim(),
            sourceLabel: String(q.sourceLabel || normMaterial.sections[0]?.label || 'Source').trim(),
          };
        })
    : [];

  if (quiz.length < 2) {
    quiz = generateQuiz(normMaterial, notes, quizCount);
  }

  const analytics = analyzeStudyMaterial(normMaterial, notes);
  const clozeDrills = generateClozeDrills(normMaterial, notes.keyTerms, 6);

  return { notes, flashcards, quiz, analytics, clozeDrills };
}

async function callGeminiJson(prompt, { apiKey, model, timeoutMs = 45000 }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.25,
          responseMimeType: 'application/json',
        },
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data?.error?.message || `Gemini API returned HTTP ${resp.status}`);
    }
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('Gemini returned an empty response.');
    return JSON.parse(stripJsonFence(text));
  } finally {
    clearTimeout(timer);
  }
}

async function callOpenAiJson(systemPrompt, userPrompt, { apiKey, baseUrl, model, timeoutMs = 45000 }) {
  const endpoint = `${baseUrl}/chat/completions`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0.25,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data?.error?.message || `OpenAI-compatible API returned HTTP ${resp.status}`);
    }
    const content = data?.choices?.[0]?.message?.content;
    if (!content) throw new Error('OpenAI-compatible endpoint returned an empty response.');
    return JSON.parse(stripJsonFence(content));
  } finally {
    clearTimeout(timer);
  }
}

export async function generateStudyPackWithFallback(material, options = {}) {
  const difficulty = ['simple', 'standard', 'deep'].includes(options.difficulty)
    ? options.difficulty
    : 'standard';
  const flashcardCount = Math.max(4, Math.min(20, Number(options.flashcardCount) || 8));
  const quizCount = Math.max(2, Math.min(12, Number(options.quizCount) || 6));

  const norm = normalizeMaterial(material);
  const cfg = resolveAiConfiguration(options.aiConfig);

  if (cfg.provider === 'local') {
    return generateStudyPackLocal(norm, { difficulty, flashcardCount, quizCount });
  }

  const systemInstruction = `You are StudyPulse AI, an expert academic tutor. Generate ONLY valid JSON strictly grounded in the provided source material. Do not fabricate facts outside the source.`;

  const maxChars = cfg.provider === 'gemini' ? GEMINI_MAX_CHARS : OPENAI_MAX_CHARS;
  const sourceExcerpt = buildSourceExcerpt(norm, maxChars);

  const userPrompt = `Transform the following study material titled "${norm.title}" into structured study materials at difficulty="${difficulty}" ("simple" = accessible plain language, "standard" = balanced academic clarity, "deep" = thorough graduate-level detail).

Return ONLY JSON matching this exact shape:
{
  "notes": {
    "title": "${norm.title}",
    "tldr": "2-3 sentence executive summary",
    "diagram": "flowchart TD\\n  root([\\"Title\\"]) --> S1[\\"Section\\"]",
    "keyTerms": [{ "term": "string", "definition": "string", "sourceLabel": "exact section label" }],
    "sections": [{ "heading": "string", "sourceLabel": "exact section label", "summary": "string", "bulletPoints": ["string"], "keyTakeaway": "string" }],
    "quickReviewChecklist": ["string"]
  },
  "flashcards": [
    { "category": "Definition|Mechanism|Comparison|Active Recall", "front": "string", "back": "string", "hint": "string", "sourceLabel": "exact section label" }
  ],
  "quiz": [
    { "question": "string", "options": ["A", "B", "C", "D"], "correctIndex": 0, "explanation": "string with source label", "sourceLabel": "exact section label" }
  ]
}

Requirements:
- Generate ${flashcardCount} flashcards and ${quizCount} 4-option MCQ questions.
- Every MCQ must have exactly 4 distinct options and correctIndex between 0 and 3.
- Cite exact section labels from the material (like "[00:45]" or "[Page 2]").

SOURCE MATERIAL:
${sourceExcerpt}`;

  try {
    if (cfg.provider === 'gemini') {
      if (!cfg.geminiApiKey) {
        throw new Error('No Gemini API key configured; falling back to local offline synthesizer.');
      }
      const parsed = await callGeminiJson(`${systemInstruction}\n\n${userPrompt}`, {
        apiKey: cfg.geminiApiKey,
        model: cfg.geminiModel,
      });
      const normalized = normalizeLlmStudyResponse(parsed, norm, difficulty, flashcardCount, quizCount);
      return {
        ...normalized,
        engineUsed: 'gemini',
        modelUsed: cfg.geminiModel,
        fallbackReason: null,
      };
    }

    if (cfg.provider === 'openai') {
      const isLocalOllama = /localhost|127\.0\.0\.1/i.test(cfg.openaiBaseUrl);
      if (!cfg.openaiApiKey && !isLocalOllama) {
        throw new Error('No OpenAI API key configured; falling back to local offline synthesizer.');
      }
      const parsed = await callOpenAiJson(systemInstruction, userPrompt, {
        apiKey: cfg.openaiApiKey,
        baseUrl: cfg.openaiBaseUrl,
        model: cfg.openaiModel,
      });
      const normalized = normalizeLlmStudyResponse(parsed, norm, difficulty, flashcardCount, quizCount);
      return {
        ...normalized,
        engineUsed: 'openai',
        modelUsed: cfg.openaiModel,
        fallbackReason: null,
      };
    }
  } catch (err) {
    const localResult = generateStudyPackLocal(norm, { difficulty, flashcardCount, quizCount });
    return {
      ...localResult,
      fallbackReason: err?.message || 'External AI provider unavailable; used offline StudyPulse engine.',
    };
  }

  return generateStudyPackLocal(norm, { difficulty, flashcardCount, quizCount });
}

export async function generateStudyChatWithFallback({ question, material, history = [], aiConfig = {} }) {
  const norm = normalizeMaterial(material);
  const cfg = resolveAiConfiguration(aiConfig);

  if (cfg.provider === 'local') {
    return { ...answerStudyQuestion({ question, material: norm, history }), fallbackReason: null };
  }

  const maxChars = cfg.provider === 'gemini' ? GEMINI_MAX_CHARS : OPENAI_MAX_CHARS;
  const sourceExcerpt = buildSourceExcerpt(norm, maxChars);
  const recentHistory = Array.isArray(history)
    ? history
        .slice(-6)
        .map((m) => `${m.role === 'user' ? 'Student' : 'Tutor'}: ${m.content}`)
        .join('\n')
    : '';

  const systemInstruction = `You are StudyPulse AI Tutor. Answer ONLY using facts from the provided study material. If the question is outside the material, clearly state that it is not covered in the loaded source. Return valid JSON only.`;

  const userPrompt = `Answer the student's question using ONLY the source material below.
Return ONLY JSON:
{
  "answer": "clear markdown answer using **bold** and - bullets (no raw HTML)",
  "citations": [{ "label": "exact section label from source", "snippet": "short supporting quote or summary" }],
  "followUpSuggestions": ["question 1", "question 2", "question 3"]
}

Recent conversation:
${recentHistory || '(none)'}

Student question: ${question}

SOURCE MATERIAL:
${sourceExcerpt}`;

  try {
    let parsed;
    let modelUsed;
    if (cfg.provider === 'gemini') {
      if (!cfg.geminiApiKey) throw new Error('Gemini API key missing.');
      parsed = await callGeminiJson(`${systemInstruction}\n\n${userPrompt}`, {
        apiKey: cfg.geminiApiKey,
        model: cfg.geminiModel,
        timeoutMs: 30000,
      });
      modelUsed = cfg.geminiModel;
    } else if (cfg.provider === 'openai') {
      const isLocalOllama = /localhost|127\.0\.0\.1/i.test(cfg.openaiBaseUrl);
      if (!cfg.openaiApiKey && !isLocalOllama) throw new Error('OpenAI API key missing.');
      parsed = await callOpenAiJson(systemInstruction, userPrompt, {
        apiKey: cfg.openaiApiKey,
        baseUrl: cfg.openaiBaseUrl,
        model: cfg.openaiModel,
        timeoutMs: 30000,
      });
      modelUsed = cfg.openaiModel;
    }

    if (parsed && parsed.answer) {
      return {
        answer: String(parsed.answer).trim(),
        citations: Array.isArray(parsed.citations)
          ? parsed.citations
              .filter((c) => c && c.label)
              .map((c) => ({
                label: String(c.label).trim(),
                snippet: String(c.snippet || '').trim(),
              }))
          : [],
        followUpSuggestions: Array.isArray(parsed.followUpSuggestions)
          ? parsed.followUpSuggestions.map((s) => String(s).trim()).filter(Boolean).slice(0, 3)
          : [],
        engineUsed: cfg.provider,
        modelUsed,
        fallbackReason: null,
      };
    }
    throw new Error('Incomplete chat JSON from AI provider.');
  } catch (err) {
    const localAns = answerStudyQuestion({ question, material: norm, history });
    return {
      ...localAns,
      fallbackReason: err?.message || 'External AI tutor unavailable; answered via local grounded QA.',
    };
  }
}

export async function explainTermWithFallback({ term, material, aiConfig = {} }) {
  const norm = normalizeMaterial(material);
  const cfg = resolveAiConfiguration(aiConfig);
  const localInsight = explainTermDeepDive({ term, material: norm });

  if (cfg.provider === 'local') {
    return localInsight;
  }

  const maxChars = cfg.provider === 'gemini' ? GEMINI_MAX_CHARS : OPENAI_MAX_CHARS;
  const sourceExcerpt = buildSourceExcerpt(norm, Math.min(maxChars, 60000));
  const systemInstruction =
    'You are StudyPulse AI Tutor. Explain the requested concept strictly from the provided source material. Return ONLY JSON.';
  const userPrompt = `Explain "${term}" using ONLY the material below. Return JSON:
{
  "definition": "clear grounded definition",
  "plainAnalogy": "relatable intuition or analogy",
  "examConnection": "how this is commonly tested or contrasted in exams",
  "relatedTerms": ["term1", "term2"]
}

MATERIAL:
${sourceExcerpt}`;

  try {
    let parsed = null;
    if (cfg.provider === 'gemini' && cfg.geminiApiKey) {
      parsed = await callGeminiJson(`${systemInstruction}\n\n${userPrompt}`, {
        apiKey: cfg.geminiApiKey,
        model: cfg.geminiModel,
        timeoutMs: 25000,
      });
    } else if (cfg.provider === 'openai' && (cfg.openaiApiKey || /localhost|127\.0\.0\.1/i.test(cfg.openaiBaseUrl))) {
      parsed = await callOpenAiJson(systemInstruction, userPrompt, {
        apiKey: cfg.openaiApiKey,
        baseUrl: cfg.openaiBaseUrl,
        model: cfg.openaiModel,
        timeoutMs: 25000,
      });
    }
    if (parsed && parsed.definition) {
      return {
        ...localInsight,
        definition: String(parsed.definition).trim(),
        plainAnalogy: String(parsed.plainAnalogy || localInsight.plainAnalogy).trim(),
        examConnection: String(parsed.examConnection || localInsight.examConnection).trim(),
        relatedTerms: Array.isArray(parsed.relatedTerms) && parsed.relatedTerms.length
          ? parsed.relatedTerms.map((t) => String(t).trim()).slice(0, 4)
          : localInsight.relatedTerms,
        engineUsed: cfg.provider,
      };
    }
  } catch {
    // Seamless offline fallback
  }
  return localInsight;
}
