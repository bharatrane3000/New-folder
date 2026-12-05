"""Multi-format educational document extractor (PDF, DOCX, PPTX, legacy PPT, TXT, MD)."""

from __future__ import annotations

import os
import re
import shutil
import struct
import subprocess
import tempfile
import time
from pathlib import Path
from typing import Any

import pymupdf
from docx import Document as DocxDocument
from pptx import Presentation

SUPPORTED_EXTENSIONS = {".pdf", ".docx", ".pptx", ".ppt", ".txt", ".md", ".markdown"}


def clean_text(raw: str) -> str:
    """Normalize whitespace and control characters while preserving paragraph breaks."""
    if not raw:
        return ""
    text = raw.replace("\r\n", "\n").replace("\r", "\n").replace("\x0b", "\n").replace("\xa0", " ")
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in text.split("\n")]
    normalized: list[str] = []
    blank_run = 0
    for line in lines:
        if not line:
            blank_run += 1
            if blank_run <= 1 and normalized:
                normalized.append("")
        else:
            blank_run = 0
            normalized.append(line)
    return "\n".join(normalized).strip()


def _build_material(
    *,
    source_type: str,
    title: str,
    sections: list[dict[str, str]],
    url: str | None = None,
) -> dict[str, Any]:
    cleaned_sections: list[dict[str, str]] = []
    for idx, sec in enumerate(sections, start=1):
        sec_text = clean_text(sec.get("text", ""))
        if not sec_text:
            continue
        label = (sec.get("label") or f"Section {idx}").strip()
        cleaned_sections.append({"label": label, "text": sec_text})

    full_text = "\n\n".join(f"[{s['label']}]\n{s['text']}" for s in cleaned_sections).strip()
    plain_text_len = len(re.sub(r"\s+", "", "".join(s["text"] for s in cleaned_sections)))
    if plain_text_len < 25:
        raise ValueError(
            "Extracted document contains too little readable text (< 25 characters). "
            "If this is a scanned or image-only PDF, run OCR before uploading."
        )

    words = re.findall(r"\b[\w'-]+\b", " ".join(s["text"] for s in cleaned_sections))
    return {
        "id": f"mat-{int(time.time() * 1000)}",
        "sourceType": source_type,
        "title": title.strip() or "Untitled Study Material",
        "url": url,
        "sections": cleaned_sections,
        "text": full_text,
        "wordCount": len(words),
        "charCount": len(full_text),
    }


def extract_pdf(file_path: str, title: str) -> dict[str, Any]:
    """Extract text page-by-page using PyMuPDF and guard against scanned image-only PDFs."""
    sections: list[dict[str, str]] = []
    doc = pymupdf.open(file_path)
    try:
        if len(doc) == 0:
            raise ValueError("PDF file has zero pages.")
        total_non_ws = 0
        for page_index, page in enumerate(doc, start=1):
            raw_text = page.get_text("text") or ""
            cleaned = clean_text(raw_text)
            total_non_ws += len(re.sub(r"\s+", "", cleaned))
            if cleaned:
                sections.append({"label": f"Page {page_index}", "text": cleaned})

        if total_non_ws < 25:
            raise ValueError(
                "This PDF appears to be scanned or image-only (fewer than 25 readable characters found). "
                "Please upload a text-selectable PDF or run OCR first."
            )
    finally:
        doc.close()

    return _build_material(source_type="pdf", title=title, sections=sections)


