"""Unit tests for document extractors, YouTube caption parser, and DOCX/PDF exporters."""

from __future__ import annotations

import io
import json
import struct
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

import pymupdf
from docx import Document as DocxDocument
from pptx import Presentation

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from extractors.document_extractor import extract_document, extract_ppt_records_from_stream  # noqa: E402
from extractors.notes_exporter import export_docx_bytes, export_pdf_bytes  # noqa: E402
from extractors.youtube_extractor import (  # noqa: E402
    _parse_json3_captions,
    _parse_xml_captions,
    extract_video_id,
    extract_youtube_material,
    group_cues_into_segments,
)


def _build_minimal_cfb_with_ppt_stream(ppt_stream: bytes) -> bytes:
    """Construct a valid minimal 512-byte sector MS-CFB container holding 'PowerPoint Document'."""
    sector_size = 512
    # Pad stream >= 4096 bytes so it lives directly in regular FAT sectors (simplifies minimal container)
    padded_len = max(4096, ((len(ppt_stream) + sector_size - 1) // sector_size) * sector_size)
    stream_padded = ppt_stream.ljust(padded_len, b"\x00")
    num_stream_sectors = padded_len // sector_size

    # Sector layout:
    # Sector 0: FAT
    # Sector 1: Directory
    # Sectors 2 .. 2+N-1: PowerPoint Document stream
    fat = [0xFFFFFFFF] * 128
    fat[0] = 0xFFFFFFFD  # FATSEC
    fat[1] = 0xFFFFFFFE  # Directory end of chain
    for idx in range(num_stream_sectors):
        sec_no = 2 + idx
        fat[sec_no] = sec_no + 1 if idx < num_stream_sectors - 1 else 0xFFFFFFFE

    fat_sector = struct.pack("<128I", *fat)

    def make_dir_entry(name: str, obj_type: int, start_sec: int, size: int) -> bytes:
        buf = bytearray(128)
        encoded = (name + "\x00").encode("utf-16-le")
        buf[0 : len(encoded)] = encoded
        struct.pack_into("<H", buf, 64, len(encoded))
        buf[66] = obj_type
        buf[67] = 1  # black node
        struct.pack_into("<III", buf, 68, 0xFFFFFFFF, 0xFFFFFFFF, 1 if obj_type == 5 else 0xFFFFFFFF)
        struct.pack_into("<IQ", buf, 116, start_sec, size)
        return bytes(buf)

    root_entry = make_dir_entry("Root Entry", 5, 0xFFFFFFFE, 0)
    ppt_entry = make_dir_entry("PowerPoint Document", 2, 2, len(stream_padded))
    dir_sector = (root_entry + ppt_entry).ljust(512, b"\x00")

    header = bytearray(512)
    header[0:8] = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"
    struct.pack_into("<HHHHH", header, 24, 0x003E, 0x0003, 0xFFFE, 9, 6)
    struct.pack_into("<9I", header, 40, 0, 1, 1, 0, 4096, 0xFFFFFFFE, 0, 0xFFFFFFFE, 0)
    difat = [0] + [0xFFFFFFFF] * 108
    struct.pack_into("<109I", header, 76, *difat)

    return bytes(header) + fat_sector + dir_sector + stream_padded


class ExtractorAndExporterTests(unittest.TestCase):
    def test_01_extract_video_id_variants(self) -> None:
        self.assertEqual(extract_video_id("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), "dQw4w9WgXcQ")
        self.assertEqual(extract_video_id("youtu.be/aircAruvnKk?t=15"), "aircAruvnKk")
        self.assertEqual(extract_video_id("https://youtube.com/shorts/abcDEF12345"), "abcDEF12345")
        self.assertEqual(extract_video_id("youtube.com/embed/xyz12345678"), "xyz12345678")
        self.assertEqual(extract_video_id("https://www.youtube.com/live/liveID12345?feature=share"), "liveID12345")
        with self.assertRaises(ValueError):
            extract_video_id("https://example.com/watch?v=dQw4w9WgXcQ")

    def test_02_group_cues_into_segments(self) -> None:
        cues = [
            {"start": 0.0, "text": "Introduction to gradient descent."},
            {"start": 20.0, "text": "We compute partial derivatives of the loss."},
            {"start": 50.0, "text": "Learning rate controls step size."},
            {"start": 100.0, "text": "Momentum accelerates convergence."},
        ]
        segments = group_cues_into_segments(cues, segment_seconds=45)
        self.assertEqual(len(segments), 3)
        self.assertEqual(segments[0]["label"], "00:00")
        self.assertEqual(segments[1]["label"], "00:50")
        self.assertEqual(segments[2]["label"], "01:40")

    def test_03_parse_json3_and_xml_captions(self) -> None:
        json3_payload = json.dumps(
            {
                "events": [
                    {"tStartMs": 1000, "dDurationMs": 2000, "segs": [{"utf8": "ATP &amp; ADP "}]},
                    {"tStartMs": 4000, "dDurationMs": 2000, "segs": [{"utf8": "fuel cells."}]},
                ]
            }
        )
        cues_j = _parse_json3_captions(json3_payload)
        self.assertEqual(len(cues_j), 2)
        self.assertEqual(cues_j[0]["text"], "ATP & ADP")

        xml_payload = '<transcript><text start="0.5" dur="2.0">First &amp; foremost</text></transcript>'
        cues_x = _parse_xml_captions(xml_payload)
        self.assertEqual(len(cues_x), 1)
        self.assertEqual(cues_x[0]["text"], "First & foremost")

    @patch("extractors.youtube_extractor.requests.Session")
    def test_04_extract_youtube_material_mocked_innertube(self, mock_session_cls: MagicMock) -> None:
        session = mock_session_cls.return_value
        embed_resp = MagicMock(status_code=200, text='<title>MIT Lecture - YouTube</title>"INNERTUBE_API_KEY":"TESTKEY123"')
        player_resp = MagicMock(status_code=200)
        player_resp.json.return_value = {
            "videoDetails": {"title": "Linear Algebra Lecture 1"},
            "captions": {
                "playerCaptionsTracklistRenderer": {
                    "captionTracks": [
                        {
                            "languageCode": "en",
                            "baseUrl": "https://www.youtube.com/api/timedtext?v=test1234567",
                        }
                    ]
                }
            },
        }
        caption_resp = MagicMock(
            status_code=200,
            text=json.dumps(
                {
                    "events": [
                        {"tStartMs": 0, "dDurationMs": 4000, "segs": [{"utf8": "Matrices represent linear transformations."}]},
                        {"tStartMs": 48000, "dDurationMs": 4000, "segs": [{"utf8": "Eigenvalues scale eigenvectors cleanly."}]},
                    ]
                }
            ),
        )
        session.get.side_effect = [embed_resp, caption_resp]
        session.post.return_value = player_resp

        material = extract_youtube_material("https://youtu.be/test1234567")
        self.assertEqual(material["sourceType"], "youtube")
        self.assertEqual(material["title"], "Linear Algebra Lecture 1")
        self.assertEqual(len(material["sections"]), 2)
        self.assertEqual(material["sections"][0]["label"], "00:00")
        self.assertEqual(material["sections"][1]["label"], "00:48")

    def test_05_extract_pdf_text_and_scanned_guard(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            text_pdf = Path(tmpdir) / "notes.pdf"
            doc = pymupdf.open()
            page = doc.new_page()
            page.insert_text((72, 72), "Thermodynamics First Law states that energy is conserved in closed systems.")
            doc.save(str(text_pdf))
            doc.close()

            mat = extract_document(str(text_pdf))
            self.assertEqual(mat["sourceType"], "pdf")
            self.assertEqual(mat["sections"][0]["label"], "Page 1")
            self.assertIn("Thermodynamics", mat["text"])

            scanned_pdf = Path(tmpdir) / "scanned.pdf"
            empty_doc = pymupdf.open()
            empty_doc.new_page()
            empty_doc.save(str(scanned_pdf))
            empty_doc.close()

            with self.assertRaises(ValueError):
                extract_document(str(scanned_pdf))

    def test_06_extract_docx_reading_order_with_tables(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            docx_path = Path(tmpdir) / "syllabus.docx"
            doc = DocxDocument()
            doc.add_heading("Database Normalization", level=1)
            doc.add_paragraph("First Normal Form eliminates repeating groups in relational tables.")
            tbl = doc.add_table(rows=2, cols=2)
            tbl.cell(0, 0).text = "Form"
            tbl.cell(0, 1).text = "Rule"
            tbl.cell(1, 0).text = "3NF"
            tbl.cell(1, 1).text = "No transitive dependencies"
            doc.save(str(docx_path))

            mat = extract_document(str(docx_path))
            self.assertEqual(mat["sourceType"], "docx")
            self.assertEqual(mat["sections"][0]["label"], "Database Normalization")
            self.assertIn("3NF | No transitive dependencies", mat["sections"][0]["text"])

    def test_07_extract_pptx_slides_tables_notes(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            pptx_path = Path(tmpdir) / "deck.pptx"
            prs = Presentation()
            slide = prs.slides.add_slide(prs.slide_layouts[1])
            slide.shapes.title.text = "TCP Congestion Control"
            slide.placeholders[1].text = "Slow start doubles cwnd every round-trip time until threshold."
            tbl_shape = slide.shapes.add_table(2, 2, 100000, 3000000, 4000000, 1000000)
            tbl_shape.table.cell(0, 0).text = "Phase"
            tbl_shape.table.cell(0, 1).text = "Growth"
            tbl_shape.table.cell(1, 0).text = "AIMD"
            tbl_shape.table.cell(1, 1).text = "Linear increase"
            slide.notes_slide.notes_text_frame.text = "Mention packet loss triggers multiplicative decrease."
            prs.save(str(pptx_path))

            mat = extract_document(str(pptx_path))
            self.assertEqual(mat["sourceType"], "pptx")
            self.assertEqual(mat["sections"][0]["label"], "Slide 1: TCP Congestion Control")
            self.assertIn("AIMD | Linear increase", mat["text"])
            self.assertIn("Speaker Notes: Mention packet loss", mat["text"])

    def test_08_extract_ppt_cfb_text_records(self) -> None:
        def make_atom(rec_type: int, payload: bytes) -> bytes:
            return struct.pack("<HHI", 0x0000, rec_type, len(payload)) + payload

        def make_container(rec_type: int, inner: bytes) -> bytes:
            return struct.pack("<HHI", 0x000F, rec_type, len(inner)) + inner

        slide1 = make_container(
            0x03EE,
            make_atom(0x0FA0, "Photosynthesis Light Reactions".encode("utf-16-le"))
            + make_atom(0x0FA8, b"Chlorophyll absorbs photons in thylakoid membranes."),
        )
        slide2 = make_container(
            0x03EE,
            make_atom(0x0FA0, "Calvin Cycle Carbon Fixation".encode("utf-16-le")),
        )
        stream = slide1 + slide2

        sections = extract_ppt_records_from_stream(stream)
        self.assertEqual(len(sections), 2)
        self.assertIn("Chlorophyll absorbs photons", sections[0]["text"])

        cfb_bytes = _build_minimal_cfb_with_ppt_stream(stream)
        with tempfile.TemporaryDirectory() as tmpdir:
            ppt_path = Path(tmpdir) / "legacy.ppt"
            ppt_path.write_bytes(cfb_bytes)
            mat = extract_document(str(ppt_path))
            self.assertEqual(mat["sourceType"], "ppt")
            self.assertIn("Calvin Cycle Carbon Fixation", mat["text"])

    def test_09_extract_txt_and_markdown_encodings(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            txt_path = Path(tmpdir) / "cp1252.txt"
            txt_path.write_bytes("Café economics — supply and demand determine equilibrium price.".encode("cp1252"))
            mat = extract_document(str(txt_path))
            self.assertEqual(mat["sourceType"], "txt")
            self.assertIn("Café economics", mat["text"])

    def test_10_export_docx_roundtrip(self) -> None:
        sample_payload = {
            "format": "docx",
            "material": {"sourceType": "text", "title": "Compiler Design", "wordCount": 320},
            "notes": {
                "title": "Compiler Design",
                "difficulty": "standard",
                "tldr": "Compilers translate high-level source code into optimized machine instructions.",
                "estimatedReadMinutes": 2,
                "wordCount": 320,
                "keyTerms": [{"term": "Lexer", "definition": "Breaks source characters into tokens.", "sourceLabel": "Part 1"}],
                "sections": [
                    {
                        "heading": "Lexical Analysis",
                        "sourceLabel": "Part 1",
                        "summary": "Scans input stream using finite automata.",
                        "bulletPoints": ["Produces token stream", "Strips whitespace and comments"],
                        "keyTakeaway": "Regular expressions define token patterns.",
                    }
                ],
                "quickReviewChecklist": ["Explain DFA vs NFA in lexical scanning."],
            },
            "flashcards": [{"category": "Definition", "front": "What does a Lexer do?", "back": "Converts characters to tokens."}],
            "quiz": [
                {
                    "question": "Which phase converts characters into tokens?",
                    "options": ["Lexer", "Parser", "Linker", "Assembler"],
                    "correctIndex": 0,
                    "explanation": "Lexical analysis produces tokens.",
                }
            ],
        }

        docx_bytes = export_docx_bytes(sample_payload)
        self.assertTrue(docx_bytes.startswith(b"PK"))
        doc = DocxDocument(io.BytesIO(docx_bytes))
        joined = "\n".join(p.text for p in doc.paragraphs)
        self.assertIn("Compiler Design", joined)
        self.assertIn("Lexical Analysis", joined)
        self.assertIn("What does a Lexer do?", joined)

    def test_11_export_pdf_roundtrip(self) -> None:
        payload = {
            "format": "pdf",
            "material": {"sourceType": "pdf", "title": "Operating Systems", "wordCount": 450},
            "notes": {
                "title": "Operating Systems",
                "difficulty": "deep",
                "tldr": "Operating systems manage CPU scheduling, virtual memory, and I/O devices.",
                "estimatedReadMinutes": 3,
                "wordCount": 450,
                "keyTerms": [{"term": "Paging", "definition": "Maps virtual pages to physical frames.", "sourceLabel": "Page 1"}],
                "sections": [
                    {
                        "heading": "Virtual Memory",
                        "sourceLabel": "Page 1",
                        "summary": "Isolates process address spaces.",
                        "bulletPoints": ["TLB caches page table translations", "Page faults load missing frames"],
                        "keyTakeaway": "Paging prevents external fragmentation.",
                    }
                ],
                "quickReviewChecklist": ["Trace a TLB miss and page table walk."],
            },
            "flashcards": [],
            "quiz": [],
        }

        pdf_bytes = export_pdf_bytes(payload)
        self.assertTrue(pdf_bytes.startswith(b"%PDF-"))
        pdf_doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
        try:
            self.assertGreaterEqual(len(pdf_doc), 1)
            full_text = "\n".join(page.get_text("text") for page in pdf_doc)
            self.assertIn("Operating Systems", full_text)
            self.assertIn("Virtual Memory", full_text)
            self.assertIn("Paging prevents external fragmentation", full_text)
        finally:
            pdf_doc.close()


if __name__ == "__main__":
    unittest.main()
