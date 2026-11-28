"""
SQLite database layer for AirEnglish.
Handles schema creation, initial seeding, daily routine tracking, streak & heatmap,
flashcard SRS queue, listening exercises, journal entries, and full JSON export/import.
"""

import json
import os
import sqlite3
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any, Dict, List, Optional

from .seed_data import SEED_CARDS, SEED_LISTENING, SEED_PROMPTS
from .srs import calculate_next_review, preview_intervals

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
DB_PATH = DATA_DIR / "air_english.db"

DEFAULT_SETTINGS = {
    "daily_review_goal": "10",
    "daily_new_goal": "5",
    "daily_listening_goal": "3",
    "daily_journal_goal": "1",
    "preferred_accent": "en-US",
    "preferred_level": "ALL",
    "theme": "dark",
    "ai_provider": "gemini",
    "ai_api_key": "",
    "ai_model": "gemini-2.5-flash",
    "ai_base_url": "",
}


def get_conn() -> sqlite3.Connection:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH), timeout=15)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


def today_str() -> str:
    return date.today().isoformat()


def now_iso() -> str:
    return datetime.now().isoformat(timespec="seconds")


def init_db() -> None:
    with get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS cards (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                deck TEXT NOT NULL,
                front TEXT NOT NULL,
                phonetic TEXT DEFAULT '',
                part_of_speech TEXT DEFAULT '',
                meaning_fa TEXT NOT NULL,
                definition_en TEXT DEFAULT '',
                example_en TEXT DEFAULT '',
                example_fa TEXT DEFAULT '',
                cloze_sentence TEXT DEFAULT '',
                level TEXT DEFAULT 'B1',
                status TEXT DEFAULT 'new',
                repetitions INTEGER DEFAULT 0,
                interval_days REAL DEFAULT 0,
                ease_factor REAL DEFAULT 2.5,
                due_at TEXT,
                last_reviewed_at TEXT,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS listening_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                text TEXT NOT NULL,
                translation_fa TEXT DEFAULT '',
                category TEXT DEFAULT '',
                level TEXT DEFAULT 'B1',
                tip_fa TEXT DEFAULT '',
                times_practiced INTEGER DEFAULT 0,
                best_accuracy INTEGER DEFAULT 0,
                last_practiced_at TEXT
            );

            CREATE TABLE IF NOT EXISTS writing_prompts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                prompt_en TEXT NOT NULL,
                hint_fa TEXT DEFAULT '',
                starter_phrases_json TEXT DEFAULT '[]',
                level TEXT DEFAULT 'B1'
            );

            CREATE TABLE IF NOT EXISTS journal_entries (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                entry_date TEXT NOT NULL,
                prompt_title TEXT DEFAULT '',
                prompt_en TEXT DEFAULT '',
                content TEXT NOT NULL,
                word_count INTEGER DEFAULT 0,
                used_words_json TEXT DEFAULT '[]',
                offline_feedback_json TEXT DEFAULT '{}',
                ai_feedback_json TEXT DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS daily_activity (
                activity_date TEXT PRIMARY KEY,
                cards_reviewed INTEGER DEFAULT 0,
                new_cards_learned INTEGER DEFAULT 0,
                listening_completed INTEGER DEFAULT 0,
                journal_written INTEGER DEFAULT 0,
                xp INTEGER DEFAULT 0
            );
            """
        )

        # Ensure default settings exist
        for k, v in DEFAULT_SETTINGS.items():
            conn.execute(
                "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)",
                (k, v),
            )

        # Seed cards if empty
        card_count = conn.execute("SELECT COUNT(*) FROM cards").fetchone()[0]
        if card_count == 0:
            ts = now_iso()
            for c in SEED_CARDS:
                conn.execute(
                    """
                    INSERT INTO cards (
                        deck, front, phonetic, part_of_speech, meaning_fa,
                        definition_en, example_en, example_fa, cloze_sentence, level, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        c["deck"],
                        c["front"],
                        c.get("phonetic", ""),
                        c.get("part_of_speech", ""),
                        c["meaning_fa"],
                        c.get("definition_en", ""),
                        c.get("example_en", ""),
                        c.get("example_fa", ""),
                        c.get("cloze_sentence", ""),
                        c.get("level", "B1"),
                        ts,
                    ),
                )

        # Seed listening items if empty
        listen_count = conn.execute("SELECT COUNT(*) FROM listening_items").fetchone()[0]
        if listen_count == 0:
            for item in SEED_LISTENING:
                conn.execute(
                    """
                    INSERT INTO listening_items (text, translation_fa, category, level, tip_fa)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (
                        item["text"],
                        item.get("translation_fa", ""),
                        item.get("category", ""),
                        item.get("level", "B1"),
                        item.get("tip_fa", ""),
                    ),
                )

        # Seed writing prompts if empty
        prompt_count = conn.execute("SELECT COUNT(*) FROM writing_prompts").fetchone()[0]
        if prompt_count == 0:
            for p in SEED_PROMPTS:
                conn.execute(
                    """
                    INSERT INTO writing_prompts (title, prompt_en, hint_fa, starter_phrases_json, level)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (
                        p["title"],
                        p["prompt_en"],
                        p.get("hint_fa", ""),
                        json.dumps(p.get("starter_phrases", []), ensure_ascii=False),
                        p.get("level", "B1"),
                    ),
                )
        conn.commit()


