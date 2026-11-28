"""
Offline Heuristic Analyzer + Optional AI Coach (Gemini & OpenAI-compatible APIs)
+ Free Dictionary Lookup fallback.
"""

import json
import re
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Optional


# Common grammar & collocation pitfalls (especially frequent among Persian speakers)
COMMON_MISTAKE_RULES = [
    (
        r"\binformations\b",
        "information",
        "کلمه «information» در انگلیسی غیرقابل‌شمارش است و هیچ‌وقت «s» جمع نمی‌گیرد.",
    ),
    (
        r"\badvices\b",
        "advice / pieces of advice",
        "کلمه «advice» غیرقابل‌شمارش است؛ به‌جای advices از «some advice» یا «a piece of advice» استفاده کنید.",
    ),
    (
        r"\bfeedbacks\b",
        "feedback",
        "کلمه «feedback» غیرقابل‌شمارش است و جمع بسته نمی‌شود.",
    ),
    (
        r"\bequipments\b",
        "equipment",
        "کلمه «equipment» غیرقابل‌شمارش است و «s» جمع نمی‌گیرد.",
    ),
    (
        r"\bknowledges\b",
        "knowledge",
        "کلمه «knowledge» غیرقابل‌شمارش است و به‌صورت مفرد به کار می‌رود.",
    ),
    (
        r"\bhomeworks\b",
        "homework",
        "کلمه «homework» غیرقابل‌شمارش است و «s» جمع نمی‌گیرد.",
    ),
    (
        r"\b(?:am|is|are|was|were)\s+agree\b",
        "agree / agreed",
        "فعل «agree» خودش فعل اصلی است؛ نباید قبلش am/is/are بیاورید (بگویید «I agree» نه «I am agree»).",
    ),
    (
        r"\bdepend\s+of\b",
        "depend on",
        "حرف اضافه درست بعد از «depend» همیشه «on» است (depend on).",
    ),
    (
        r"\bdepends\s+of\b",
        "depends on",
        "حرف اضافه درست بعد از «depends» همیشه «on» است (depends on).",
    ),
    (
        r"\bgood\s+in\b",
        "good at",
        "برای بیان مهارت در کاری از «good at» استفاده می‌شود نه «good in» (مثلاً good at coding).",
    ),
    (
        r"\binterested\s+on\b",
        "interested in",
        "حرف اضافه درست بعد از «interested» همیشه «in» است (interested in).",
    ),
    (
        r"\bdiscuss\s+about\b",
        "discuss",
        "فعل «discuss» خودش معنی «بحث کردن درباره» می‌دهد و بعدش نیازی به «about» ندارد.",
    ),
    (
        r"\bdiscussed\s+about\b",
        "discussed",
        "بعد از «discussed» نیازی به حرف اضافه «about» نیست.",
    ),
    (
        r"\bexplain\s+me\b",
        "explain to me",
        "بعد از فعل «explain» برای شخص همیشه باید «to» بیاید: «explain to me» یا «explain it to me».",
    ),
    (
        r"\blisten\s+music\b",
        "listen to music",
        "بعد از فعل «listen» همیشه حرف اضافه «to» لازم است: «listen to music».",
    ),
    (
        r"\bmarried\s+with\b",
        "married to",
        "در انگلیسی برای ازدواج با کسی از «married to» استفاده می‌شود نه «married with».",
    ),
    (
        r"\bafraid\s+from\b",
        "afraid of",
        "حرف اضافه صحیح بعد از «afraid» همیشه «of» است (afraid of).",
    ),
    (
        r"\bmore\s+better\b",
        "better / much better",
        "کلمه «better» خودش صفت تفضیلی است؛ برای تأکید از «much better» استفاده کنید نه «more better».",
    ),
    (
        r"\blook\s+forward\s+to\s+(see|hear|meet|work|go|have|get|start)\b",
        r"look forward to \1ing",
        "در عبارت «look forward to»، کلمه to حرف اضافه است و فعل بعدش باید «-ing» بگیرد (مثلاً looking forward to seeing).",
    ),
    (
        r"\blooking\s+forward\s+to\s+(see|hear|meet|work|go|have|get|start)\b",
        r"looking forward to \1ing",
        "بعد از «looking forward to» فعل باید به شکل «-ing» بیاید (مثلاً looking forward to hearing).",
    ),
    (
        r"\bsince\s+(\d+|two|three|four|five|ten|many|a\s+few)\s+(days|weeks|months|years|hours)\b",
        r"for \1 \2",
        "برای طول مدت زمان (مثل سه سال، دو هفته) از «for» استفاده می‌شود؛ «since» فقط برای نقطه شروع زمان است.",
    ),
]


