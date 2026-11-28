#!/usr/bin/env python3
"""
AirEnglish Local HTTP Server (127.0.0.1:47831)
Zero external Python dependencies: uses standard-library ThreadingHTTPServer + SQLite + TTS Disk Cache.
"""

import hashlib
import json
import mimetypes
import os
import re
import subprocess
import sys
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Dict, List

# Allow running directly as `python3 backend/server.py` or `python3 -m backend.server`
BASE_DIR = Path(__file__).resolve().parent.parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from backend.ai_service import (
    analyze_writing_offline,
    call_llm,
    chat_with_tutor_ai,
    enrich_word_with_ai,
    lookup_free_dictionary,
    review_journal_with_ai,
)
from backend.db import (
    DATA_DIR,
    add_card,
    add_listening_item,
    complete_listening_item,
    delete_card,
    export_backup,
    get_dashboard_summary,
    get_decks_summary,
    get_journal_context,
    get_listening_items,
    get_settings,
    get_study_queue,
    import_backup,
    init_db,
    list_all_cards,
    review_card,
    save_journal_entry,
    update_settings,
)

FRONTEND_DIST = BASE_DIR / "frontend" / "dist"
TTS_CACHE_DIR = DATA_DIR / "tts_cache"
DEFAULT_PORT = int(os.environ.get("AIR_ENGLISH_PORT", "47831"))

mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("image/svg+xml", ".svg")


def _split_tts_chunks(text: str, max_len: int = 180) -> List[str]:
    cleaned = re.sub(r"\s+", " ", text).strip()
    if len(cleaned) <= max_len:
        return [cleaned]
    chunks: List[str] = []
    sentences = re.split(r"(?<=[.!?;,])\s+", cleaned)
    current = ""
    for s in sentences:
        if len(current) + len(s) + 1 <= max_len:
            current = f"{current} {s}".strip()
        else:
            if current:
                chunks.append(current)
            if len(s) <= max_len:
                current = s
            else:
                words = s.split(" ")
                sub = ""
                for w in words:
                    if len(sub) + len(w) + 1 <= max_len:
                        sub = f"{sub} {w}".strip()
                    else:
                        if sub:
                            chunks.append(sub)
                        sub = w
                current = sub
    if current:
        chunks.append(current)
    return chunks


def fetch_or_cache_tts(text: str, tl: str = "en-US") -> bytes:
    TTS_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    accent = tl if tl in ("en-US", "en-GB") else "en-US"
    cache_key = hashlib.sha256(f"{accent}::{text.strip()}".encode("utf-8")).hexdigest()
    cache_file = TTS_CACHE_DIR / f"{cache_key}.mp3"
    if cache_file.exists() and cache_file.stat().st_size > 200:
        return cache_file.read_bytes()

    chunks = _split_tts_chunks(text)
    audio_parts: List[bytes] = []
    for chunk in chunks:
        url = (
            "https://translate.googleapis.com/translate_tts?ie=UTF-8&client=tw-ob"
            f"&tl={urllib.parse.quote(accent)}&q={urllib.parse.quote(chunk)}"
        )
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=6) as resp:
            audio_parts.append(resp.read())

    combined = b"".join(audio_parts)
    if len(combined) > 200:
        tmp_path = TTS_CACHE_DIR / f"{cache_key}.tmp"
        tmp_path.write_bytes(combined)
        tmp_path.replace(cache_file)
    return combined


def _mask_settings_for_client(raw: Dict[str, str]) -> Dict[str, Any]:
    out: Dict[str, Any] = dict(raw)
    key = (raw.get("ai_api_key") or "").strip()
    out["has_api_key"] = bool(key)
    if key:
        out["ai_api_key"] = f"••••{key[-4:]}" if len(key) > 4 else "••••"
    else:
        out["ai_api_key"] = ""
    return out


class ReusableThreadingHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True


