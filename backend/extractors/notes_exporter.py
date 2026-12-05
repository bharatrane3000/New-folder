"""Generate downloadable styled MS Word (.docx) and paginated PDF (.pdf) study packets."""

from __future__ import annotations

import html
import io
import re
from typing import Any

import pymupdf
from docx import Document as DocxDocument
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.shared import Inches, Pt, RGBColor


def safe_filename(title: str, ext: str) -> str:
    slug = re.sub(r"[^a-zA-Z0-9._-]+", "-", (title or "studypulse-notes").strip()).strip("-").lower()
    slug = slug[:60] or "studypulse-notes"
    return f"{slug}.{ext.lstrip('.')}"


def _set_cell_shading(cell: Any, fill_hex: str) -> None:
    shading = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{fill_hex}"/>')
    cell._tc.get_or_add_tcPr().append(shading)


def _set_paragraph_box(paragraph: Any, fill_hex: str = "FEF3C7", border_hex: str = "B45309") -> None:
    p_pr = paragraph._p.get_or_add_pPr()
    shading = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{fill_hex}"/>')
    p_pr.append(shading)
    p_bdr = OxmlElement("w:pBdr")
    left = OxmlElement("w:left")
    left.set(qn("w:val"), "single")
    left.set(qn("w:sz"), "24")
    left.set(qn("w:space"), "10")
    left.set(qn("w:color"), border_hex)
    p_bdr.append(left)
    p_pr.append(p_bdr)


