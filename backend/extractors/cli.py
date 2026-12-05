"""CLI bridge invoked by Node.js backend for document/YouTube extraction and DOCX/PDF export."""

from __future__ import annotations

import argparse
import base64
import json
import sys
from pathlib import Path

# Ensure workspace root / extractors package resolves regardless of invocation path
CURRENT_DIR = Path(__file__).resolve().parent
BACKEND_DIR = CURRENT_DIR.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from extractors.document_extractor import extract_document  # noqa: E402
from extractors.notes_exporter import export_docx_bytes, export_pdf_bytes, safe_filename  # noqa: E402
from extractors.youtube_extractor import extract_youtube_material  # noqa: E402


def _configure_stdio() -> None:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    _configure_stdio()
    parser = argparse.ArgumentParser(description="StudyPulse AI Python Extractor & Exporter CLI")
    subparsers = parser.add_subparsers(dest="command", required=True)

    doc_p = subparsers.add_parser("document", help="Extract text and sections from an uploaded document")
    doc_p.add_argument("--file", required=True, help="Path to the uploaded document")
    doc_p.add_argument("--title", required=False, default=None, help="Original document title")
    doc_p.add_argument("--ext", required=False, default=None, help="Explicit file extension")

    yt_p = subparsers.add_parser("youtube", help="Extract metadata and segmented captions from YouTube")
    yt_p.add_argument("--url", required=True, help="YouTube URL")

    subparsers.add_parser("export", help="Generate DOCX or PDF bytes from stdin JSON payload")

    args = parser.parse_args(argv)

    try:
        if args.command == "document":
            material = extract_document(args.file, title=args.title, ext=args.ext)
            print(json.dumps({"ok": True, "material": material}, ensure_ascii=False))
            return 0

        if args.command == "youtube":
            material = extract_youtube_material(args.url)
            print(json.dumps({"ok": True, "material": material}, ensure_ascii=False))
            return 0

        if args.command == "export":
            raw_stdin = sys.stdin.read()
            payload = json.loads(raw_stdin) if raw_stdin.strip() else {}
            fmt = str(payload.get("format", "docx")).lower().strip()
            notes = payload.get("notes") or {}
            material = payload.get("material") or {}
            title = notes.get("title") or material.get("title") or "studypulse-notes"

            if fmt == "docx":
                raw_bytes = export_docx_bytes(payload)
                mime_type = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                filename = safe_filename(title, "docx")
            elif fmt == "pdf":
                raw_bytes = export_pdf_bytes(payload)
                mime_type = "application/pdf"
                filename = safe_filename(title, "pdf")
            else:
                raise ValueError(f"Unsupported export format: {fmt}")

            encoded = base64.b64encode(raw_bytes).decode("ascii")
            print(
                json.dumps(
                    {
                        "ok": True,
                        "filename": filename,
                        "mimeType": mime_type,
                        "dataBase64": encoded,
                    }
                )
            )
            return 0

        raise ValueError(f"Unknown command: {args.command}")
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
