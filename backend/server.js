import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import cors from 'cors';
import express from 'express';
import multer from 'multer';

import { extractDocumentJs } from './engine/js_document_extractor.js';
import { exportDocxJs, exportPdfJs, safeFilenameJs } from './engine/js_notes_exporter.js';
import { extractYoutubeMaterialJs } from './engine/js_youtube_extractor.js';
import {
  explainTermWithFallback,
  generateStudyChatWithFallback,
  generateStudyPackWithFallback,
  getProviderCapabilities,
} from './engine/llm_study_engine.js';
import { fnv1aHash, parseTextIntoSections } from './engine/local_study_engine.js';
import { STUDY_SAMPLES } from './engine/samples.js';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PYTHON_CLI_PATH = path.join(__dirname, 'extractors', 'cli.py');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const UPLOAD_TMP_DIR = path.join(os.tmpdir(), 'studypulse-uploads');
const IS_VERCEL = Boolean(process.env.VERCEL);

function loadEnvFile() {
  const envPath = path.join(ROOT_DIR, '.env');
  if (!fs.existsSync(envPath)) return;
  try {
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (key && !(key in process.env)) {
        process.env[key] = val;
      }
    }
  } catch {
    // Ignore malformed .env silently
  }
}

loadEnvFile();
fs.mkdirSync(UPLOAD_TMP_DIR, { recursive: true });

export function resolvePythonCommands() {
  const candidates = [];
  if (process.env.PYTHON_BIN) {
    candidates.push(process.env.PYTHON_BIN);
  }
  if (process.platform === 'win32') {
    candidates.push('python', 'python3');
  } else {
    candidates.push('python3', 'python');
  }
  return Array.from(new Set(candidates));
}

function isPythonMissingOrUnavailable(err) {
  const msg = String(err?.message || '') + String(err?.stderr || '');
  return (
    err?.code === 'ENOENT' ||
    /No working Python interpreter|ModuleNotFoundError|ImportError|No module named/i.test(msg)
  );
}

async function runPythonCliExec(args) {
  if (IS_VERCEL) {
    throw Object.assign(new Error('Vercel serverless prefers Node.js runtime'), { code: 'ENOENT' });
  }
  const cmds = resolvePythonCommands();
  let lastError = null;

  for (const cmd of cmds) {
    try {
      const { stdout } = await execFileAsync(cmd, [PYTHON_CLI_PATH, ...args], {
        maxBuffer: 15 * 1024 * 1024,
        timeout: 45000,
        env: { ...process.env, PYTHONUTF8: '1' },
      });
      const parsed = JSON.parse(stdout.trim());
      if (!parsed.ok) {
        throw new Error(parsed.error || 'Python extractor failed.');
      }
      return parsed;
    } catch (err) {
      if (err?.stdout) {
        try {
          const parsedErr = JSON.parse(String(err.stdout).trim());
          if (parsedErr && parsedErr.ok === false && parsedErr.error) {
            throw new Error(parsedErr.error);
          }
        } catch (jsonErr) {
          if (
            jsonErr instanceof Error &&
            jsonErr.message !== err.stdout &&
            !/Unexpected token|JSON/i.test(jsonErr.message)
          ) {
            throw jsonErr;
          }
        }
      }
      lastError = err;
      if (isPythonMissingOrUnavailable(err)) continue;
      throw err;
    }
  }
  throw lastError || Object.assign(new Error('No working Python interpreter found.'), { code: 'ENOENT' });
}

async function runPythonExport(payload) {
  if (IS_VERCEL) {
    throw Object.assign(new Error('Vercel serverless uses pure-JS export'), { code: 'ENOENT' });
  }
  const cmds = resolvePythonCommands();
  const inputJson = JSON.stringify(payload);
  let lastError = null;

  for (const cmd of cmds) {
    try {
      const result = await new Promise((resolve, reject) => {
        const child = spawn(cmd, [PYTHON_CLI_PATH, 'export'], {
          env: { ...process.env, PYTHONUTF8: '1' },
        });
        const stdoutChunks = [];
        const stderrChunks = [];

        const timer = setTimeout(() => {
          child.kill();
          reject(new Error('Document export timed out.'));
        }, 45000);

        child.stdout.on('data', (chunk) => stdoutChunks.push(chunk));
        child.stderr.on('data', (chunk) => stderrChunks.push(chunk));
        child.on('error', (err) => {
          clearTimeout(timer);
          reject(err);
        });
        child.on('close', (code) => {
          clearTimeout(timer);
          const out = Buffer.concat(stdoutChunks).toString('utf8').trim();
          const errText = Buffer.concat(stderrChunks).toString('utf8').trim();
          if (!out) {
            reject(new Error(errText || `Python export exited with code ${code}`));
            return;
          }
          try {
            const parsed = JSON.parse(out);
            if (!parsed.ok) {
              reject(new Error(parsed.error || 'Export generation failed.'));
              return;
            }
            resolve(parsed);
          } catch {
            reject(new Error(errText || `Invalid export output from Python (code ${code}).`));
          }
        });

        child.stdin.write(inputJson, 'utf8');
        child.stdin.end();
      });

      return result;
    } catch (err) {
      lastError = err;
      if (isPythonMissingOrUnavailable(err)) continue;
      throw err;
    }
  }
  throw lastError || Object.assign(new Error('No working Python interpreter found for export.'), { code: 'ENOENT' });
}