def analyze_writing_offline(text: str, target_words: Optional[List[str]] = None) -> Dict[str, Any]:
    """Fast, 100% offline grammar & style checker + vocabulary tracker."""
    cleaned = (text or "").strip()
    if not cleaned:
        return {
            "word_count": 0,
            "sentence_count": 0,
            "unique_words": 0,
            "lexical_diversity": 0,
            "used_targets": [],
            "suggestions": [],
            "offline_score": 0,
        }

    words = re.findall(r"[A-Za-z']+", cleaned)
    word_count = len(words)
    unique_words = len({w.lower() for w in words})
    sentences = [s.strip() for s in re.split(r"[.!?]+", cleaned) if s.strip()]
    sentence_count = max(1, len(sentences)) if word_count > 0 else 0
    diversity = round((unique_words / word_count) * 100) if word_count else 0

    suggestions: List[Dict[str, str]] = []

    # 1. Standalone lowercase "i"
    if re.search(r"(?<![A-Za-z'])i(?![A-Za-z'])", cleaned):
        suggestions.append(
            {
                "original": "i",
                "fixed": "I",
                "explanation_fa": "ضمیر «I» (من) در انگلیسی در هر جای جمله که باشد همیشه با حرف بزرگ نوشته می‌شود.",
            }
        )

    # 2. First letter capitalization
    if cleaned and cleaned[0].isalpha() and cleaned[0].islower():
        suggestions.append(
            {
                "original": cleaned.split()[0],
                "fixed": cleaned.split()[0].capitalize(),
                "explanation_fa": "ابتدای جمله انگلیسی را با حرف بزرگ (Capital Letter) شروع کنید.",
            }
        )

    # 3. Ending punctuation
    if cleaned and cleaned[-1] not in ".!?\"'":
        suggestions.append(
            {
                "original": cleaned[-15:],
                "fixed": cleaned[-15:] + ".",
                "explanation_fa": "در پایان متن یا جمله علامت نگارشی (نقطه، علامت سؤال یا تعجب) قرار دهید.",
            }
        )

    # 4. Repeated consecutive words ("the the", "is is")
    for match in re.finditer(r"\b([A-Za-z]+)\s+\1\b", cleaned, flags=re.IGNORECASE):
        dup = match.group(0)
        single = match.group(1)
        if single.lower() != "had":
            suggestions.append(
                {
                    "original": dup,
                    "fixed": single,
                    "explanation_fa": f"کلمه «{single}» دو بار پشت‌سرهم تکرار شده است.",
                }
            )

    # 5. Common learner mistakes
    for pattern, fix, explanation_fa in COMMON_MISTAKE_RULES:
        for m in re.finditer(pattern, cleaned, flags=re.IGNORECASE):
            orig = m.group(0)
            fixed_str = re.sub(pattern, fix, orig, flags=re.IGNORECASE)
            suggestions.append(
                {
                    "original": orig,
                    "fixed": fixed_str,
                    "explanation_fa": explanation_fa,
                }
            )

    # 6. Check used target words (case-insensitive substring + regular & irregular verb inflections)
    irregular_forms = {
        "run": r"(?:run\w*|ran)",
        "take": r"(?:tak\w*|took)",
        "make": r"(?:mak\w*|made)",
        "come": r"(?:com\w*|came)",
        "bring": r"(?:bring\w*|brought)",
        "get": r"(?:get\w*|got\w*)",
        "have": r"(?:hav\w*|has|had)",
        "keep": r"(?:keep\w*|kept)",
        "break": r"(?:break\w*|broke\w*)",
        "meet": r"(?:meet\w*|met)",
        "sleep": r"(?:sleep\w*|slept)",
        "catch": r"(?:catch\w*|caught)",
        "put": r"put\w*",
        "go": r"(?:go\w*|went|gone)",
    }
    used_targets: List[str] = []
    lower_text = cleaned.lower()
    for tw in (target_words or []):
        tw_clean = tw.strip().lower()
        if not tw_clean:
            continue
        # Handle "make up one's mind" / "keep someone in the loop"
        normalized = re.sub(r"\b(one's|someone's|someone)\b", r"(?:\\w+\\s?){1,2}", tw_clean)
        parts = normalized.split()
        if parts:
            stem = parts[0]
            if stem in irregular_forms:
                stem_pat = irregular_forms[stem]
            elif len(stem) > 4 and stem.endswith("e"):
                stem_pat = stem[:-1] + r"\w*"
            else:
                stem_pat = stem + r"\w*"
            rest = r"\s+".join(parts[1:])
            regex = rf"\b{stem_pat}" + (rf"\s+{rest}\b" if rest else r"\b")
            try:
                if re.search(regex, lower_text):
                    used_targets.append(tw)
                    continue
            except re.error:
                pass
        if tw_clean in lower_text:
            used_targets.append(tw)

    # Calculate a motivating offline score
    base = min(70, word_count * 2)
    bonus = min(20, len(used_targets) * 7) + (10 if sentence_count >= 3 else sentence_count * 3)
    penalty = min(35, len(suggestions) * 7)
    score = max(15, min(100, base + bonus - penalty))

    return {
        "word_count": word_count,
        "sentence_count": sentence_count,
        "unique_words": unique_words,
        "lexical_diversity": diversity,
        "used_targets": used_targets,
        "suggestions": suggestions,
        "offline_score": score,
    }