def extract_docx(file_path: str, title: str) -> dict[str, Any]:
    """Extract headings, paragraphs, and tables in exact reading order via python-docx."""
    doc = DocxDocument(file_path)
    sections: list[dict[str, str]] = []
    current_label = "Document Overview"
    current_chunks: list[str] = []

    def flush_section() -> None:
        nonlocal current_chunks
        joined = clean_text("\n".join(current_chunks))
        if joined:
            sections.append({"label": current_label, "text": joined})
        current_chunks = []

    para_map = {p._element: p for p in doc.paragraphs}
    table_map = {t._element: t for t in doc.tables}

    for child in doc.element.body:
        tag = child.tag.rsplit("}", 1)[-1]
        if tag == "p" and child in para_map:
            para = para_map[child]
            text = clean_text(para.text)
            if not text:
                continue
            style_name = (para.style.name if para.style else "") or ""
            if style_name.lower().startswith("heading") or style_name.lower() == "title":
                flush_section()
                current_label = text[:100]
            else:
                current_chunks.append(text)
        elif tag == "tbl" and child in table_map:
            table = table_map[child]
            table_rows: list[str] = []
            for row in table.rows:
                cells = [clean_text(cell.text).replace("\n", " ") for cell in row.cells]
                non_empty = [c for c in cells if c]
                if non_empty:
                    table_rows.append(" | ".join(non_empty))
            if table_rows:
                current_chunks.append("\n".join(table_rows))

    flush_section()
    return _build_material(source_type="docx", title=title, sections=sections)


def _extract_shape_text(shape: Any, title_shape_id: int | None) -> list[str]:
    """Recursively collect text, tables, and grouped shapes from a PPTX slide shape."""
    lines: list[str] = []
    if title_shape_id is not None and getattr(shape, "shape_id", None) == title_shape_id:
        return lines

    if getattr(shape, "has_text_frame", False) and shape.text_frame:
        text = clean_text(shape.text_frame.text)
        if text:
            lines.append(text)

    if getattr(shape, "has_table", False) and shape.table:
        for row in shape.table.rows:
            cells = [clean_text(cell.text).replace("\n", " ") for cell in row.cells]
            non_empty = [c for c in cells if c]
            if non_empty:
                lines.append(" | ".join(non_empty))

    if getattr(shape, "shape_type", None) == 6 and hasattr(shape, "shapes"):
        for sub_shape in shape.shapes:
            lines.extend(_extract_shape_text(sub_shape, None))

    return lines


def extract_pptx(file_path: str, title: str, source_type: str = "pptx") -> dict[str, Any]:
    """Extract slide titles, body text, tables, and speaker notes using python-pptx."""
    prs = Presentation(file_path)
    sections: list[dict[str, str]] = []

    for slide_idx, slide in enumerate(prs.slides, start=1):
        title_shape = slide.shapes.title
        title_shape_id = getattr(title_shape, "shape_id", None) if title_shape is not None else None
        slide_title = clean_text(title_shape.text) if title_shape is not None else ""
        label = f"Slide {slide_idx}: {slide_title[:80]}" if slide_title else f"Slide {slide_idx}"

        parts: list[str] = []
        if slide_title:
            parts.append(slide_title)

        for shape in slide.shapes:
            parts.extend(_extract_shape_text(shape, title_shape_id))

        if getattr(slide, "has_notes_slide", False):
            try:
                notes_tf = slide.notes_slide.notes_text_frame
                notes_text = clean_text(notes_tf.text) if notes_tf else ""
                if notes_text:
                    parts.append(f"Speaker Notes: {notes_text}")
            except Exception:
                pass

        joined = clean_text("\n".join(parts))
        if joined:
            sections.append({"label": label, "text": joined})

    return _build_material(source_type=source_type, title=title, sections=sections)


# ---------------------------------------------------------------------------
# Pure-Python MS-CFB (.ppt) binary fallback parser
# ---------------------------------------------------------------------------

CFB_SIGNATURE = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"
ENDOFCHAIN = 0xFFFFFFFE
FREESECT = 0xFFFFFFFF


def _read_cfb_stream_bytes(data: bytes, start_sector: int, size: int, sector_size: int, fat: list[int]) -> bytes:
    """Follow a FAT chain inside an MS-CFB container to reconstruct a stream."""
    chunks: list[bytes] = []
    sec = start_sector
    visited: set[int] = set()
    remaining = size
    while sec not in (ENDOFCHAIN, FREESECT) and sec >= 0 and sec not in visited and remaining > 0:
        visited.add(sec)
        offset = (sec + 1) * sector_size
        if offset >= len(data):
            break
        take = min(sector_size, remaining, len(data) - offset)
        chunks.append(data[offset : offset + take])
        remaining -= take
        sec = fat[sec] if sec < len(fat) else ENDOFCHAIN
    return b"".join(chunks)