def get_settings(mask_key: bool = False) -> Dict[str, str]:
    with get_conn() as conn:
        rows = conn.execute("SELECT key, value FROM settings").fetchall()
    result = dict(DEFAULT_SETTINGS)
    for r in rows:
        result[r["key"]] = r["value"]
    if mask_key:
        raw_key = result.get("ai_api_key", "")
        result["has_api_key"] = "true" if bool(raw_key.strip()) else "false"
    return result


def update_settings(updates: Dict[str, Any]) -> Dict[str, str]:
    with get_conn() as conn:
        for k, v in updates.items():
            if k in DEFAULT_SETTINGS and v is not None:
                conn.execute(
                    "INSERT INTO settings (key, value) VALUES (?, ?) "
                    "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                    (k, str(v)),
                )
        conn.commit()
    return get_settings()


def _record_activity(
    conn: sqlite3.Connection,
    cards_reviewed: int = 0,
    new_cards_learned: int = 0,
    listening_completed: int = 0,
    journal_written: int = 0,
    xp: int = 0,
) -> None:
    d = today_str()
    conn.execute(
        """
        INSERT INTO daily_activity (
            activity_date, cards_reviewed, new_cards_learned, listening_completed, journal_written, xp
        ) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(activity_date) DO UPDATE SET
            cards_reviewed = cards_reviewed + excluded.cards_reviewed,
            new_cards_learned = new_cards_learned + excluded.new_cards_learned,
            listening_completed = listening_completed + excluded.listening_completed,
            journal_written = journal_written + excluded.journal_written,
            xp = xp + excluded.xp
        """,
        (d, cards_reviewed, new_cards_learned, listening_completed, journal_written, xp),
    )


