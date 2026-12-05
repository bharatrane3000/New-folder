/**
 * Pure Node.js DOCX (jszip OOXML) and PDF (pdfkit) exporter
 * used as seamless fallback on Vercel or environments without Python binaries.
 */

import JSZip from 'jszip';
import PDFDocument from 'pdfkit';

function escXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function safeFilenameJs(title, ext) {
  const slug = String(title || 'studypulse-notes')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${slug || 'studypulse-notes'}.${ext.replace(/^\./, '')}`;
}

export async function exportDocxJs(payload) {
  const notes = payload.notes || {};
  const material = payload.material || {};
  const flashcards = payload.flashcards || [];
  const quiz = payload.quiz || [];

  const title = notes.title || material.title || 'StudyPulse AI Study Notes';
  const difficulty = String(notes.difficulty || 'standard');
  const wordCount = notes.wordCount || material.wordCount || 0;
  const readMins = notes.estimatedReadMinutes || 1;
  const sourceType = String(material.sourceType || 'notes').toUpperCase();

  const p = (text, opts = {}) => {
    const sz = (opts.size || 11) * 2;
    const color = opts.color || '1F1B16';
    const bold = opts.bold ? '<w:b/>' : '';
    const shd = opts.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${opts.fill}"/>` : '';
    return `<w:p><w:pPr>${shd}<w:spacing w:after="${opts.after ?? 120}"/></w:pPr><w:r><w:rPr>${bold}<w:color w:val="${color}"/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/></w:rPr><w:t xml:space="preserve">${escXml(text)}</w:t></w:r></w:p>`;
  };

  const bodyParts = [
    p(title, { size: 22, bold: true, color: '92400E', after: 60 }),
    p(
      `StudyPulse AI Packet | Source: ${sourceType} | Depth: ${difficulty} | ${wordCount} words | ~${readMins} min read`,
      { size: 9.5, color: '6B5E4C', after: 200 }
    ),
  ];

  if (notes.tldr) {
    bodyParts.push(p('TL;DR Summary', { size: 11, bold: true, color: '92400E', fill: 'FEF3C7', after: 40 }));
    bodyParts.push(p(notes.tldr, { size: 10.5, fill: 'FEF3C7', after: 220 }));
  }

  if (notes.keyTerms?.length) {
    bodyParts.push(p('Key Concepts & Definitions', { size: 14, bold: true, color: '1F1B16', after: 100 }));
    for (const kt of notes.keyTerms) {
      bodyParts.push(
        p(`• ${kt.term} (${kt.sourceLabel || 'Source'}): ${kt.definition}`, { size: 10.5, after: 80 })
      );
    }
  }

  if (notes.sections?.length) {
    bodyParts.push(p('Structured Study Notes', { size: 14, bold: true, color: '1F1B16', after: 100 }));
    for (const sec of notes.sections) {
      bodyParts.push(
        p(`${sec.heading}${sec.sourceLabel ? ` [${sec.sourceLabel}]` : ''}`, {
          size: 12.5,
          bold: true,
          color: '0F766E',
          after: 60,
        })
      );
      if (sec.summary) bodyParts.push(p(sec.summary, { size: 10.5, after: 80 }));
      for (const b of sec.bulletPoints || []) {
        bodyParts.push(p(`  • ${b}`, { size: 10.5, after: 50 }));
      }
      if (sec.keyTakeaway) {
        bodyParts.push(p(`Key Takeaway: ${sec.keyTakeaway}`, { size: 10, fill: 'CCFBF1', color: '0F766E', after: 160 }));
      }
    }
  }

  if (notes.quickReviewChecklist?.length) {
    bodyParts.push(p('Active Recall Checklist', { size: 14, bold: true, color: '1F1B16', after: 100 }));
    for (const item of notes.quickReviewChecklist) {
      bodyParts.push(p(`☐  ${item}`, { size: 10.5, after: 60 }));
    }
  }

  if (flashcards.length) {
    bodyParts.push(p('Flashcards Summary', { size: 14, bold: true, color: '1F1B16', after: 100 }));
    flashcards.forEach((c, idx) => {
      bodyParts.push(p(`Card ${idx + 1}: ${c.front}`, { size: 10.5, bold: true, after: 30 }));
      bodyParts.push(p(`Answer: ${c.back}`, { size: 10, color: '334155', after: 100 }));
    });
  }

  if (quiz.length) {
    const letters = ['A', 'B', 'C', 'D'];
    bodyParts.push(p('Practice MCQ Quiz', { size: 14, bold: true, color: '1F1B16', after: 100 }));
    quiz.forEach((q, idx) => {
      bodyParts.push(p(`Q${idx + 1}. ${q.question}`, { size: 10.5, bold: true, after: 40 }));
      (q.options || []).forEach((o, oi) => {
        bodyParts.push(p(`   ${letters[oi] || oi + 1}. ${o}`, { size: 10, after: 30 }));
      });
      bodyParts.push(
        p(`   Answer: ${letters[q.correctIndex] || 'A'} — ${q.explanation}`, { size: 9.5, color: '0F766E', after: 120 })
      );
    });
  }

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${bodyParts.join('\n')}
    <w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1152" w:right="1152" w:bottom="1152" w:left="1152"/></w:sectPr>
  </w:body>
