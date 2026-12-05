import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { generateStudyPackWithFallback } from '../engine/llm_study_engine.js';
import { extractDocumentJs } from '../engine/js_document_extractor.js';
import { exportDocxJs, exportPdfJs } from '../engine/js_notes_exporter.js';
import { extractVideoIdJs, groupCuesIntoSegmentsJs } from '../engine/js_youtube_extractor.js';
import {
  answerStudyQuestion,
  generateFlashcards,
  generateLocalNotes,
  generateQuiz,
  generateStudyDiagram,
  redactTerm,
  sanitizeMermaidLabel,
} from '../engine/local_study_engine.js';
import { STUDY_SAMPLES } from '../engine/samples.js';
import { createApp } from '../server.js';

const SAMPLE_MATERIAL = {
  id: 'test-mat-1',
  sourceType: 'text',
  title: STUDY_SAMPLES[0].title,
  sections: [
    {
      label: '00:00',
      text: 'Hey guys welcome back to my channel and please hit the bell and subscribe before we jump in! ReLU (Rectified Linear Unit) is defined as f(x) = max(0, x) and prevents the vanishing gradient problem in deep neural networks.',
    },
    {
      label: '00:45',
      text: 'Backpropagation is defined as the dynamic-programming algorithm that computes exact partial derivatives using the calculus chain rule. Cross-Entropy Loss quantifies classification errors logarithmically so confident mistakes receive large gradients.',
    },
    {
      label: '01:30',
      text: 'Dropout randomly zeroes hidden activations during training to reduce overfitting and improve generalization across unseen validation data. L2 weight decay penalizes large parameter magnitudes.',
    },
  ],
};

test('1. generateLocalNotes builds structured notes across depths and filters filler chatter', () => {
  const simple = generateLocalNotes(SAMPLE_MATERIAL, 'simple');
  const deep = generateLocalNotes(SAMPLE_MATERIAL, 'deep');

  assert.equal(simple.difficulty, 'simple');
  assert.equal(deep.difficulty, 'deep');
  assert.ok(simple.tldr.length > 30);
  assert.ok(simple.keyTerms.length >= 2);
  assert.ok(simple.sections.length === 3);
  assert.ok(simple.quickReviewChecklist.length >= 3);

  const combinedText = JSON.stringify(simple).toLowerCase();
  assert.ok(!combinedText.includes('hit the bell'));
  assert.ok(!combinedText.includes('welcome back to my channel'));
});

