# StudyPulse AI — Smart Study Assistant

Full-stack AI Smart Study Assistant that transforms **YouTube lectures**, **educational documents** (`PDF`, `PPT`, `PPTX`, `DOCX`, `TXT`, `MD`), and **pasted notes** into structured study notes, Mermaid.js concept maps, 3D flashcards, MCQ quizzes, grounded tutor chat, and downloadable `.docx`, `.pdf`, `.md`, and Anki `.csv` study packets.

## Key Features

- **Multi-Source Ingestion**
  - **YouTube**: Accepts `watch`, `youtu.be`, `/shorts/`, `/embed/`, and `/live/` URLs (with or without `https://`) and groups timestamped captions into ~45-second study segments.
  - **Document Upload** (`25 MB` local/Docker, `4.5 MB` on Vercel Hobby): Extracts structured text from `PDF` (with scanned-PDF detection), `DOCX` (paragraphs and tables in reading order), `PPTX` (titles, body text, tables, speaker notes), legacy `PPT` (LibreOffice or pure-Python/JS MS-CFB extraction), `TXT`, and `MD`.
  - **Paste Text & Sample Topics**: Built-in validation (`>= 40` chars), Markdown/bracketed heading detection, and 3 ready-made academic sample topics.
- **Hybrid AI + Zero-Key Offline Study Engine**
  - Works **100% offline out-of-the-box** via a deterministic Local Study Synthesizer (TF-IDF + definition/causal scoring, filler removal, Mermaid.js `flowchart TD`, varied flashcards, 4-option MCQs with in-document distractors, and grounded BM25-style Q&A with citations & off-topic refusal).
  - Optional **Google Gemini API** (up to 400,000 chars context) and **OpenAI-compatible / Ollama** endpoints configured via `.env` or the in-app **AI Engine Settings** modal, with automatic fallback to the offline engine.
- **4-Tab Learning Studio UI**
  1. **Structured Notes**: Simple / Standard / Deep Dive difficulty switcher, TL;DR callout, interactive Mermaid concept map (SVG export & source toggle), searchable Key Concepts glossary, section jump pills, collapsible topic sections, Active Recall checklist, Print, and `.docx` / `.pdf` / `.md` export.
  2. **Flashcards**: 3D CSS flip cards, mastery progress bar, hints, keyboard shortcuts (`Space` flip, `←`/`→` navigate), mastery filters, Shuffle, Grid View, and Anki CSV export.
  3. **MCQ Quiz**: Instant Check vs Exam Mode, 4/6/8/10 question selector, progress bar, source-cited explanations, score summary, and Retry Missed loop.
  4. **AI Study Tutor**: Grounded Q&A chat with clickable citation badges that highlight matching source segments in the Source Inspector, starter chips, and follow-up prompts.
- **3 Switchable Themes**: **Parchment** (warm daylight), **Slate**, and **Midnight** (dark).

## Deploy to GitHub & Vercel (1-Click Full-Stack)

This repository includes `vercel.json` and `api/index.js` alongside pure Node.js document/YouTube/export fallbacks (`jszip`, `pdfkit`, `unpdf`) so **both the React frontend and `/api/*` backend run seamlessly on Vercel**:

1. Push this project to a GitHub repository:
   ```bash
   git init
   git add .
   git commit -m "Initial commit: StudyPulse AI"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```
2. Go to [vercel.com](https://vercel.com/) → **Add New Project** → import your GitHub repository.
3. Keep the detected **Vite** settings (`vercel.json` handles `npm run build`, `dist`, and `/api/*` routing automatically).
4. *(Optional)* Add `GEMINI_API_KEY` or `OPENAI_API_KEY` in Vercel **Settings → Environment Variables** (or leave blank to use the built-in zero-key offline study engine).
5. Click **Deploy**.

## Local Development

```bash
npm install
pip install -r requirements.txt
npm run dev     # Starts Express API (port 3002) + Vite UI (port 5174)
```

## Production Build & Tests

```bash
npm run build
npm start       # Serves API + built dist/ at http://localhost:3002
npm test        # Runs Node unit/integration tests + Python unittest suite
```