def _extract_cfb_powerpoint_stream(ppt_bytes: bytes) -> bytes:
    """Locate and read the 'PowerPoint Document' stream from an MS-CFB .ppt file."""
    if len(ppt_bytes) < 512 or ppt_bytes[:8] != CFB_SIGNATURE:
        raise ValueError("Invalid legacy .ppt Compound File Binary header.")

    sector_shift = struct.unpack_from("<H", ppt_bytes, 30)[0]
    mini_sector_shift = struct.unpack_from("<H", ppt_bytes, 32)[0]
    sector_size = 1 << sector_shift
    mini_sector_size = 1 << mini_sector_shift

    num_fat_sectors = struct.unpack_from("<I", ppt_bytes, 44)[0]
    first_dir_sector = struct.unpack_from("<I", ppt_bytes, 48)[0]
    mini_cutoff = struct.unpack_from("<I", ppt_bytes, 56)[0]
    first_mini_fat_sector = struct.unpack_from("<I", ppt_bytes, 60)[0]
    num_mini_fat_sectors = struct.unpack_from("<I", ppt_bytes, 64)[0]
    first_difat_sector = struct.unpack_from("<I", ppt_bytes, 68)[0]
    num_difat_sectors = struct.unpack_from("<I", ppt_bytes, 72)[0]

    difat_entries = list(struct.unpack_from("<109I", ppt_bytes, 76))
    fat_sectors: list[int] = [s for s in difat_entries if s not in (FREESECT, ENDOFCHAIN)]

    difat_sec = first_difat_sector
    for _ in range(num_difat_sectors):
        if difat_sec in (FREESECT, ENDOFCHAIN):
            break
        off = (difat_sec + 1) * sector_size
        if off + sector_size > len(ppt_bytes):
            break
        count = (sector_size // 4) - 1
        vals = struct.unpack_from(f"<{count}I", ppt_bytes, off)
        fat_sectors.extend(s for s in vals if s not in (FREESECT, ENDOFCHAIN))
        difat_sec = struct.unpack_from("<I", ppt_bytes, off + count * 4)[0]

    fat_sectors = fat_sectors[:num_fat_sectors]
    fat: list[int] = []
    entries_per_sector = sector_size // 4
    for sec in fat_sectors:
        off = (sec + 1) * sector_size
        if off + sector_size <= len(ppt_bytes):
            fat.extend(struct.unpack_from(f"<{entries_per_sector}I", ppt_bytes, off))

    # Directory stream
    dir_chunks: list[bytes] = []
    sec = first_dir_sector
    seen: set[int] = set()
    while sec not in (ENDOFCHAIN, FREESECT) and sec not in seen:
        seen.add(sec)
        off = (sec + 1) * sector_size
        if off + sector_size > len(ppt_bytes):
            break
        dir_chunks.append(ppt_bytes[off : off + sector_size])
        sec = fat[sec] if sec < len(fat) else ENDOFCHAIN
    dir_bytes = b"".join(dir_chunks)

    root_entry: tuple[int, int] | None = None
    target_entry: tuple[int, int] | None = None
    for idx in range(len(dir_bytes) // 128):
        entry = dir_bytes[idx * 128 : (idx + 1) * 128]
        name_len = struct.unpack_from("<H", entry, 64)[0]
        obj_type = entry[66]
        if name_len < 2 or name_len > 64 or obj_type == 0:
            continue
        name = entry[: name_len - 2].decode("utf-16-le", errors="ignore")
        start_sec = struct.unpack_from("<I", entry, 116)[0]
        stream_size = struct.unpack_from("<Q", entry, 120)[0] & 0xFFFFFFFF
        if idx == 0 and obj_type == 5:
            root_entry = (start_sec, stream_size)
        if name == "PowerPoint Document":
            target_entry = (start_sec, stream_size)
            break

    if target_entry is None:
        raise ValueError("Could not locate 'PowerPoint Document' stream inside legacy .ppt file.")

    target_start, target_size = target_entry
    if target_size >= mini_cutoff or root_entry is None or first_mini_fat_sector in (ENDOFCHAIN, FREESECT):
        return _read_cfb_stream_bytes(ppt_bytes, target_start, target_size, sector_size, fat)

    # Read from Mini-FAT / Mini-Stream
    mini_stream = _read_cfb_stream_bytes(ppt_bytes, root_entry[0], root_entry[1], sector_size, fat)
    mini_fat: list[int] = []
    mf_sec = first_mini_fat_sector
    mf_seen: set[int] = set()
    for _ in range(num_mini_fat_sectors):
        if mf_sec in (ENDOFCHAIN, FREESECT) or mf_sec in mf_seen:
            break
        mf_seen.add(mf_sec)
        off = (mf_sec + 1) * sector_size
        if off + sector_size <= len(ppt_bytes):
            mini_fat.extend(struct.unpack_from(f"<{entries_per_sector}I", ppt_bytes, off))
        mf_sec = fat[mf_sec] if mf_sec < len(fat) else ENDOFCHAIN

    mini_chunks: list[bytes] = []
    msec = target_start
    mseen: set[int] = set()
    rem = target_size
    while msec not in (ENDOFCHAIN, FREESECT) and msec not in mseen and rem > 0:
        mseen.add(msec)
        moff = msec * mini_sector_size
        if moff >= len(mini_stream):
            break
        take = min(mini_sector_size, rem, len(mini_stream) - moff)
        mini_chunks.append(mini_stream[moff : moff + take])
        rem -= take
        msec = mini_fat[msec] if msec < len(mini_fat) else ENDOFCHAIN
    return b"".join(mini_chunks)


def extract_ppt_records_from_stream(stream: bytes) -> list[dict[str, str]]:
    """Walk PowerPoint binary records extracting TextCharsAtom (0x0FA0) and TextBytesAtom (0x0FA8)."""
    slides: list[list[str]] = []
    current_texts: list[str] = []

    def walk(offset: int, end: int) -> None:
        nonlocal current_texts
        pos = offset
        while pos + 8 <= end:
            rec_ver_inst, rec_type, rec_len = struct.unpack_from("<HHI", stream, pos)
            if rec_ver_inst == 0 and rec_type == 0 and rec_len == 0:
                break
            body_start = pos + 8
            body_end = body_start + rec_len
            if body_end > end or rec_len > len(stream):
                break

            rec_ver = rec_ver_inst & 0x000F
            # SlideContainer (0x03EE), MainMaster (0x03F8), NotesContainer (0x03F0)
            if rec_type == 0x03EE:
                if current_texts:
                    slides.append(current_texts)
                    current_texts = []
                walk(body_start, body_end)
            elif rec_ver == 0x000F:
                walk(body_start, body_end)
            elif rec_type == 0x0FA0:  # TextCharsAtom (UTF-16LE)
                decoded = clean_text(stream[body_start:body_end].decode("utf-16-le", errors="ignore"))
                if decoded and decoded not in current_texts:
                    current_texts.append(decoded)
            elif rec_type == 0x0FA8:  # TextBytesAtom (CP1252 / Latin-1)
                decoded = clean_text(stream[body_start:body_end].decode("cp1252", errors="ignore"))
                if decoded and decoded not in current_texts:
                    current_texts.append(decoded)

            pos = body_end

    walk(0, len(stream))
    if current_texts:
        slides.append(current_texts)

    sections: list[dict[str, str]] = []
    for idx, items in enumerate(slides, start=1):
        combined = clean_text("\n".join(items))
        if combined:
            first_line = combined.split("\n", 1)[0][:70]
            label = f"Slide {idx}: {first_line}" if len(slides) > 1 else "Presentation Content"
            sections.append({"label": label, "text": combined})
    return sections


def extract_ppt(file_path: str, title: str) -> dict[str, Any]:
    """Extract legacy .ppt via LibreOffice soffice if available, else pure-Python MS-CFB parsing."""
    soffice = shutil.which("soffice") or shutil.which("libreoffice")
    if soffice:
        with tempfile.TemporaryDirectory() as tmpdir:
            try:
                proc = subprocess.run(
                    [soffice, "--headless", "--convert-to", "pptx", "--outdir", tmpdir, file_path],
                    capture_output=True,
                    text=True,
                    timeout=30,
                    check=False,
                )
                converted = list(Path(tmpdir).glob("*.pptx"))
                if proc.returncode == 0 and converted:
                    return extract_pptx(str(converted[0]), title, source_type="ppt")
            except Exception:
                pass

    raw_bytes = Path(file_path).read_bytes()
    stream = _extract_cfb_powerpoint_stream(raw_bytes)
    sections = extract_ppt_records_from_stream(stream)
    return _build_material(source_type="ppt", title=title, sections=sections)


def extract_text_or_markdown(file_path: str, title: str, source_type: str) -> dict[str, Any]:
    """Extract TXT or MD using multi-encoding fallback (UTF-8 / CP1252 / Latin-1) and heading detection."""
    raw_bytes = Path(file_path).read_bytes()
    decoded: str | None = None
    for encoding in ("utf-8-sig", "utf-8", "cp1252", "latin-1"):
        try:
            decoded = raw_bytes.decode(encoding)
            break
        except UnicodeDecodeError:
            continue

    if decoded is None:
        decoded = raw_bytes.decode("utf-8", errors="replace")

    cleaned = clean_text(decoded)
    sections: list[dict[str, str]] = []
    current_label = "Overview"
    current_lines: list[str] = []

    for line in cleaned.split("\n"):
        md_match = re.match(r"^#{1,4}\s+(.+)$", line)
        bracket_match = re.match(r"^\[([^\]]{2,80})\]$", line)
        if md_match:
            if current_lines:
                sections.append({"label": current_label, "text": "\n".join(current_lines)})
                current_lines = []
            current_label = md_match.group(1).strip()
        elif bracket_match:
            if current_lines:
                sections.append({"label": current_label, "text": "\n".join(current_lines)})
                current_lines = []
            current_label = bracket_match.group(1).strip()
        else:
            current_lines.append(line)

    if current_lines:
        sections.append({"label": current_label, "text": "\n".join(current_lines)})

    return _build_material(source_type=source_type, title=title, sections=sections)


def extract_document(file_path: str, title: str | None = None, ext: str | None = None) -> dict[str, Any]:
    """Dispatch document extraction by file extension."""
    path = Path(file_path)
    if not path.exists():
        raise FileNotFoundError(f"File not found: {file_path}")

    resolved_ext = (ext or path.suffix or "").lower()
    if resolved_ext and not resolved_ext.startswith("."):
        resolved_ext = f".{resolved_ext}"

    resolved_title = title or path.stem or "Uploaded Document"

    if resolved_ext == ".pdf":
        return extract_pdf(str(path), resolved_title)
    if resolved_ext == ".docx":
        return extract_docx(str(path), resolved_title)
    if resolved_ext == ".pptx":
        return extract_pptx(str(path), resolved_title, source_type="pptx")
    if resolved_ext == ".ppt":
        return extract_ppt(str(path), resolved_title)
    if resolved_ext in (".txt", ".md", ".markdown"):
        source_type = "md" if resolved_ext in (".md", ".markdown") else "txt"
        return extract_text_or_markdown(str(path), resolved_title, source_type)

    raise ValueError(
        f"Unsupported file type '{resolved_ext or 'unknown'}'. "
        "Supported formats: PDF, DOCX, PPTX, PPT, TXT, MD."
    )
