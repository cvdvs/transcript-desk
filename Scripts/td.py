#!/usr/bin/env python3
"""Look up Transcript Desk notes from the command line (made for Claude).

  td.py show td:ID [td:ID ...]   everything about one or more notes
  td.py show ID --no-transcript  skip the transcript (long videos)
  td.py list [--folder NAME] [--todo | --done] [--shots] [--limit N]
  td.py search WORDS             titles, summaries, transcripts, your notes

IDs come from the app's "copy for claude" buttons (td:xxxx-xxxx). The
"td:" prefix is optional, and any unique start of an ID works.
Reads the app's own data folder (../data next to this script). Read-only.
"""

import argparse
import json
import sys
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
NOTES = DATA / "notes"
MEDIA = DATA / "media"


def load_all():
    notes = []
    for f in NOTES.glob("*.json"):
        try:
            notes.append(json.loads(f.read_text("utf8")))
        except Exception:
            pass
    notes.sort(key=lambda n: n.get("createdAt") or "", reverse=True)
    return notes


def books_by_note():
    try:
        books = json.loads((DATA / "books.json").read_text("utf8"))
    except Exception:
        return {}
    out = {}
    for b in books if isinstance(books, list) else []:
        nid = (b.get("source") or {}).get("noteId")
        if nid:
            out.setdefault(nid, []).append(b)
    return out


def resolve(ref, notes):
    ref = ref.strip().strip(",").removeprefix("td:")
    exact = [n for n in notes if n["id"] == ref]
    if exact:
        return exact[0], None
    hits = [n for n in notes if n["id"].startswith(ref)]
    if len(hits) == 1:
        return hits[0], None
    return None, ("no note with that id" if not hits else f"ambiguous, matches {len(hits)} notes")


def ts(sec):
    sec = int(sec or 0)
    h, m, s = sec // 3600, sec % 3600 // 60, sec % 60
    return f"{h}:{m:02}:{s:02}" if h else f"{m:02}:{s:02}"


def meta_line(n):
    src = n.get("source") or {}
    bits = [
        src.get("platform") or n.get("kind") or src.get("type"),
        src.get("uploader") and f"by {src['uploader']}",
        n.get("duration") and ts(n["duration"]),
        (n.get("createdAt") or "")[:10],
        n.get("folder") and f"folder: {n['folder']}",
        "done" if n.get("done") else "to do",
    ]
    return " · ".join(b for b in bits if b)


def transcript_text(n):
    if n.get("body"):
        return n["body"]
    segs = (n.get("transcript") or {}).get("segments") or []
    chapters = list(n.get("chapters") or [])
    lines, ci = [], 0
    # group into ~30s paragraphs with a timestamp each
    block, start = [], None
    for s in segs:
        while ci < len(chapters) and chapters[ci]["start"] <= s["start"]:
            if block:
                lines.append(f"[{ts(start)}] " + " ".join(block))
                block, start = [], None
            lines.append(f"\n### {chapters[ci]['title']} ({ts(chapters[ci]['start'])})")
            ci += 1
        if start is None:
            start = s["start"]
        block.append(s["text"].strip())
        if s["end"] - start > 30:
            lines.append(f"[{ts(start)}] " + " ".join(block))
            block, start = [], None
    if block:
        lines.append(f"[{ts(start)}] " + " ".join(block))
    return "\n".join(lines)


def show(n, books, with_transcript=True):
    src = n.get("source") or {}
    out = [f"# {n.get('title') or 'Untitled'}", "", f"td:{n['id']} · {meta_line(n)}"]
    if src.get("url"):
        out.append(f"source: {src['url']}")
    if n.get("status") != "ready":
        out.append(f"status: {n.get('status')} {n.get('error') or ''}".rstrip())
    if n.get("intent") or n.get("myNotes"):
        out += ["", "## My notes (the user's own)"]
        if n.get("intent"):
            out.append(f"How I'll use it: {n['intent']}")
        if n.get("myNotes"):
            out += ["", n["myNotes"]]
    shots = n.get("shots") or []
    if shots:
        out += ["", f"## Screenshots ({len(shots)}), open these image files to see them"]
        out += [str(MEDIA / f"{n['id']}.{s['file']}") for s in shots]
    if (n.get("summary") or {}).get("text"):
        out += ["", "## Summary", n["summary"]["text"].strip()]
    if (n.get("research") or {}).get("text"):
        out += ["", "## Research pack", n["research"]["text"].strip()]
    if books.get(n["id"]):
        out += ["", "## Books mentioned (in her reading list)"]
        out += [f"- {b.get('title')}, {b.get('author') or 'unknown author'}" + (" (read)" if b.get("read") else "") for b in books[n["id"]]]
    if (n.get("translation") or {}).get("text"):
        out += ["", "(A RO⇄EN translation also exists; ask td.py for it if needed.)"]
    if with_transcript:
        text = transcript_text(n)
        if text:
            out += ["", "## Text" if n.get("body") else "## Transcript", text]
    return "\n".join(out)


def row(n):
    shots = len(n.get("shots") or [])
    extra = [f"{shots} screenshots" if shots else "", "research" if n.get("research") else ""]
    line = f"td:{n['id']}  {'✓' if n.get('done') else '·'}  {(n.get('title') or 'Untitled')[:70]}  ({meta_line(n)})"
    extra = ", ".join(e for e in extra if e)
    if extra:
        line += f"  [{extra}]"
    if n.get("intent"):
        line += f"\n      intent: {n['intent']}"
    return line


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("show")
    s.add_argument("ids", nargs="+")
    s.add_argument("--no-transcript", action="store_true")
    l = sub.add_parser("list")
    l.add_argument("--folder")
    l.add_argument("--todo", action="store_true")
    l.add_argument("--done", action="store_true")
    l.add_argument("--shots", action="store_true")
    l.add_argument("--limit", type=int, default=200)
    q = sub.add_parser("search")
    q.add_argument("words", nargs="+")
    a = ap.parse_args()

    notes = load_all()
    if a.cmd == "show":
        books = books_by_note()
        parts = []
        for ref in a.ids:
            n, err = resolve(ref, notes)
            parts.append(show(n, books, not a.no_transcript) if n else f"# {ref}\n{err}")
        print("\n\n---\n\n".join(parts))
    elif a.cmd == "list":
        rows = [
            n for n in notes
            if (not a.folder or (n.get("folder") or "").lower() == a.folder.lower())
            and (not a.todo or not n.get("done"))
            and (not a.done or n.get("done"))
            and (not a.shots or n.get("shots"))
        ]
        print(f"{len(rows)} notes")
        print("\n".join(row(n) for n in rows[: a.limit]))
    else:
        q = " ".join(a.words).lower()
        hits = []
        for n in notes:
            hay = " ".join([
                n.get("title") or "", n.get("intent") or "", n.get("myNotes") or "",
                (n.get("summary") or {}).get("text") or "", n.get("body") or "",
                " ".join(s.get("text", "") for s in (n.get("transcript") or {}).get("segments") or []),
                (n.get("source") or {}).get("uploader") or "",
            ]).lower()
            if q in hay:
                hits.append(n)
        print(f"{len(hits)} matches for '{q}'")
        print("\n".join(row(n) for n in hits))


if __name__ == "__main__":
    sys.exit(main())