def get_dashboard_summary() -> Dict[str, Any]:
    settings = get_settings()
    today = date.today()
    t_str = today.isoformat()
    now_s = now_iso()
    level_filter = settings.get("preferred_level", "ALL")

    with get_conn() as conn:
        today_row = conn.execute(
            "SELECT * FROM daily_activity WHERE activity_date = ?", (t_str,)
        ).fetchone()
        today_act = (
            dict(today_row)
            if today_row
            else {
                "activity_date": t_str,
                "cards_reviewed": 0,
                "new_cards_learned": 0,
                "listening_completed": 0,
                "journal_written": 0,
                "xp": 0,
            }
        )

        # Calculate streak & longest streak
        act_rows = conn.execute(
            "SELECT activity_date, xp, cards_reviewed, new_cards_learned, listening_completed, journal_written "
            "FROM daily_activity ORDER BY activity_date ASC"
        ).fetchall()
        active_dates = set()
        act_map: Dict[str, Dict[str, Any]] = {}
        total_xp = 0
        for r in act_rows:
            d_dict = dict(r)
            act_map[r["activity_date"]] = d_dict
            total_xp += int(r["xp"] or 0)
            total_ops = (
                (r["cards_reviewed"] or 0)
                + (r["new_cards_learned"] or 0)
                + (r["listening_completed"] or 0)
                + (r["journal_written"] or 0)
            )
            if total_ops > 0:
                active_dates.add(r["activity_date"])

        # Current streak
        current_streak = 0
        cursor = today if t_str in active_dates else (today - timedelta(days=1))
        while cursor.isoformat() in active_dates:
            current_streak += 1
            cursor -= timedelta(days=1)

        # Longest streak
        longest_streak = 0
        if active_dates:
            sorted_d = [date.fromisoformat(ds) for ds in sorted(active_dates)]
            run = 1
            longest_streak = 1
            for i in range(1, len(sorted_d)):
                if (sorted_d[i] - sorted_d[i - 1]).days == 1:
                    run += 1
                    longest_streak = max(longest_streak, run)
                else:
                    run = 1

        # 20-week (140 days) GitHub-style heatmap aligned to week
        heatmap: List[Dict[str, Any]] = []
        start_day = today - timedelta(days=139)
        for offset in range(140):
            d_obj = start_day + timedelta(days=offset)
            ds = d_obj.isoformat()
            info = act_map.get(ds)
            xp_val = int(info["xp"]) if info else 0
            if xp_val == 0:
                intensity = 0
            elif xp_val < 30:
                intensity = 1
            elif xp_val < 70:
                intensity = 2
            elif xp_val < 120:
                intensity = 3
            else:
                intensity = 4
            heatmap.append(
                {
                    "date": ds,
                    "xp": xp_val,
                    "intensity": intensity,
                    "cards": (info["cards_reviewed"] if info else 0),
                    "listening": (info["listening_completed"] if info else 0),
                    "journal": (info["journal_written"] if info else 0),
                }
            )

        # Card mastery breakdown
        status_rows = conn.execute(
            "SELECT status, COUNT(*) as cnt FROM cards GROUP BY status"
        ).fetchall()
        counts = {"new": 0, "learning": 0, "review": 0, "mastered": 0}
        for sr in status_rows:
            counts[sr["status"]] = sr["cnt"]

        level_clause = ""
        params: List[Any] = [now_s]
        if level_filter and level_filter != "ALL":
            level_clause = " AND level = ?"
            params.append(level_filter)

        due_count = conn.execute(
            f"SELECT COUNT(*) FROM cards WHERE status != 'new' AND due_at <= ?{level_clause}",
            params,
        ).fetchone()[0]

        new_avail = conn.execute(
            "SELECT COUNT(*) FROM cards WHERE status = 'new'"
            + (" AND level = ?" if level_filter and level_filter != "ALL" else ""),
            ([level_filter] if level_filter and level_filter != "ALL" else []),
        ).fetchone()[0]

    goals = {
        "cards_reviewed": max(1, int(settings.get("daily_review_goal", "10"))),
        "new_cards_learned": max(1, int(settings.get("daily_new_goal", "5"))),
        "listening_completed": max(1, int(settings.get("daily_listening_goal", "3"))),
        "journal_written": max(1, int(settings.get("daily_journal_goal", "1"))),
    }

    # Overall completion percentage of today's 4 pillars
    p1 = min(1.0, today_act["cards_reviewed"] / goals["cards_reviewed"])
    p2 = min(1.0, today_act["new_cards_learned"] / goals["new_cards_learned"])
    p3 = min(1.0, today_act["listening_completed"] / goals["listening_completed"])
    p4 = min(1.0, today_act["journal_written"] / goals["journal_written"])
    daily_progress_pct = round(((p1 + p2 + p3 + p4) / 4.0) * 100)

    return {
        "today": today_act,
        "goals": goals,
        "daily_progress_pct": daily_progress_pct,
        "practiced_today": t_str in active_dates,
        "current_streak": current_streak,
        "longest_streak": longest_streak,
        "total_xp": total_xp,
        "due_count": due_count,
        "new_available_count": new_avail,
        "card_counts": counts,
        "total_cards": sum(counts.values()),
        "heatmap": heatmap,
        "preferred_level": level_filter,
        "preferred_accent": settings.get("preferred_accent", "en-US"),
    }