class AirEnglishHandler(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args: Any) -> None:
        # Keep logs quiet unless an error occurs
        pass

    def _send_cors(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def _send_json(self, data: Any, status: int = 200) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        try:
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self._send_cors()
            self.end_headers()
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def _read_json(self) -> Dict[str, Any]:
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0:
            return {}
        raw = self.rfile.read(length).decode("utf-8")
        return json.loads(raw) if raw.strip() else {}

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self._send_cors()
        self.end_headers()

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        qs = urllib.parse.parse_qs(parsed.query)

        try:
            if path == "/api/health":
                return self._send_json({"status": "ok", "app": "AirEnglish"})

            if path == "/api/dashboard":
                return self._send_json(get_dashboard_summary())

            if path == "/api/settings":
                return self._send_json(_mask_settings_for_client(get_settings()))

            if path == "/api/decks":
                return self._send_json({"decks": get_decks_summary()})

            if path == "/api/cards/study":
                deck = qs.get("deck", [None])[0]
                level = qs.get("level", [None])[0]
                limit = int(qs.get("limit", ["20"])[0])
                return self._send_json({"cards": get_study_queue(deck=deck, level=level, limit=limit)})

            if path == "/api/cards":
                deck = qs.get("deck", [None])[0]
                search = qs.get("search", [None])[0]
                return self._send_json({"cards": list_all_cards(deck=deck, search=search)})

            if path == "/api/listening":
                level = qs.get("level", [None])[0]
                return self._send_json({"items": get_listening_items(level=level)})

            if path == "/api/journal":
                return self._send_json(get_journal_context())

            if path == "/api/backup/export":
                return self._send_json(export_backup())

            if path == "/api/tts":
                text = (qs.get("text", [""])[0] or "").strip()
                tl = qs.get("tl", ["en-US"])[0]
                if not text:
                    return self._send_json({"error": "Empty text"}, status=400)
                try:
                    audio_bytes = fetch_or_cache_tts(text, tl=tl)
                    self.send_response(200)
                    self.send_header("Content-Type", "audio/mpeg")
                    self.send_header("Content-Length", str(len(audio_bytes)))
                    self.send_header("Cache-Control", "public, max-age=604800")
                    self._send_cors()
                    self.end_headers()
                    self.wfile.write(audio_bytes)
                    return
                except (BrokenPipeError, ConnectionResetError):
                    return
                except Exception as e:
                    return self._send_json({"error": str(e), "fallback": "speechSynthesis"}, status=503)

            if path.startswith("/api/"):
                return self._send_json({"error": f"مسیر یافت نشد: {path}"}, status=404)

            # Serve static frontend files
            self._serve_static(path)

        except Exception as e:
            self._send_json({"error": str(e)}, status=500)

    def do_POST(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        try:
            payload = self._read_json()

            if path == "/api/settings":
                if "ai_api_key" in payload:
                    val = str(payload["ai_api_key"]).strip()
                    if val.startswith("••••"):
                        # Keep existing stored key untouched
                        del payload["ai_api_key"]
                updated = update_settings(payload)
                return self._send_json(_mask_settings_for_client(updated))

            if path == "/api/cards":
                card = add_card(payload)
                return self._send_json({"card": card}, status=201)

            m_rev = re.match(r"^/api/cards/(\d+)/review$", path)
            if m_rev:
                card_id = int(m_rev.group(1))
                rating = int(payload.get("rating", 3))
                res = review_card(card_id, rating)
                return self._send_json({"card": res})

            if path == "/api/cards/lookup":
                word = (payload.get("front") or "").strip()
                if not word:
                    return self._send_json({"error": "لغت را وارد کنید."}, status=400)
                settings = get_settings()
                use_ai = bool(payload.get("use_ai", True))
                can_ai = bool(settings.get("ai_api_key", "").strip()) or settings.get("ai_provider") == "ollama"
                if use_ai and can_ai:
                    enriched = enrich_word_with_ai(settings, word)
                    enriched["source"] = "ai"
                    return self._send_json(enriched)
                free = lookup_free_dictionary(word)
                if free:
                    free["source"] = "dictionary"
                    return self._send_json(free)
                return self._send_json(
                    {"error": "اطلاعاتی در دیکشنری آنلاین پیدا نشد (برای تولید هوشمند کلید AI را در تنظیمات وارد کنید)."},
                    status=404,
                )

            if path == "/api/listening":
                item = add_listening_item(payload)
                return self._send_json({"item": item}, status=201)

            m_lis = re.match(r"^/api/listening/(\d+)/complete$", path)
            if m_lis:
                item_id = int(m_lis.group(1))
                acc = int(payload.get("accuracy", 100))
                res = complete_listening_item(item_id, acc)
                return self._send_json({"item": res})

            if path == "/api/journal/analyze":
                text = payload.get("content") or ""
                targets = payload.get("target_words") or []
                return self._send_json(analyze_writing_offline(text, targets))

            if path == "/api/journal/save":
                text = payload.get("content") or ""
                prompt_title = payload.get("prompt_title") or ""
                prompt_en = payload.get("prompt_en") or ""
                targets = payload.get("target_words") or []
                ai_feedback = payload.get("ai_feedback")
                entry_id = payload.get("entry_id")
                offline_fb = analyze_writing_offline(text, targets)
                saved = save_journal_entry(
                    content=text,
                    prompt_title=prompt_title,
                    prompt_en=prompt_en,
                    offline_feedback=offline_fb,
                    ai_feedback=ai_feedback,
                    entry_id=int(entry_id) if entry_id else None,
                )
                return self._send_json({"entry": saved})

            if path == "/api/ai/review-journal":
                settings = get_settings()
                text = (payload.get("content") or "").strip()
                prompt_en = payload.get("prompt_en") or ""
                if not text:
                    return self._send_json({"error": "متن انگلیسی را بنویسید."}, status=400)
                ai_res = review_journal_with_ai(settings, text, prompt_en=prompt_en)
                return self._send_json({"feedback": ai_res})

            if path == "/api/ai/chat":
                settings = get_settings()
                history = payload.get("history") or []
                message = (payload.get("message") or "").strip()
                if not message:
                    return self._send_json({"error": "پیام خالی است."}, status=400)
                res = chat_with_tutor_ai(settings, history, message)
                return self._send_json(res)

            if path == "/api/ai/test":
                settings = get_settings()
                # Allow testing unsaved form overrides before saving
                for k in ("ai_provider", "ai_model", "ai_base_url"):
                    if payload.get(k) is not None:
                        settings[k] = str(payload[k])
                if payload.get("ai_api_key") and not str(payload["ai_api_key"]).startswith("••••"):
                    settings["ai_api_key"] = str(payload["ai_api_key"])
                reply = call_llm(
                    settings,
                    "Reply with a short friendly greeting.",
                    "Say 'Connection successful!' in one short sentence.",
                    expect_json=False,
                )
                return self._send_json({"ok": True, "reply": reply})

            if path == "/api/notify-test":
                import shutil
                title = "AirEnglish — یادآور تمرین روزانه 🚀"
                msg_body = "فقط ۱۵ دقیقه برای حفظ زنجیره تمرین انگلیسی امروزت کافیه!"
                if sys.platform.startswith("linux") and shutil.which("notify-send"):
                    subprocess.Popen(
                        ["notify-send", "-a", "AirEnglish", title, msg_body],
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                    )
                    return self._send_json({"ok": True, "method": "system"})
                elif sys.platform == "darwin" and shutil.which("osascript"):
                    subprocess.Popen(
                        [
                            "osascript",
                            "-e",
                            f'display notification "{msg_body}" with title "{title}"',
                        ],
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                    )
                    return self._send_json({"ok": True, "method": "system"})
                return self._send_json({"ok": True, "method": "browser"})

            if path == "/api/backup/import":
                stats = import_backup(payload)
                return self._send_json({"ok": True, "imported": stats})

            return self._send_json({"error": f"مسیر یافت نشد: {path}"}, status=404)

        except ValueError as ve:
            self._send_json({"error": str(ve)}, status=400)
        except Exception as e:
            self._send_json({"error": str(e)}, status=500)

    def do_DELETE(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        m_del = re.match(r"^/api/cards/(\d+)$", parsed.path)
        if m_del:
            delete_card(int(m_del.group(1)))
            return self._send_json({"ok": True})
        return self._send_json({"error": "مسیر یافت نشد."}, status=404)

    def _serve_static(self, req_path: str) -> None:
        if not FRONTEND_DIST.exists():
            return self._send_json(
                {"message": "AirEnglish API is running. Frontend build not found yet."},
                status=200,
            )

        rel = req_path.lstrip("/") or "index.html"
        target = (FRONTEND_DIST / rel).resolve()
        if not str(target).startswith(str(FRONTEND_DIST.resolve())) or not target.is_file():
            target = FRONTEND_DIST / "index.html"

        if not target.is_file():
            return self._send_json({"error": "index.html not found"}, status=404)

        ctype, _ = mimetypes.guess_type(str(target))
        data = target.read_bytes()
        try:
            self.send_response(200)
            self.send_header("Content-Type", ctype or "application/octet-stream")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError):
            pass


def main() -> None:
    init_db()
    port = DEFAULT_PORT
    if len(sys.argv) > 1 and sys.argv[1].isdigit():
        port = int(sys.argv[1])
    server = ReusableThreadingHTTPServer(("127.0.0.1", port), AirEnglishHandler)
    print(f"AirEnglish server listening on http://127.0.0.1:{port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down AirEnglish server...", flush=True)
        server.server_close()


if __name__ == "__main__":
    main()