</w:document>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypesXml);
  zip.file('_rels/.rels', relsXml);
  zip.file('word/document.xml', documentXml);
  return zip.generateAsync({ type: 'nodebuffer' });
}

export function exportPdfJs(payload) {
  return new Promise((resolve, reject) => {
    const notes = payload.notes || {};
    const material = payload.material || {};
    const flashcards = payload.flashcards || [];
    const quiz = payload.quiz || [];

    const doc = new PDFDocument({ size: 'A4', margin: 48 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const title = notes.title || material.title || 'StudyPulse AI Study Notes';
    const difficulty = String(notes.difficulty || 'standard');
    const wordCount = notes.wordCount || material.wordCount || 0;
    const readMins = notes.estimatedReadMinutes || 1;
    const sourceType = String(material.sourceType || 'notes').toUpperCase();

    doc.fontSize(20).fillColor('#92400E').font('Helvetica-Bold').text(title);
    doc.moveDown(0.2);
    doc
      .fontSize(9)
      .fillColor('#6B5E4C')
      .font('Helvetica')
      .text(`StudyPulse AI Packet | Source: ${sourceType} | Depth: ${difficulty} | ${wordCount} words | ~${readMins} min read`);
    doc.moveDown(0.8);

    if (notes.tldr) {
      doc.fontSize(11).fillColor('#92400E').font('Helvetica-Bold').text('TL;DR Summary');
      doc.fontSize(10).fillColor('#1F1B16').font('Helvetica').text(notes.tldr);
      doc.moveDown(0.8);
    }

    if (notes.keyTerms?.length) {
      doc.fontSize(13).fillColor('#1F1B16').font('Helvetica-Bold').text('Key Concepts & Definitions');
      doc.moveDown(0.3);
      for (const kt of notes.keyTerms) {
        doc
          .fontSize(10)
          .fillColor('#1F1B16')
          .font('Helvetica-Bold')
          .text(`• ${kt.term} `, { continued: true })
          .font('Helvetica')
          .fillColor('#4A4136')
          .text(`(${kt.sourceLabel || 'Source'}): ${kt.definition}`);
        doc.moveDown(0.2);
      }
      doc.moveDown(0.6);
    }

    if (notes.sections?.length) {
      doc.fontSize(13).fillColor('#1F1B16').font('Helvetica-Bold').text('Structured Study Notes');
      doc.moveDown(0.3);
      for (const sec of notes.sections) {
        doc
          .fontSize(11.5)
          .fillColor('#0F766E')
          .font('Helvetica-Bold')
          .text(`${sec.heading}${sec.sourceLabel ? ` [${sec.sourceLabel}]` : ''}`);
        if (sec.summary) {
          doc.fontSize(10).fillColor('#1F1B16').font('Helvetica').text(sec.summary);
        }
        for (const b of sec.bulletPoints || []) {
          doc.fontSize(9.8).fillColor('#1F1B16').font('Helvetica').text(`  • ${b}`);
        }
        if (sec.keyTakeaway) {
          doc.fontSize(9.8).fillColor('#0F766E').font('Helvetica-Bold').text(`Key Takeaway: ${sec.keyTakeaway}`);
        }
        doc.moveDown(0.6);
      }
    }

    if (notes.quickReviewChecklist?.length) {
      doc.fontSize(13).fillColor('#1F1B16').font('Helvetica-Bold').text('Active Recall Checklist');
      doc.moveDown(0.2);
      for (const item of notes.quickReviewChecklist) {
        doc.fontSize(10).fillColor('#1F1B16').font('Helvetica').text(`[ ] ${item}`);
      }
      doc.moveDown(0.6);
    }

    if (flashcards.length) {
      doc.fontSize(13).fillColor('#1F1B16').font('Helvetica-Bold').text('Flashcards Summary');
      doc.moveDown(0.2);
      flashcards.forEach((c, idx) => {
        doc.fontSize(10).fillColor('#1F1B16').font('Helvetica-Bold').text(`Card ${idx + 1}: ${c.front}`);
        doc.fontSize(9.5).fillColor('#4A4136').font('Helvetica').text(`Answer: ${c.back}`);
        doc.moveDown(0.3);
      });
    }

    if (quiz.length) {
      const letters = ['A', 'B', 'C', 'D'];
      doc.moveDown(0.4);
      doc.fontSize(13).fillColor('#1F1B16').font('Helvetica-Bold').text('Practice MCQ Quiz');
      doc.moveDown(0.2);
      quiz.forEach((q, idx) => {
        doc.fontSize(10).fillColor('#1F1B16').font('Helvetica-Bold').text(`Q${idx + 1}. ${q.question}`);
        (q.options || []).forEach((o, oi) => {
          doc.fontSize(9.5).fillColor('#1F1B16').font('Helvetica').text(`   ${letters[oi] || oi + 1}. ${o}`);
        });
        doc
          .fontSize(9)
          .fillColor('#0F766E')
          .font('Helvetica-Bold')
          .text(`   Answer: ${letters[q.correctIndex] || 'A'} — ${q.explanation}`);
        doc.moveDown(0.3);
      });
    }

    doc.end();
  });
}