def export_docx_bytes(payload: dict[str, Any]) -> bytes:
    """Build a styled MS Word (.docx) study packet from structured notes, flashcards, and quiz."""
    notes = payload.get("notes") or {}
    material = payload.get("material") or {}
    flashcards = payload.get("flashcards") or []
    quiz = payload.get("quiz") or []

    doc = DocxDocument()
    for section in doc.sections:
        section.top_margin = Inches(0.8)
        section.bottom_margin = Inches(0.8)
        section.left_margin = Inches(0.85)
        section.right_margin = Inches(0.85)

    normal_style = doc.styles["Normal"]
    normal_style.font.name = "Calibri"
    normal_style.font.size = Pt(11)
    normal_style.font.color.rgb = RGBColor(0x1F, 0x1B, 0x16)

    title_text = notes.get("title") or material.get("title") or "StudyPulse AI Study Notes"
    title_p = doc.add_paragraph()
    title_p.paragraph_format.space_after = Pt(4)
    title_run = title_p.add_run(title_text)
    title_run.font.size = Pt(22)
    title_run.font.bold = True
    title_run.font.color.rgb = RGBColor(0x92, 0x40, 0x0E)

    difficulty = str(notes.get("difficulty") or "standard").title()
    read_mins = notes.get("estimatedReadMinutes") or 1
    word_count = notes.get("wordCount") or material.get("wordCount") or 0
    source_type = str(material.get("sourceType") or "notes").upper()

    meta_p = doc.add_paragraph()
    meta_p.paragraph_format.space_after = Pt(12)
    meta_run = meta_p.add_run(
        f"StudyPulse AI Packet  |  Source: {source_type}  |  Depth: {difficulty}  |  "
        f"{word_count} words  |  ~{read_mins} min read"
    )
    meta_run.font.size = Pt(9.5)
    meta_run.font.color.rgb = RGBColor(0x6B, 0x5E, 0x4C)

    # TL;DR Callout
    tldr = (notes.get("tldr") or "").strip()
    if tldr:
        tldr_p = doc.add_paragraph()
        tldr_p.paragraph_format.space_before = Pt(4)
        tldr_p.paragraph_format.space_after = Pt(14)
        tldr_p.paragraph_format.left_indent = Inches(0.1)
        tldr_p.paragraph_format.right_indent = Inches(0.1)
        _set_paragraph_box(tldr_p, fill_hex="FEF3C7", border_hex="B45309")
        lead = tldr_p.add_run("TL;DR Summary\n")
        lead.bold = True
        lead.font.size = Pt(11)
        lead.font.color.rgb = RGBColor(0x92, 0x40, 0x0E)
        body = tldr_p.add_run(tldr)
        body.font.size = Pt(10.5)

    # Key Concepts Table
    key_terms = notes.get("keyTerms") or []
    if key_terms:
        h = doc.add_heading("Key Concepts & Definitions", level=1)
        for run in h.runs:
            run.font.color.rgb = RGBColor(0x1F, 0x1B, 0x16)

        table = doc.add_table(rows=1, cols=3)
        table.style = "Table Grid"
        hdr_cells = table.rows[0].cells
        headers = ["Concept", "Definition", "Source"]
        for i, label in enumerate(headers):
            hdr_cells[i].text = label
            _set_cell_shading(hdr_cells[i], "B45309")
            for p in hdr_cells[i].paragraphs:
                for r in p.runs:
                    r.bold = True
                    r.font.size = Pt(10)
                    r.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)

        for idx, item in enumerate(key_terms):
            row_cells = table.add_row().cells
            row_cells[0].text = str(item.get("term", ""))
            row_cells[1].text = str(item.get("definition", ""))
            row_cells[2].text = str(item.get("sourceLabel", ""))
            bg = "FFFDF8" if idx % 2 == 0 else "F7F3EA"
            for c_idx, cell in enumerate(row_cells):
                _set_cell_shading(cell, bg)
                for p in cell.paragraphs:
                    for r in p.runs:
                        r.font.size = Pt(9.5)
                        if c_idx == 0:
                            r.bold = True
        doc.add_paragraph()

    # Structured Topic Sections
    sections = notes.get("sections") or []
    if sections:
        h = doc.add_heading("Structured Study Notes", level=1)
        for run in h.runs:
            run.font.color.rgb = RGBColor(0x1F, 0x1B, 0x16)

        for sec in sections:
            heading = str(sec.get("heading") or "Topic")
            src_label = str(sec.get("sourceLabel") or "")
            sec_h = doc.add_heading(f"{heading}" + (f" [{src_label}]" if src_label else ""), level=2)
            for run in sec_h.runs:
                run.font.color.rgb = RGBColor(0x0F, 0x76, 0x6E)

            if sec.get("summary"):
                sp = doc.add_paragraph(str(sec["summary"]))
                sp.paragraph_format.space_after = Pt(4)

            for bullet in sec.get("bulletPoints") or []:
                bp = doc.add_paragraph(str(bullet), style="List Bullet")
                bp.paragraph_format.space_after = Pt(2)

            if sec.get("keyTakeaway"):
                kp = doc.add_paragraph()
                kp.paragraph_format.space_before = Pt(4)
                kp.paragraph_format.space_after = Pt(10)
                _set_paragraph_box(kp, fill_hex="CCFBF1", border_hex="0F766E")
                kr = kp.add_run("Key Takeaway: ")
                kr.bold = True
                kr.font.size = Pt(10)
                kr.font.color.rgb = RGBColor(0x0F, 0x76, 0x6E)
                kv = kp.add_run(str(sec["keyTakeaway"]))
                kv.font.size = Pt(10)

    # Active Recall Checklist
    checklist = notes.get("quickReviewChecklist") or []
    if checklist:
        doc.add_heading("Active Recall Checklist", level=1)
        for item in checklist:
            cp = doc.add_paragraph(f"☐  {item}")
            cp.paragraph_format.space_after = Pt(3)

    # Optional Flashcards Appendix
    if flashcards:
        doc.add_heading("Flashcards Review Sheet", level=1)
        for i, card in enumerate(flashcards, start=1):
            p = doc.add_paragraph()
            p.paragraph_format.space_after = Pt(4)
            q_run = p.add_run(f"Card {i} ({card.get('category', 'Concept')}): {card.get('front', '')}\n")
            q_run.bold = True
            a_run = p.add_run(f"Answer: {card.get('back', '')}")
            a_run.font.color.rgb = RGBColor(0x33, 0x41, 0x55)

    # Optional Quiz Appendix
    if quiz:
        doc.add_heading("Practice MCQ Quiz", level=1)
        answers: list[str] = []
        letters = ["A", "B", "C", "D"]
        for i, q in enumerate(quiz, start=1):
            qp = doc.add_paragraph()
            qp.paragraph_format.space_after = Pt(2)
            qr = qp.add_run(f"Q{i}. {q.get('question', '')}")
            qr.bold = True
            options = q.get("options") or []
            for opt_idx, opt in enumerate(options):
                letter = letters[opt_idx] if opt_idx < len(letters) else str(opt_idx + 1)
                op = doc.add_paragraph(f"    {letter}. {opt}")
                op.paragraph_format.space_after = Pt(1)
            ans_idx = int(q.get("correctIndex", 0))
            ans_letter = letters[ans_idx] if ans_idx < len(letters) else "A"
            answers.append(f"Q{i}: {ans_letter} — {q.get('explanation', '')}")

        doc.add_heading("Answer Key", level=2)
        for line in answers:
            ap = doc.add_paragraph(line)
            ap.paragraph_format.space_after = Pt(2)

    footer_p = doc.add_paragraph()
    footer_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    fr = footer_p.add_run("Generated by StudyPulse AI — Smart Study Assistant")
    fr.font.size = Pt(8.5)
    fr.font.color.rgb = RGBColor(0x88, 0x88, 0x88)

    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def export_pdf_bytes(payload: dict[str, Any]) -> bytes:
    """Render a paginated A4 PDF study packet via PyMuPDF Story + DocumentWriter."""
    notes = payload.get("notes") or {}
    material = payload.get("material") or {}
    flashcards = payload.get("flashcards") or []
    quiz = payload.get("quiz") or []

    esc = html.escape
    title_text = esc(str(notes.get("title") or material.get("title") or "StudyPulse AI Study Notes"))
    difficulty = esc(str(notes.get("difficulty") or "standard").title())
    read_mins = notes.get("estimatedReadMinutes") or 1
    word_count = notes.get("wordCount") or material.get("wordCount") or 0
    source_type = esc(str(material.get("sourceType") or "notes").upper())
    tldr = esc(str(notes.get("tldr") or "").strip())

    html_parts: list[str] = [
        "<!DOCTYPE html><html><head><meta charset='utf-8'><style>",
        """
        body { font-family: sans-serif; color: #1f1b16; font-size: 10.5pt; line-height: 1.48; }
        h1 { color: #92400e; font-size: 20pt; margin: 0 0 4pt 0; }
        .meta { color: #6b5e4c; font-size: 9pt; margin-bottom: 14pt; border-bottom: 1px solid #e4dac4; padding-bottom: 8pt; }
        .tldr { background-color: #fef3c7; border-left: 4px solid #b45309; padding: 10pt 12pt; margin-bottom: 16pt; }
        .tldr-label { font-weight: bold; color: #92400e; display: block; margin-bottom: 3pt; }
        h2 { color: #1f1b16; font-size: 13.5pt; margin: 16pt 0 6pt 0; border-bottom: 1px solid #e4dac4; padding-bottom: 3pt; }
        h3 { color: #0f766e; font-size: 11.5pt; margin: 12pt 0 4pt 0; }
        .badge { color: #6b5e4c; font-size: 8.5pt; font-weight: normal; }
        table { width: 100%; border-collapse: collapse; margin: 8pt 0 14pt 0; font-size: 9.5pt; }
        th { background-color: #b45309; color: #ffffff; text-align: left; padding: 6pt 8pt; border: 1px solid #b45309; }
        td { padding: 5pt 8pt; border: 1px solid #e4dac4; vertical-align: top; }
        tr.alt td { background-color: #f7f3ea; }
        ul { margin: 4pt 0 8pt 16pt; padding: 0; }
        li { margin-bottom: 3pt; }
        .takeaway { background-color: #ccfbf1; border-left: 3px solid #0f766e; padding: 6pt 10pt; margin: 6pt 0 12pt 0; font-size: 9.8pt; }
        .check-item { margin: 3pt 0; }
        .card-box { border: 1px solid #e4dac4; padding: 6pt 9pt; margin-bottom: 6pt; background-color: #fffdf8; }
        .q-block { margin-bottom: 9pt; }
        .footer { color: #766a59; font-size: 8.5pt; text-align: center; margin-top: 18pt; }
        """,
        "</style></head><body>",
        f"<h1>{title_text}</h1>",
        (
            f"<div class='meta'>StudyPulse AI Packet &nbsp;|&nbsp; Source: {source_type} &nbsp;|&nbsp; "
            f"Depth: {difficulty} &nbsp;|&nbsp; {word_count} words &nbsp;|&nbsp; ~{read_mins} min read</div>"
        ),
    ]

    if tldr:
        html_parts.append(f"<div class='tldr'><span class='tldr-label'>TL;DR Summary</span>{tldr}</div>")

    key_terms = notes.get("keyTerms") or []
    if key_terms:
        html_parts.append("<h2>Key Concepts &amp; Definitions</h2>")
        html_parts.append("<table><thead><tr><th width='24%'>Concept</th><th width='58%'>Definition</th><th width='18%'>Source</th></tr></thead><tbody>")
        for idx, term in enumerate(key_terms):
            cls = " class='alt'" if idx % 2 == 1 else ""
            html_parts.append(
                f"<tr{cls}><td><b>{esc(str(term.get('term', '')))}</b></td>"
                f"<td>{esc(str(term.get('definition', '')))}</td>"
                f"<td>{esc(str(term.get('sourceLabel', '')))}</td></tr>"
            )
        html_parts.append("</tbody></table>")

    sections = notes.get("sections") or []
    if sections:
        html_parts.append("<h2>Structured Study Notes</h2>")
        for sec in sections:
            heading = esc(str(sec.get("heading") or "Topic"))
            src = esc(str(sec.get("sourceLabel") or ""))
            badge = f" <span class='badge'>[{src}]</span>" if src else ""
            html_parts.append(f"<h3>{heading}{badge}</h3>")
            if sec.get("summary"):
                html_parts.append(f"<p>{esc(str(sec['summary']))}</p>")
            bullets = sec.get("bulletPoints") or []
            if bullets:
                html_parts.append("<ul>")
                for b in bullets:
                    html_parts.append(f"<li>{esc(str(b))}</li>")
                html_parts.append("</ul>")
            if sec.get("keyTakeaway"):
                html_parts.append(
                    f"<div class='takeaway'><b>Key Takeaway:</b> {esc(str(sec['keyTakeaway']))}</div>"
                )

    checklist = notes.get("quickReviewChecklist") or []
    if checklist:
        html_parts.append("<h2>Active Recall Checklist</h2>")
        for item in checklist:
            html_parts.append(f"<div class='check-item'>[ ] {esc(str(item))}</div>")

    if flashcards:
        html_parts.append("<h2>Flashcards Summary</h2>")
        for idx, card in enumerate(flashcards, start=1):
            html_parts.append(
                f"<div class='card-box'><b>Card {idx} ({esc(str(card.get('category', 'Concept')))}):</b> "
                f"{esc(str(card.get('front', '')))}<br/>"
                f"<i>Answer:</i> {esc(str(card.get('back', '')))}</div>"
            )

    if quiz:
        letters = ["A", "B", "C", "D"]
        html_parts.append("<h2>Practice MCQ Quiz</h2>")
        answers: list[str] = []
        for idx, q in enumerate(quiz, start=1):
            html_parts.append(f"<div class='q-block'><b>Q{idx}. {esc(str(q.get('question', '')))}</b><ul>")
            for opt_idx, opt in enumerate(q.get("options") or []):
                letter = letters[opt_idx] if opt_idx < len(letters) else str(opt_idx + 1)
                html_parts.append(f"<li><b>{letter}.</b> {esc(str(opt))}</li>")
            html_parts.append("</ul></div>")
            ans_idx = int(q.get("correctIndex", 0))
            ans_letter = letters[ans_idx] if ans_idx < len(letters) else "A"
            answers.append(f"<b>Q{idx}: {ans_letter}</b> — {esc(str(q.get('explanation', '')))}")

        html_parts.append("<h3>Answer Key</h3>")
        for ans in answers:
            html_parts.append(f"<div class='check-item'>{ans}</div>")

    html_parts.append("<div class='footer'>Generated by StudyPulse AI — Smart Study Assistant</div></body></html>")
    full_html = "".join(html_parts)

    buf = io.BytesIO()
    story = pymupdf.Story(html=full_html)
    writer = pymupdf.DocumentWriter(buf)
    mediabox = pymupdf.paper_rect("a4")
    where = mediabox + (42, 46, -42, -46)

    more = True
    while more:
        device = writer.begin_page(mediabox)
        more, _ = story.place(where)
        story.draw(device, None)
        writer.end_page()
    writer.close()
    return buf.getvalue()
