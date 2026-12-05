/**
 * Pure Node.js document extractor (PDF via unpdf, DOCX/PPTX via jszip, PPT via MS-CFB, TXT/MD)
 * so deployments without Python binaries (such as Vercel Serverless Functions) work natively.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import JSZip from 'jszip';
import { extractText as extractPdfText } from 'unpdf';
import { parseTextIntoSections } from './local_study_engine.js';

function cleanText(raw) {
  return String(raw || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u000b/g, '\n')
    .replace(/\u00a0/g, ' ')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line, idx, arr) => line || (idx > 0 && arr[idx - 1]))
    .join('\n')
    .trim();
}

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function buildMaterial({ sourceType, title, sections }) {
  const cleaned = sections
    .map((s, idx) => ({
      label: String(s.label || `Section ${idx + 1}`).trim(),
      text: cleanText(s.text),
    }))
    .filter((s) => s.text.length > 0);

  const nonWsLen = cleaned.map((s) => s.text).join('').replace(/\s+/g, '').length;
  if (nonWsLen < 25) {
    throw new Error(
      'Extracted document contains too little readable text (< 25 characters). If this is a scanned/image-only PDF, run OCR first.'
    );
  }

  const fullText = cleaned.map((s) => `[${s.label}]\n${s.text}`).join('\n\n');
  const wordCount = cleaned
    .map((s) => s.text)
    .join(' ')
    .split(/\s+/)
    .filter(Boolean).length;

  return {
    id: `mat-${Date.now()}`,
    sourceType,
    title: String(title || 'Uploaded Document').trim(),
    url: null,
    sections: cleaned,
    text: fullText,
    wordCount,
    charCount: fullText.length,
  };
}

async function extractPdfJs(buffer, title) {
  const { text } = await extractPdfText(new Uint8Array(buffer), { mergePages: false });
  const pages = Array.isArray(text) ? text : [String(text || '')];
  const sections = pages
    .map((pageText, idx) => ({
      label: `Page ${idx + 1}`,
      text: cleanText(pageText),
    }))
    .filter((s) => s.text.length > 0);

  const nonWsLen = sections.map((s) => s.text).join('').replace(/\s+/g, '').length;
  if (nonWsLen < 25) {
    throw new Error(
      'This PDF appears to be scanned or image-only (fewer than 25 readable characters found).'
    );
  }
  return buildMaterial({ sourceType: 'pdf', title, sections });
}

function extractParagraphTextFromXml(xmlBlock) {
  const texts = [];
  const tRe = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g;
  let m;
  while ((m = tRe.exec(xmlBlock)) !== null) {
    texts.push(decodeXmlEntities(m[1]));
  }
  return cleanText(texts.join(''));
}

async function extractDocxJs(buffer, title) {
  const zip = await JSZip.loadAsync(buffer);
  const docXmlFile = zip.file('word/document.xml');
  if (!docXmlFile) throw new Error('Invalid DOCX: missing word/document.xml');
  const xml = await docXmlFile.async('string');

  const bodyMatch = xml.match(/<w:body[^>]*>([\s\S]*)<\/w:body>/);
  const body = bodyMatch ? bodyMatch[1] : xml;

  const sections = [];
  let currentLabel = 'Document Overview';
  let currentChunks = [];

  const flush = () => {
    const joined = cleanText(currentChunks.join('\n'));
    if (joined) sections.push({ label: currentLabel, text: joined });
    currentChunks = [];
  };

  // Match top-level paragraphs and tables in reading order
  const blockRe = /<w:p\b[\s\S]*?<\/w:p>|<w:tbl\b[\s\S]*?<\/w:tbl>/g;
  let blockMatch;
  while ((blockMatch = blockRe.exec(body)) !== null) {
    const block = blockMatch[0];
    if (block.startsWith('<w:p')) {
      const text = extractParagraphTextFromXml(block);
      if (!text) continue;
      const isHeading = /<w:pStyle\b[^>]*w:val="(?:Heading|Title)/i.test(block);
      if (isHeading) {
        flush();
        currentLabel = text.slice(0, 100);
      } else {
        currentChunks.push(text);
      }
    } else if (block.startsWith('<w:tbl')) {
      const rows = [];
      const rowRe = /<w:tr\b[\s\S]*?<\/w:tr>/g;
      let rm;
      while ((rm = rowRe.exec(block)) !== null) {
        const cells = [];
        const cellRe = /<w:tc\b[\s\S]*?<\/w:tc>/g;
        let cm;
        while ((cm = cellRe.exec(rm[0])) !== null) {
          const cellText = extractParagraphTextFromXml(cm[0]).replace(/\n/g, ' ');
          if (cellText) cells.push(cellText);
        }
        if (cells.length) rows.push(cells.join(' | '));
      }
      if (rows.length) currentChunks.push(rows.join('\n'));
    }
  }
  flush();

  return buildMaterial({ sourceType: 'docx', title, sections });
}

function extractDrawingText(xml) {
  const lines = [];
  const pRe = /<a:p\b[\s\S]*?<\/a:p>/g;
  let pm;
  while ((pm = pRe.exec(xml)) !== null) {
    const parts = [];
    const tRe = /<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g;
    let tm;
    while ((tm = tRe.exec(pm[0])) !== null) {
      parts.push(decodeXmlEntities(tm[1]));
    }
    const line = cleanText(parts.join(''));
    if (line) lines.push(line);
  }
  return cleanText(lines.join('\n'));
}

async function extractPptxJs(buffer, title) {
  const zip = await JSZip.loadAsync(buffer);
  const slideFiles = Object.keys(zip.files)
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
    .sort((a, b) => {
      const na = parseInt(a.match(/(\d+)\.xml/)?.[1] || '0', 10);
      const nb = parseInt(b.match(/(\d+)\.xml/)?.[1] || '0', 10);
      return na - nb;
    });

  if (!slideFiles.length) throw new Error('Invalid PPTX: no slides found.');

  const sections = [];
  for (let i = 0; i < slideFiles.length; i += 1) {
    const slideNum = i + 1;
    const xml = await zip.file(slideFiles[i]).async('string');
    const slideText = extractDrawingText(xml);

    const notesPath = `ppt/notesSlides/notesSlide${slideNum}.xml`;
    let notesText = '';
    if (zip.file(notesPath)) {
      const nXml = await zip.file(notesPath).async('string');
      notesText = extractDrawingText(nXml);
    }

    const firstLine = slideText.split('\n')[0]?.slice(0, 80) || '';
    const label = firstLine ? `Slide ${slideNum}: ${firstLine}` : `Slide ${slideNum}`;
    const combined = cleanText([slideText, notesText ? `Speaker Notes: ${notesText}` : ''].filter(Boolean).join('\n'));
    if (combined) {
      sections.push({ label, text: combined });
    }
  }

  return buildMaterial({ sourceType: 'pptx', title, sections });
}

function extractPptJs(buffer, title) {
  // Pure-JS scan of MS-CFB .ppt TextCharsAtom (0x0FA0) & TextBytesAtom (0x0FA8)
  const texts = [];
  for (let pos = 0; pos + 8 <= buffer.length; pos += 1) {
    const recVerInst = buffer.readUInt16LE(pos);
    const recType = buffer.readUInt16LE(pos + 2);
    const recLen = buffer.readUInt32LE(pos + 4);
    if ((recType === 0x0fa0 || recType === 0x0fa8) && (recVerInst & 0x000f) === 0 && recLen > 2 && recLen < 32768 && pos + 8 + recLen <= buffer.length) {
      const slice = buffer.subarray(pos + 8, pos + 8 + recLen);
      const decoded = cleanText(
        recType === 0x0fa0 ? slice.toString('utf16le') : slice.toString('latin1')
      );
      if (decoded.length >= 4 && !texts.includes(decoded)) {
        texts.push(decoded);
        pos += 7 + recLen;
      }
    }
  }
  if (!texts.length) {
    throw new Error('Could not extract readable text from legacy .ppt file.');
  }
  return buildMaterial({
    sourceType: 'ppt',
    title,
    sections: [{ label: 'Presentation Content', text: texts.join('\n') }],
  });
}

export async function extractDocumentJs(filePath, title, ext) {
  const buffer = await fs.readFile(filePath);
  const resolvedExt = (ext || path.extname(filePath) || '').toLowerCase();
  const normalizedExt = resolvedExt.startsWith('.') ? resolvedExt : `.${resolvedExt}`;
  const resolvedTitle = title || path.basename(filePath, normalizedExt) || 'Uploaded Document';

  if (normalizedExt === '.pdf') return extractPdfJs(buffer, resolvedTitle);
  if (normalizedExt === '.docx') return extractDocxJs(buffer, resolvedTitle);
  if (normalizedExt === '.pptx') return extractPptxJs(buffer, resolvedTitle);
  if (normalizedExt === '.ppt') return extractPptJs(buffer, resolvedTitle);
  if (['.txt', '.md', '.markdown'].includes(normalizedExt)) {
    const raw = buffer.toString('utf8');
    const sections = parseTextIntoSections(raw);
    return buildMaterial({
      sourceType: normalizedExt === '.txt' ? 'txt' : 'md',
      title: resolvedTitle,
      sections,
    });
  }

  throw new Error(
    `Unsupported file type '${normalizedExt}'. Supported formats: PDF, DOCX, PPTX, PPT, TXT, MD.`
  );
}