def _extract_json(raw_text: str) -> Dict[str, Any]:
    """Robustly parse JSON returned by an LLM."""
    text = raw_text.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end != -1 and end > start:
        text = text[start : end + 1]
    return json.loads(text)


def call_llm(
    settings: Dict[str, str],
    system_prompt: str,
    user_prompt: str,
    expect_json: bool = True,
) -> Any:
    provider = (settings.get("ai_provider") or "gemini").strip().lower()
    api_key = (settings.get("ai_api_key") or "").strip()
    model = (settings.get("ai_model") or "").strip()
    base_url = (settings.get("ai_base_url") or "").strip().rstrip("/")

    if provider == "gemini":
        if not api_key:
            raise ValueError("کلید API در تنظیمات وارد نشده است.")
        chosen_model = model or "gemini-2.5-flash"
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{urllib.parse.quote(chosen_model)}:generateContent?key={urllib.parse.quote(api_key)}"
        )
        payload: Dict[str, Any] = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": {"temperature": 0.4},
        }
        if expect_json:
            payload["generationConfig"]["responseMimeType"] = "application/json"

        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=25) as resp:
                body = json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            err_body = e.read().decode("utf-8", errors="replace")
            raise RuntimeError(f"خطای سرویس Gemini ({e.code}): {err_body[:240]}")

        candidates = body.get("candidates") or []
        if not candidates:
            raise RuntimeError("پاسخی از مدل دریافت نشد.")
        out_text = candidates[0].get("content", {}).get("parts", [{}])[0].get("text", "")
        return _extract_json(out_text) if expect_json else out_text.strip()

    elif provider in ("openai", "ollama"):
        # OpenAI-compatible chat completions (supports OpenAI, OpenRouter, Groq, Ollama, etc.)
        if provider == "openai" and not api_key and not base_url.startswith("http://127.0.0.1") and not base_url.startswith("http://localhost"):
            raise ValueError("کلید API در تنظیمات وارد نشده است.")
        endpoint_root = base_url or (
            "http://127.0.0.1:11434/v1" if provider == "ollama" else "https://api.openai.com/v1"
        )
        chosen_model = model or ("llama3.1" if provider == "ollama" else "gpt-4o-mini")
        url = f"{endpoint_root}/chat/completions"
        headers = {"Content-Type": "application/json", "User-Agent": "AirEnglish/1.0"}
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"

        payload = {
            "model": chosen_model,
            "temperature": 0.4,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        if expect_json and provider == "openai":
            payload["response_format"] = {"type": "json_object"}

        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers=headers,
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                body = json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            err_body = e.read().decode("utf-8", errors="replace")
            raise RuntimeError(f"خطای سرویس هوش مصنوعی ({e.code}): {err_body[:240]}")
        except urllib.error.URLError as e:
            raise RuntimeError(f"عدم دسترسی به سرویس هوش مصنوعی: {e.reason}")

        out_text = body["choices"][0]["message"]["content"]
        return _extract_json(out_text) if expect_json else out_text.strip()

    raise ValueError(f"سرویس هوش مصنوعی نامعتبر: {provider}")


def review_journal_with_ai(settings: Dict[str, str], text: str, prompt_en: str = "") -> Dict[str, Any]:
    system_prompt = (
        "You are an encouraging, expert English writing coach for a Persian (Farsi) speaker. "
        "Analyze the user's short English journal entry and return ONLY valid JSON with these exact keys:\n"
        "{\n"
        '  "score": <integer 0-100>,\n'
        '  "corrected_text": "<grammatically corrected version preserving user\'s voice>",\n'
        '  "native_rewrite": "<more natural, idiomatic native-speaker rewrite>",\n'
        '  "encouragement_fa": "<warm, concise feedback in Persian (1-2 sentences)>",\n'
        '  "corrections": [\n'
        '    {"original": "<exact snippet>", "fixed": "<corrected snippet>", "explanation_fa": "<clear explanation in Persian>"}\n'
        "  ],\n"
        '  "vocab_upgrades": [\n'
        '    {"word": "<idiom or collocation>", "meaning_fa": "<Persian meaning>", "example": "<short example>"}\n'
        "  ]\n"
        "}"
    )
    user_prompt = f"Writing prompt (optional): {prompt_en}\n\nUser's English text:\n{text}"
    return call_llm(settings, system_prompt, user_prompt, expect_json=True)


def enrich_word_with_ai(settings: Dict[str, str], front: str) -> Dict[str, Any]:
    system_prompt = (
        "You are an English-Persian lexicographer. Given an English word, phrasal verb, or idiom, "
        "return ONLY valid JSON with these exact keys:\n"
        "{\n"
        '  "front": "<clean canonical form>",\n'
        '  "phonetic": "<IPA pronunciation, e.g. /ɪnˈevɪtəbəl/>",\n'
        '  "part_of_speech": "<noun / verb / adjective / phrasal verb / idiom / collocation>",\n'
        '  "meaning_fa": "<natural, accurate Persian meaning>",\n'
        '  "definition_en": "<concise English definition>",\n'
        '  "example_en": "<natural modern sentence using the expression>",\n'
        '  "example_fa": "<natural Persian translation of example_en>",\n'
        '  "cloze_sentence": "<example_en with the target expression replaced by ____>",\n'
        '  "level": "<A2 | B1 | B2 | C1>"\n'
        "}"
    )
    return call_llm(settings, system_prompt, f"Expression: {front}", expect_json=True)


def chat_with_tutor_ai(settings: Dict[str, str], history: List[Dict[str, str]], message: str) -> Dict[str, Any]:
    system_prompt = (
        "You are a friendly English conversation partner for daily 5-minute speaking/chatting practice. "
        "Keep your reply concise (2-3 natural English sentences) and ask one engaging follow-up question to keep the conversation flowing. "
        "If the user's message had any grammar or unnatural phrasing, include a gentle correction in Persian. "
        "Return ONLY valid JSON:\n"
        "{\n"
        '  "reply_en": "<your natural English conversational reply + follow-up question>",\n'
        '  "correction_fa": "<empty string if user\'s English was completely natural, otherwise brief tip + corrected sentence in Persian/English>"\n'
        "}"
    )
    convo_lines = []
    for turn in history[-8:]:
        role = "Tutor" if turn.get("role") == "assistant" else "Learner"
        convo_lines.append(f"{role}: {turn.get('content', '')}")
    convo_lines.append(f"Learner: {message}")
    return call_llm(settings, system_prompt, "\n".join(convo_lines), expect_json=True)


def lookup_free_dictionary(word: str) -> Optional[Dict[str, Any]]:
    """Fallback free dictionary lookup (no API key needed) via dictionaryapi.dev."""
    clean = word.strip()
    if not clean:
        return None
    url = f"https://api.dictionaryapi.dev/api/v2/entries/en/{urllib.parse.quote(clean)}"
    req = urllib.request.Request(url, headers={"User-Agent": "AirEnglish/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=6) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        if not isinstance(data, list) or not data:
            return None
        entry = data[0]
        phonetic = entry.get("phonetic") or ""
        if not phonetic:
            for p in entry.get("phonetics") or []:
                if p.get("text"):
                    phonetic = p["text"]
                    break
        meanings = entry.get("meanings") or []
        pos = meanings[0].get("partOfSpeech", "") if meanings else ""
        defn = ""
        example = ""
        for m in meanings:
            for d in m.get("definitions") or []:
                if not defn and d.get("definition"):
                    defn = d["definition"]
                if not example and d.get("example"):
                    example = d["example"]
        cloze = ""
        if example and clean.lower() in example.lower():
            cloze = re.sub(re.escape(clean), "____", example, count=1, flags=re.IGNORECASE)
        return {
            "front": entry.get("word", clean),
            "phonetic": phonetic,
            "part_of_speech": pos,
            "definition_en": defn,
            "example_en": example,
            "cloze_sentence": cloze,
        }
    except Exception:
        return None