const maxUploadMb = IS_VERCEL ? 4.5 : 25;
const upload = multer({
  dest: UPLOAD_TMP_DIR,
  limits: {
    fileSize: Math.floor(maxUploadMb * 1024 * 1024),
  },
});

const STUDY_CACHE_LIMIT = 40;
const studyPackCache = new Map();

function buildStudyCacheKey({ material, difficulty, flashcardCount, quizCount, aiConfig }) {
  const matSig = fnv1aHash(`${material?.title || ''}:${material?.text || ''}`);
  const cfgSig = `${aiConfig?.provider || 'auto'}:${aiConfig?.geminiModel || ''}:${aiConfig?.openaiModel || ''}`;
  return `${matSig}:${difficulty || 'standard'}:${flashcardCount || 8}:${quizCount || 6}:${cfgSig}`;
}

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin: true,
      exposedHeaders: ['Content-Disposition'],
    })
  );
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'studypulse-ai',
      runtime: IS_VERCEL ? 'vercel-serverless' : 'node-express',
      maxUploadMb,
      providers: {
        ...getProviderCapabilities(),
        maxUploadMb,
        runtime: IS_VERCEL ? 'vercel-serverless' : 'node-express',
      },
      supportedFormats: ['youtube', 'pdf', 'docx', 'pptx', 'ppt', 'txt', 'md'],
    });
  });

  app.get('/api/samples', (_req, res) => {
    res.json({ samples: STUDY_SAMPLES });
  });

  app.post('/api/ingest/text', (req, res) => {
    try {
      const rawText = String(req.body?.text || '').trim();
      let title = String(req.body?.title || '').trim();

      if (rawText.length < 40) {
        return res.status(400).json({
          ok: false,
          error: 'Please enter at least 40 characters of study material.',
        });
      }

      const sections = parseTextIntoSections(rawText);
      if (!title) {
        const firstHeading = sections[0]?.label;
        title =
          firstHeading && firstHeading !== 'Overview' && firstHeading !== 'Part 1'
            ? firstHeading
            : 'Pasted Study Notes';
      }

      const formattedText = sections.map((s) => `[${s.label}]\n${s.text}`).join('\n\n');
      const wordCount = rawText.split(/\s+/).filter(Boolean).length;

      return res.json({
        ok: true,
        material: {
          id: `mat-${Date.now()}`,
          sourceType: 'text',
          title,
          url: null,
          sections,
          text: formattedText,
          wordCount,
          charCount: formattedText.length,
        },
      });
    } catch (err) {
      return res.status(400).json({ ok: false, error: err?.message || 'Failed to parse text.' });
    }
  });

  app.post('/api/ingest/upload', upload.single('file'), async (req, res) => {
    if (!req.file) {
      return res.status(400).json({ ok: false, error: 'Please select a file to upload.' });
    }

    const tempPath = req.file.path;
    const originalName = req.file.originalname || 'document';
    const ext = path.extname(originalName).toLowerCase();
    const baseTitle = path.basename(originalName, ext) || 'Uploaded Document';

    try {
      let material;
      try {
        const args = ['document', '--file', tempPath, '--title', baseTitle];
        if (ext) args.push('--ext', ext);
        const result = await runPythonCliExec(args);
        material = result.material;
      } catch (pyErr) {
        if (!isPythonMissingOrUnavailable(pyErr)) {
          throw pyErr;
        }
        material = await extractDocumentJs(tempPath, baseTitle, ext);
      }
      return res.json({ ok: true, material });
    } catch (err) {
      return res.status(400).json({ ok: false, error: err?.message || 'Failed to extract uploaded document.' });
    } finally {
      fs.promises.unlink(tempPath).catch(() => {});
    }
  });

  app.post('/api/ingest/youtube', async (req, res) => {
    const url = String(req.body?.url || '').trim();
    if (!url) {
      return res.status(400).json({ ok: false, error: 'Please provide a YouTube video URL.' });
    }
    try {
      let material;
      try {
        const result = await runPythonCliExec(['youtube', '--url', url]);
        material = result.material;
      } catch (pyErr) {
        if (!isPythonMissingOrUnavailable(pyErr)) {
          throw pyErr;
        }
        material = await extractYoutubeMaterialJs(url);
      }
      return res.json({ ok: true, material });
    } catch (err) {
      return res.status(400).json({ ok: false, error: err?.message || 'Failed to extract YouTube captions.' });
    }
  });

  app.post('/api/study/generate', async (req, res) => {
    try {
      const { material, difficulty, flashcardCount, quizCount, aiConfig, bypassCache } = req.body || {};
      if (!material) {
        return res.status(400).json({ ok: false, error: 'Study material is required.' });
      }
      const cacheKey = buildStudyCacheKey({ material, difficulty, flashcardCount, quizCount, aiConfig });
      if (!bypassCache && studyPackCache.has(cacheKey)) {
        const cached = studyPackCache.get(cacheKey);
        studyPackCache.delete(cacheKey);
        studyPackCache.set(cacheKey, cached);
        res.setHeader('X-StudyPulse-Cache', 'HIT');
        return res.json({ ok: true, ...cached });
      }

      const generated = await generateStudyPackWithFallback(material, {
        difficulty,
        flashcardCount,
        quizCount,
        aiConfig,
      });

      if (studyPackCache.size >= STUDY_CACHE_LIMIT) {
        const oldestKey = studyPackCache.keys().next().value;
        studyPackCache.delete(oldestKey);
      }
      studyPackCache.set(cacheKey, generated);
      res.setHeader('X-StudyPulse-Cache', 'MISS');
      return res.json({ ok: true, ...generated });
    } catch (err) {
      return res.status(400).json({ ok: false, error: err?.message || 'Failed to generate study materials.' });
    }
  });

  app.post('/api/study/explain-term', async (req, res) => {
    try {
      const { term, material, aiConfig } = req.body || {};
      if (!term || !String(term).trim()) {
        return res.status(400).json({ ok: false, error: 'Concept term is required.' });
      }
      if (!material) {
        return res.status(400).json({ ok: false, error: 'Study material is required.' });
      }
      const insight = await explainTermWithFallback({
        term: String(term),
        material,
        aiConfig,
      });
      return res.json({ ok: true, insight });
    } catch (err) {
      return res.status(400).json({ ok: false, error: err?.message || 'Failed to explain concept.' });
    }
  });

  app.post('/api/study/chat', async (req, res) => {
    try {
      const { question, material, history, aiConfig } = req.body || {};
      if (!question || !String(question).trim()) {
        return res.status(400).json({ ok: false, error: 'Question is required.' });
      }
      if (!material) {
        return res.status(400).json({ ok: false, error: 'Study material is required for grounded Q&A.' });
      }
      const chatRes = await generateStudyChatWithFallback({
        question: String(question),
        material,
        history,
        aiConfig,
      });
      return res.json({ ok: true, ...chatRes });
    } catch (err) {
      return res.status(400).json({ ok: false, error: err?.message || 'Tutor chat failed.' });
    }
  });

  app.post('/api/study/export', async (req, res) => {
    try {
      const { format, notes, material, flashcards, quiz } = req.body || {};
      const fmt = String(format || 'docx').toLowerCase().trim();
      if (!['docx', 'pdf'].includes(fmt)) {
        return res.status(400).json({ ok: false, error: 'Export format must be "docx" or "pdf".' });
      }
      if (!notes) {
        return res.status(400).json({ ok: false, error: 'Structured notes are required for export.' });
      }

      const payload = {
        format: fmt,
        notes,
        material,
        flashcards: Array.isArray(flashcards) ? flashcards : [],
        quiz: Array.isArray(quiz) ? quiz : [],
      };

      let binary;
      let filename;
      let mimeType;

      try {
        const result = await runPythonExport(payload);
        binary = Buffer.from(result.dataBase64, 'base64');
        filename = result.filename;
        mimeType = result.mimeType;
      } catch (pyErr) {
        if (!isPythonMissingOrUnavailable(pyErr)) {
          throw pyErr;
        }
        const title = notes.title || material?.title || 'studypulse-notes';
        if (fmt === 'docx') {
          binary = await exportDocxJs(payload);
          mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
          filename = safeFilenameJs(title, 'docx');
        } else {
          binary = await exportPdfJs(payload);
          mimeType = 'application/pdf';
          filename = safeFilenameJs(title, 'pdf');
        }
      }

      res.setHeader('Content-Type', mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return res.send(binary);
    } catch (err) {
      return res.status(500).json({ ok: false, error: err?.message || 'Failed to export study packet.' });
    }
  });

  if (!IS_VERCEL && fs.existsSync(DIST_DIR)) {
    app.use(express.static(DIST_DIR));
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  app.use((err, _req, res, _next) => {
    if (err?.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        ok: false,
        error: `File exceeds the ${maxUploadMb} MB upload limit.`,
      });
    }
    const status = err?.status || 500;
    return res.status(status).json({ ok: false, error: err?.message || 'Internal server error.' });
  });

  return app;
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMainModule) {
  const PORT = Number(process.env.PORT) || 3002;
  const HOST = process.env.HOST;
  const app = createApp();
  const onListening = () => {
    console.log(`StudyPulse AI server listening on http://localhost:${PORT}`);
  };
  if (HOST) {
    app.listen(PORT, HOST, onListening);
  } else {
    app.listen(PORT, onListening);
  }
}