def get_decks_summary() -> List[Dict[str, Any]]:
    now_s = now_iso()
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT
                deck,
                COUNT(*) AS total,
                SUM(CASE WHEN status = 'new' THEN 1 ELSE 0 END) AS new_count,
                SUM(CASE WHEN status != 'new' AND due_at <= ? THEN 1 ELSE 0 END) AS due_count,
                SUM(CASE WHEN status = 'mastered' THEN 1 ELSE 0 END) AS mastered_count
            FROM cards
            GROUP BY deck
            ORDER BY deck ASC
            """,
            (now_s,),
        ).fetchall()
    return [dict(r) for r in rows]


def get_study_queue(deck: Optional[str] = None, level: Optional[str] = None, limit: int = 20) -> List[Dict[str, Any]]:
    settings = get_settings()
    now_s = now_iso()
    t_str = today_str()
    eff_level = level if level is not None else settings.get("preferred_level", "ALL")

    filters = []
    params_due: List[Any] = [now_s]
    params_new: List[Any] = []

    if deck and deck != "ALL":
        filters.append("deck = ?")
        params_due.append(deck)
        params_new.append(deck)
    if eff_level and eff_level != "ALL":
        filters.append("level = ?")
        params_due.append(eff_level)
        params_new.append(eff_level)

    extra_sql = (" AND " + " AND ".join(filters)) if filters else ""

    with get_conn() as conn:
        # 1. Due cards first
        due_rows = conn.execute(
            f"""
            SELECT * FROM cards
            WHERE status != 'new' AND due_at <= ? {extra_sql}
            ORDER BY due_at ASC
            LIMIT ?
            """,
            (*params_due, limit),
        ).fetchall()

        # 2. How many new cards remaining in today's new goal (still allow studying more if due is empty)
        today_row = conn.execute(
            "SELECT new_cards_learned FROM daily_activity WHERE activity_date = ?", (t_str,)
        ).fetchone()
        learned_today = int(today_row["new_cards_learned"]) if today_row else 0
        daily_new_goal = max(1, int(settings.get("daily_new_goal", "5")))
        remaining_new = max(0, daily_new_goal - learned_today)
        if len(due_rows) == 0 and remaining_new == 0:
            # User finished today's quota but opened study queue -> give a small batch of 5 new cards
            remaining_new = 5

        new_limit = min(max(0, limit - len(due_rows)), remaining_new)
        new_rows = []
        if new_limit > 0:
            new_rows = conn.execute(
                f"""
                SELECT * FROM cards
                WHERE status = 'new' {extra_sql}
                ORDER BY id ASC
                LIMIT ?
                """,
                (*params_new, new_limit),
            ).fetchall()

    cards = []
    for r in [*due_rows, *new_rows]:
        d = dict(r)
        d["interval_labels"] = preview_intervals(
            d["repetitions"], d["interval_days"], d["ease_factor"]
        )
        cards.append(d)
    return cards


def list_all_cards(deck: Optional[str] = None, search: Optional[str] = None) -> List[Dict[str, Any]]:
    clauses = []
    params: List[Any] = []
    if deck and deck != "ALL":
        clauses.append("deck = ?")
        params.append(deck)
    if search and search.strip():
        q = f"%{search.strip()}%"
        clauses.append("(front LIKE ? OR meaning_fa LIKE ? OR example_en LIKE ?)")
        params.extend([q, q, q])
    where_sql = ("WHERE " + " AND ".join(clauses)) if clauses else ""
    with get_conn() as conn:
        rows = conn.execute(
            f"SELECT * FROM cards {where_sql} ORDER BY id DESC LIMIT 250", params
        ).fetchall()
    return [dict(r) for r in rows]


def add_card(payload: Dict[str, Any]) -> Dict[str, Any]:
    front = (payload.get("front") or "").strip()
    meaning_fa = (payload.get("meaning_fa") or "").strip()
    if not front or not meaning_fa:
        raise ValueError("لغت انگلیسی و معنی فارسی الزامی هستند.")

    deck = (payload.get("deck") or "لغات شخصی من").strip()
    example_en = (payload.get("example_en") or "").strip()
    cloze = (payload.get("cloze_sentence") or "").strip()
    if not cloze and example_en and front.lower() in example_en.lower():
        import re
        cloze = re.sub(re.escape(front), "____", example_en, count=1, flags=re.IGNORECASE)

    ts = now_iso()
    with get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO cards (
                deck, front, phonetic, part_of_speech, meaning_fa,
                definition_en, example_en, example_fa, cloze_sentence, level, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                deck,
                front,
                (payload.get("phonetic") or "").strip(),
                (payload.get("part_of_speech") or "").strip(),
                meaning_fa,
                (payload.get("definition_en") or "").strip(),
                example_en,
                (payload.get("example_fa") or "").strip(),
                cloze,
                (payload.get("level") or "B1").strip(),
                ts,
            ),
        )
        new_id = cur.lastrowid
        row = conn.execute("SELECT * FROM cards WHERE id = ?", (new_id,)).fetchone()
        conn.commit()
    return dict(row)


def delete_card(card_id: int) -> None:
    with get_conn() as conn:
        conn.execute("DELETE FROM cards WHERE id = ?", (card_id,))
        conn.commit()


def review_card(card_id: int, rating: int) -> Dict[str, Any]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM cards WHERE id = ?", (card_id,)).fetchone()
        if not row:
            raise ValueError("کارت مورد نظر پیدا نشد.")
        was_new = row["status"] == "new"
        nxt = calculate_next_review(
            rating=rating,
            repetitions=row["repetitions"],
            interval_days=row["interval_days"],
            ease_factor=row["ease_factor"],
        )
        ts = now_iso()
        conn.execute(
            """
            UPDATE cards SET
                status = ?,
                repetitions = ?,
                interval_days = ?,
                ease_factor = ?,
                due_at = ?,
                last_reviewed_at = ?
            WHERE id = ?
            """,
            (
                nxt["status"],
                nxt["repetitions"],
                nxt["interval_days"],
                nxt["ease_factor"],
                nxt["due_at"],
                ts,
                card_id,
            ),
        )
        xp_gain = 12 if was_new else (8 if rating >= 3 else 5)
        _record_activity(
            conn,
            cards_reviewed=1,
            new_cards_learned=(1 if was_new and rating >= 2 else 0),
            xp=xp_gain,
        )
        updated = conn.execute("SELECT * FROM cards WHERE id = ?", (card_id,)).fetchone()
        conn.commit()
    res = dict(updated)
    res["xp_gain"] = xp_gain
    return res


def get_listening_items(level: Optional[str] = None) -> List[Dict[str, Any]]:
    with get_conn() as conn:
        if level and level != "ALL":
            rows = conn.execute(
                "SELECT * FROM listening_items WHERE level = ? ORDER BY times_practiced ASC, id ASC",
                (level,),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM listening_items ORDER BY times_practiced ASC, id ASC"
            ).fetchall()
    return [dict(r) for r in rows]


def add_listening_item(payload: Dict[str, Any]) -> Dict[str, Any]:
    text = (payload.get("text") or "").strip()
    if not text:
        raise ValueError("متن جمله انگلیسی الزامی است.")
    with get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO listening_items (text, translation_fa, category, level, tip_fa)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                text,
                (payload.get("translation_fa") or "").strip(),
                (payload.get("category") or "شخصی").strip(),
                (payload.get("level") or "B1").strip(),
                (payload.get("tip_fa") or "").strip(),
            ),
        )
        row = conn.execute(
            "SELECT * FROM listening_items WHERE id = ?", (cur.lastrowid,)
        ).fetchone()
        conn.commit()
    return dict(row)


def complete_listening_item(item_id: int, accuracy: int) -> Dict[str, Any]:
    acc = max(0, min(100, int(accuracy)))
    ts = now_iso()
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM listening_items WHERE id = ?", (item_id,)).fetchone()
        if not row:
            raise ValueError("آیتم شنیداری پیدا نشد.")
        best = max(int(row["best_accuracy"] or 0), acc)
        conn.execute(
            """
            UPDATE listening_items SET
                times_practiced = times_practiced + 1,
                best_accuracy = ?,
                last_practiced_at = ?
            WHERE id = ?
            """,
            (best, ts, item_id),
        )
        xp_gain = 15 if acc >= 85 else 10
        _record_activity(conn, listening_completed=1, xp=xp_gain)
        updated = conn.execute(
            "SELECT * FROM listening_items WHERE id = ?", (item_id,)
        ).fetchone()
        conn.commit()
    res = dict(updated)
    res["xp_gain"] = xp_gain
    return res


def get_journal_context() -> Dict[str, Any]:
    """Return today's suggested prompt, 5 target words for writing, and recent journal entries."""
    t_str = today_str()
    day_index = date.today().toordinal()
    with get_conn() as conn:
        prompt_rows = conn.execute("SELECT * FROM writing_prompts ORDER BY id ASC").fetchall()
        prompts = []
        for pr in prompt_rows:
            d = dict(pr)
            d["starter_phrases"] = json.loads(d.pop("starter_phrases_json") or "[]")
            prompts.append(d)

        daily_prompt = prompts[day_index % len(prompts)] if prompts else None

        # Pick 5 target words: prioritize cards reviewed today, then learning/review, then deterministic new cards
        reviewed_today = conn.execute(
            """
            SELECT id, front, meaning_fa, part_of_speech, example_en
            FROM cards
            WHERE last_reviewed_at LIKE ?
            ORDER BY last_reviewed_at DESC
            LIMIT 5
            """,
            (f"{t_str}%",),
        ).fetchall()
        targets = [dict(r) for r in reviewed_today]
        seen_ids = {t["id"] for t in targets}

        if len(targets) < 5:
            extra_rows = conn.execute(
                "SELECT id, front, meaning_fa, part_of_speech, example_en FROM cards ORDER BY status != 'new' DESC, id ASC"
            ).fetchall()
            if extra_rows:
                offset = (day_index * 3) % len(extra_rows)
                rotated = list(extra_rows[offset:]) + list(extra_rows[:offset])
                for r in rotated:
                    if r["id"] not in seen_ids:
                        targets.append(dict(r))
                        seen_ids.add(r["id"])
                    if len(targets) >= 5:
                        break

        entries_rows = conn.execute(
            "SELECT * FROM journal_entries ORDER BY id DESC LIMIT 30"
        ).fetchall()
        entries = []
        for er in entries_rows:
            ed = dict(er)
            ed["used_words"] = json.loads(ed.pop("used_words_json") or "[]")
            ed["offline_feedback"] = json.loads(ed.pop("offline_feedback_json") or "{}")
            raw_ai = ed.pop("ai_feedback_json") or ""
            ed["ai_feedback"] = json.loads(raw_ai) if raw_ai else None
            entries.append(ed)

    return {
        "daily_prompt": daily_prompt,
        "all_prompts": prompts,
        "target_words": targets,
        "entries": entries,
    }


