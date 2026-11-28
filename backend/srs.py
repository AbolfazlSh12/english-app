"""
SM-2 Spaced Repetition Algorithm tailored for daily language learning.
Ratings:
  1 = Again (فراموش کردم) -> Reset repetitions, review very soon / tomorrow
  2 = Hard  (سخت بود)     -> Small interval increase, slight ease penalty
  3 = Good  (خوب بود)     -> Standard SM-2 interval progression
  4 = Easy  (خیلی راحت)   -> Larger interval jump + ease bonus
"""

from datetime import datetime, timedelta
from typing import Dict, Any


def calculate_next_review(
    rating: int,
    repetitions: int,
    interval_days: float,
    ease_factor: float,
) -> Dict[str, Any]:
    now = datetime.now()
    rating = max(1, min(4, int(rating)))
    ease = float(ease_factor or 2.5)
    reps = int(repetitions or 0)
    interval = float(interval_days or 0.0)

    if rating == 1:
        # Again: review again in 10 minutes (within today's session) and reset streak
        reps = 0
        interval = 0.0
        ease = max(1.3, ease - 0.2)
        next_due = now + timedelta(minutes=10)
        status = "learning"
    elif rating == 2:
        # Hard
        if reps == 0:
            interval = 1.0
        elif reps == 1:
            interval = 2.0
        else:
            interval = max(1.0, round(interval * 1.2, 1))
        reps += 1
        ease = max(1.3, ease - 0.15)
        next_due = now + timedelta(days=interval)
        status = "review"
    elif rating == 3:
        # Good
        if reps == 0:
            interval = 1.0
        elif reps == 1:
            interval = 3.0
        else:
            interval = max(1.0, round(interval * ease, 1))
        reps += 1
        next_due = now + timedelta(days=interval)
        status = "mastered" if interval >= 21 else "review"
    else:
        # Easy (rating == 4)
        if reps == 0:
            interval = 4.0
        elif reps == 1:
            interval = 7.0
        else:
            interval = max(2.0, round(interval * ease * 1.3, 1))
        reps += 1
        ease = min(3.2, ease + 0.15)
        next_due = now + timedelta(days=interval)
        status = "mastered" if interval >= 21 else "review"

    return {
        "repetitions": reps,
        "interval_days": interval,
        "ease_factor": round(ease, 2),
        "due_at": next_due.isoformat(timespec="seconds"),
        "status": status,
    }


def preview_intervals(repetitions: int, interval_days: float, ease_factor: float) -> Dict[str, str]:
    """Return human-readable Persian labels for each rating button."""
    labels = {}
    for r in (1, 2, 3, 4):
        if r == 1:
            labels[str(r)] = "۱۰ دقیقه"
            continue
        res = calculate_next_review(r, repetitions, interval_days, ease_factor)
        days = res["interval_days"]
        if days <= 1:
            labels[str(r)] = "۱ روز"
        elif days < 30:
            labels[str(r)] = f"{int(round(days))} روز"
        else:
            months = round(days / 30, 1)
            labels[str(r)] = f"{months:g} ماه"
    return labels