test('2. sanitizeMermaidLabel and generateStudyDiagram produce valid escaped Mermaid flowchart TD', () => {
  const sanitized = sanitizeMermaidLabel('Test "Node" [with] (brackets) {and} |pipes|; #1');
  assert.ok(!/["[\](){}|;#]/.test(sanitized));

  const notes = generateLocalNotes(SAMPLE_MATERIAL, 'standard');
  const diagram = generateStudyDiagram('Title "With" [Special] Chars', notes.sections, notes.keyTerms);
  assert.ok(diagram.startsWith('flowchart TD\n'));
  assert.ok(diagram.includes('root(["Title With Special Chars"])'));
  assert.ok(diagram.includes('root --> S1'));
});

test('3. generateFlashcards creates requested count with varied study categories', () => {
  const notes = generateLocalNotes(SAMPLE_MATERIAL, 'standard');
  const cards = generateFlashcards(SAMPLE_MATERIAL, notes, 6);

  assert.equal(cards.length, 6);
  for (const card of cards) {
    assert.ok(card.id && card.category && card.front && card.back && card.sourceLabel);
  }
  const categories = new Set(cards.map((c) => c.category));
  assert.ok(categories.size >= 2);
});

test('4. generateQuiz & redactTerm produce 4-option MCQs with redacted stems and valid answers', () => {
  const redacted = redactTerm('Backpropagation computes gradients via the chain rule.', 'Backpropagation');
  assert.ok(redacted.includes('______'));
  assert.ok(!redacted.toLowerCase().includes('backpropagation'));

  const notes = generateLocalNotes(SAMPLE_MATERIAL, 'standard');
  const quiz = generateQuiz(SAMPLE_MATERIAL, notes, 4);
  assert.equal(quiz.length, 4);

  for (const q of quiz) {
    assert.equal(q.options.length, 4);
    assert.equal(new Set(q.options).size, 4);
    assert.ok(Number.isInteger(q.correctIndex) && q.correctIndex >= 0 && q.correctIndex <= 3);
    assert.ok(q.explanation.length > 10);
    assert.ok(q.sourceLabel);
  }
});

test('5. answerStudyQuestion provides cited answers and refuses off-topic queries', () => {
  const grounded = answerStudyQuestion({
    question: 'How does Backpropagation compute derivatives?',
    material: SAMPLE_MATERIAL,
  });
  assert.ok(grounded.answer.toLowerCase().includes('chain rule') || grounded.answer.toLowerCase().includes('backpropagation'));
  assert.ok(grounded.citations.length >= 1);
  assert.ok(grounded.followUpSuggestions.length >= 1);

  const offTopic = answerStudyQuestion({
    question: 'What temperature bakes sourdough focaccia bread?',
    material: SAMPLE_MATERIAL,
  });
  assert.equal(offTopic.citations.length, 0);
  assert.ok(/could not find/i.test(offTopic.answer));
});

test('6. generateStudyPackWithFallback falls back cleanly to local engine when remote AI config fails', async () => {
  const result = await generateStudyPackWithFallback(SAMPLE_MATERIAL, {
    difficulty: 'standard',
    flashcardCount: 5,
    quizCount: 4,
    aiConfig: {
      provider: 'openai',
      openaiBaseUrl: 'http://127.0.0.1:1/v1',
      openaiApiKey: 'invalid-key',
      openaiModel: 'nonexistent-model',
    },
  });

  assert.equal(result.engineUsed, 'local');
  assert.ok(result.fallbackReason && result.fallbackReason.length > 0);
  assert.equal(result.flashcards.length, 5);
  assert.equal(result.quiz.length, 4);
});

test('7. Express API routes handle health, samples, text ingest validation, generation, and chat', async () => {
  const app = createApp();
  const server = app.listen(0);
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    const healthJson = await healthRes.json();
    assert.equal(healthRes.status, 200);
    assert.equal(healthJson.ok, true);
    assert.ok(healthJson.supportedFormats.includes('youtube'));

    const samplesRes = await fetch(`${baseUrl}/api/samples`);
    const samplesJson = await samplesRes.json();
    assert.equal(samplesJson.samples.length, 3);

    // Too-short text validation
    const shortRes = await fetch(`${baseUrl}/api/ingest/text`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Too Short', text: 'Short text' }),
    });
    assert.equal(shortRes.status, 400);

    // Valid text ingest -> generate -> chat
    const ingestRes = await fetch(`${baseUrl}/api/ingest/text`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: STUDY_SAMPLES[1].title,
        text: STUDY_SAMPLES[1].text,
      }),
    });
    const ingestJson = await ingestRes.json();
    assert.equal(ingestRes.status, 200);
    assert.ok(ingestJson.material.sections.length >= 4);

    const genRes = await fetch(`${baseUrl}/api/study/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        material: ingestJson.material,
        difficulty: 'standard',
        flashcardCount: 6,
        quizCount: 4,
      }),
    });
    const genJson = await genRes.json();
    assert.equal(genRes.status, 200);
    assert.equal(genJson.ok, true);
    assert.equal(genJson.flashcards.length, 6);
    assert.equal(genJson.quiz.length, 4);

    const chatRes = await fetch(`${baseUrl}/api/study/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: 'Where does Glycolysis happen and what is its net ATP gain?',
        material: ingestJson.material,
      }),
    });
    const chatJson = await chatRes.json();
    assert.equal(chatRes.status, 200);
    assert.ok(chatJson.citations.length >= 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('8. Express /api/ingest/upload and /api/study/export roundtrip DOCX and PDF with temp cleanup', async () => {
  const app = createApp();
  const server = app.listen(0);
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const tmpUploadDir = path.join(os.tmpdir(), 'studypulse-uploads');

  try {
    const beforeFiles = fs.existsSync(tmpUploadDir) ? fs.readdirSync(tmpUploadDir).length : 0;

    const mdContent = `# Quantum Tunneling\n\nQuantum tunneling is a phenomenon where particles pass through a potential energy barrier taller than their kinetic energy.\n\n## Applications\nScanning tunneling microscopes and flash memory transistors rely directly on quantum tunneling.`;
    const form = new FormData();
    form.append('file', new Blob([mdContent], { type: 'text/markdown' }), 'quantum.md');

    const uploadRes = await fetch(`${baseUrl}/api/ingest/upload`, {
      method: 'POST',
      body: form,
    });
    const uploadJson = await uploadRes.json();
    assert.equal(uploadRes.status, 200);
    assert.equal(uploadJson.material.sourceType, 'md');
    assert.ok(uploadJson.material.sections.length >= 2);

    // Give async unlink a moment to settle and confirm temp file was cleaned up
    await new Promise((r) => setTimeout(r, 150));
    const afterFiles = fs.existsSync(tmpUploadDir) ? fs.readdirSync(tmpUploadDir).length : 0;
    assert.equal(afterFiles, beforeFiles);

    // Generate pack then export DOCX and PDF
    const genRes = await fetch(`${baseUrl}/api/study/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ material: uploadJson.material, flashcardCount: 4, quizCount: 2 }),
    });
    const genJson = await genRes.json();

    const docxRes = await fetch(`${baseUrl}/api/study/export`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        format: 'docx',
        notes: genJson.notes,
        material: uploadJson.material,
        flashcards: genJson.flashcards,
        quiz: genJson.quiz,
      }),
    });
    assert.equal(docxRes.status, 200);
    assert.ok(docxRes.headers.get('content-disposition')?.includes('.docx'));
    const docxBuf = Buffer.from(await docxRes.arrayBuffer());
    assert.equal(docxBuf.subarray(0, 2).toString('utf8'), 'PK');

    const pdfRes = await fetch(`${baseUrl}/api/study/export`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        format: 'pdf',
        notes: genJson.notes,
        material: uploadJson.material,
        flashcards: genJson.flashcards,
        quiz: genJson.quiz,
      }),
    });
    assert.equal(pdfRes.status, 200);
    assert.ok(pdfRes.headers.get('content-disposition')?.includes('.pdf'));
    const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
    assert.equal(pdfBuf.subarray(0, 5).toString('utf8'), '%PDF-');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('9. Pure-JS Vercel serverless extractors and DOCX/PDF exporters work without Python', async () => {
  assert.equal(extractVideoIdJs('https://youtu.be/aircAruvnKk'), 'aircAruvnKk');
  assert.equal(extractVideoIdJs('youtube.com/shorts/abcDEF12345'), 'abcDEF12345');

  const segs = groupCuesIntoSegmentsJs(
    [
      { start: 0, text: 'First neural network concept.' },
      { start: 50, text: 'Second backpropagation step.' },
    ],
    45
  );
  assert.equal(segs.length, 2);
  assert.equal(segs[1].label, '00:50');

  const notes = generateLocalNotes(SAMPLE_MATERIAL, 'standard');
  const flashcards = generateFlashcards(SAMPLE_MATERIAL, notes, 4);
  const quiz = generateQuiz(SAMPLE_MATERIAL, notes, 3);

  const docxBuf = await exportDocxJs({ notes, material: SAMPLE_MATERIAL, flashcards, quiz });
  assert.equal(docxBuf.subarray(0, 2).toString('utf8'), 'PK');

  const pdfBuf = await exportPdfJs({ notes, material: SAMPLE_MATERIAL, flashcards, quiz });
  assert.equal(pdfBuf.subarray(0, 5).toString('utf8'), '%PDF-');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-js-doc-'));
  try {
    const docxFile = path.join(tmpDir, 'sample.docx');
    fs.writeFileSync(docxFile, docxBuf);
    const extracted = await extractDocumentJs(docxFile, 'Sample Export', '.docx');
    assert.equal(extracted.sourceType, 'docx');
    assert.ok(extracted.text.includes('TL;DR Summary') || extracted.wordCount > 10);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('10. Cognitive analytics, cloze drills, LRU cache headers, and /api/study/explain-term work end-to-end', async () => {
  const app = createApp();
  const server = app.listen(0);
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const firstGen = await fetch(`${baseUrl}/api/study/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ material: SAMPLE_MATERIAL, difficulty: 'standard', flashcardCount: 6, quizCount: 4 }),
    });
    assert.equal(firstGen.headers.get('x-studypulse-cache'), 'MISS');
    const firstJson = await firstGen.json();
    assert.ok(firstJson.analytics.complexityScore >= 25);
    assert.ok(Array.isArray(firstJson.analytics.formulas) && firstJson.analytics.formulas.length >= 1);
    assert.ok(firstJson.analytics.formulas.some((f) => f.expression === 'f(x) = max(0, x)'));
    assert.ok(Array.isArray(firstJson.analytics.examTraps) && firstJson.analytics.examTraps.length >= 1);
    assert.equal(firstJson.analytics.studyPlan.length, 3);
    assert.ok(Array.isArray(firstJson.clozeDrills) && firstJson.clozeDrills.length >= 1);

    const secondGen = await fetch(`${baseUrl}/api/study/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ material: SAMPLE_MATERIAL, difficulty: 'standard', flashcardCount: 6, quizCount: 4 }),
    });
    assert.equal(secondGen.headers.get('x-studypulse-cache'), 'HIT');

    const explainRes = await fetch(`${baseUrl}/api/study/explain-term`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ term: 'Backpropagation', material: SAMPLE_MATERIAL }),
    });
    const explainJson = await explainRes.json();
    assert.equal(explainRes.status, 200);
    assert.equal(explainJson.ok, true);
    assert.ok(explainJson.insight.plainAnalogy.length > 10);
    assert.ok(explainJson.insight.citations.length >= 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