def save_journal_entry(
    content: str,
    prompt_title: str,
    prompt_en: str,
    offline_feedback: Dict[str, Any],
    ai_feedback: Optional[Dict[str, Any]] = None,
    entry_id: Optional[int] = None,
) -> Dict[str, Any]:
    cleaned = (content or "").strip()
    if not cleaned:
        raise ValueError("متن ژورنال نمی‌تواند خالی باشد.")

    ts = now_iso()
    t_str = today_str()
    word_count = int(offline_feedback.get("word_count", 0))
    used_words = offline_feedback.get("used_targets", [])
    ai_json = json.dumps(ai_feedback, ensure_ascii=False) if ai_feedback else ""

    with get_conn() as conn:
        if entry_id:
            conn.execute(
                """
                UPDATE journal_entries SET
                    content = ?,
                    prompt_title = ?,
                    prompt_en = ?,
                    word_count = ?,
                    used_words_json = ?,
                    offline_feedback_json = ?,
                    ai_feedback_json = CASE WHEN ? != '' THEN ? ELSE ai_feedback_json END,
                    updated_at = ?
                WHERE id = ?
                """,
                (
                    cleaned,
                    prompt_title,
                    prompt_en,
                    word_count,
                    json.dumps(used_words, ensure_ascii=False),
                    json.dumps(offline_feedback, ensure_ascii=False),
                    ai_json,
                    ai_json,
                    ts,
                    entry_id,
                ),
            )
            saved_id = entry_id
            xp_gain = 5
        else:
            cur = conn.execute(
                """
                INSERT INTO journal_entries (
                    entry_date, prompt_title, prompt_en, content, word_count,
                    used_words_json, offline_feedback_json, ai_feedback_json,
                    created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    t_str,
                    prompt_title,
                    prompt_en,
                    cleaned,
                    word_count,
                    json.dumps(used_words, ensure_ascii=False),
                    json.dumps(offline_feedback, ensure_ascii=False),
                    ai_json,
                    ts,
                    ts,
                ),
            )
            saved_id = cur.lastrowid
            xp_gain = 25 + len(used_words) * 5
            _record_activity(conn, journal_written=1, xp=xp_gain)

        row = conn.execute("SELECT * FROM journal_entries WHERE id = ?", (saved_id,)).fetchone()
        conn.commit()

    ed = dict(row)
    ed["used_words"] = json.loads(ed.pop("used_words_json") or "[]")
    ed["offline_feedback"] = json.loads(ed.pop("offline_feedback_json") or "{}")
    raw_ai = ed.pop("ai_feedback_json") or ""
    ed["ai_feedback"] = json.loads(raw_ai) if raw_ai else None
    ed["xp_gain"] = xp_gain
    return ed


def export_backup() -> Dict[str, Any]:
    with get_conn() as conn:
        settings = {
            r["key"]: r["value"]
            for r in conn.execute("SELECT key, value FROM settings WHERE key != 'ai_api_key'").fetchall()
        }
        cards = [dict(r) for r in conn.execute("SELECT * FROM cards ORDER BY id ASC").fetchall()]
        listening = [
            dict(r) for r in conn.execute("SELECT * FROM listening_items ORDER BY id ASC").fetchall()
        ]
        journals = [
            dict(r) for r in conn.execute("SELECT * FROM journal_entries ORDER BY id ASC").fetchall()
        ]
        activity = [
            dict(r) for r in conn.execute("SELECT * FROM daily_activity ORDER BY activity_date ASC").fetchall()
        ]
    return {
        "app": "AirEnglish",
        "version": 1,
        "exported_at": now_iso(),
        "settings": settings,
        "cards": cards,
        "listening_items": listening,
        "journal_entries": journals,
        "daily_activity": activity,
    }


def import_backup(data: Dict[str, Any]) -> Dict[str, int]:
    if not isinstance(data, dict) or data.get("app") != "AirEnglish":
        raise ValueError("فایل پشتیبان معتبر نیست.")

    cards = data.get("cards") or []
    listening = data.get("listening_items") or []
    journals = data.get("journal_entries") or []
    activity = data.get("daily_activity") or []
    settings = data.get("settings") or {}

    with get_conn() as conn:
        for k, v in settings.items():
            if k in DEFAULT_SETTINGS and k != "ai_api_key":
                conn.execute(
                    "INSERT INTO settings (key, value) VALUES (?, ?) "
                    "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                    (k, str(v)),
                )

        if cards:
            conn.execute("DELETE FROM cards")
            for c in cards:
                conn.execute(
                    """
                    INSERT INTO cards (
                        deck, front, phonetic, part_of_speech, meaning_fa,
                        definition_en, example_en, example_fa, cloze_sentence,
                        level, status, repetitions, interval_days, ease_factor,
                        due_at, last_reviewed_at, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        c.get("deck", "عمومی"),
                        c.get("front", ""),
                        c.get("phonetic", ""),
                        c.get("part_of_speech", ""),
                        c.get("meaning_fa", ""),
                        c.get("definition_en", ""),
                        c.get("example_en", ""),
                        c.get("example_fa", ""),
                        c.get("cloze_sentence", ""),
                        c.get("level", "B1"),
                        c.get("status", "new"),
                        int(c.get("repetitions", 0)),
                        float(c.get("interval_days", 0)),
                        float(c.get("ease_factor", 2.5)),
                        c.get("due_at"),
                        c.get("last_reviewed_at"),
                        c.get("created_at") or now_iso(),
                    ),
                )

        if listening:
            conn.execute("DELETE FROM listening_items")
            for li in listening:
                conn.execute(
                    """
                    INSERT INTO listening_items (
                        text, translation_fa, category, level, tip_fa,
                        times_practiced, best_accuracy, last_practiced_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        li.get("text", ""),
                        li.get("translation_fa", ""),
                        li.get("category", ""),
                        li.get("level", "B1"),
                        li.get("tip_fa", ""),
                        int(li.get("times_practiced", 0)),
                        int(li.get("best_accuracy", 0)),
                        li.get("last_practiced_at"),
                    ),
                )

        if journals:
            conn.execute("DELETE FROM journal_entries")
            for j in journals:
                conn.execute(
                    """
                    INSERT INTO journal_entries (
                        entry_date, prompt_title, prompt_en, content, word_count,
                        used_words_json, offline_feedback_json, ai_feedback_json,
                        created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        j.get("entry_date", today_str()),
                        j.get("prompt_title", ""),
                        j.get("prompt_en", ""),
                        j.get("content", ""),
                        int(j.get("word_count", 0)),
                        j.get("used_words_json", "[]"),
                        j.get("offline_feedback_json", "{}"),
                        j.get("ai_feedback_json", ""),
                        j.get("created_at") or now_iso(),
                        j.get("updated_at") or now_iso(),
                    ),
                )

        if activity:
            conn.execute("DELETE FROM daily_activity")
            for a in activity:
                conn.execute(
                    """
                    INSERT INTO daily_activity (
                        activity_date, cards_reviewed, new_cards_learned,
                        listening_completed, journal_written, xp
                    ) VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (
                        a["activity_date"],
                        int(a.get("cards_reviewed", 0)),
                        int(a.get("new_cards_learned", 0)),
                        int(a.get("listening_completed", 0)),
                        int(a.get("journal_written", 0)),
                        int(a.get("xp", 0)),
                    ),
                )
        conn.commit()

    return {
        "cards": len(cards),
        "listening_items": len(listening),
        "journal_entries": len(journals),
    }
