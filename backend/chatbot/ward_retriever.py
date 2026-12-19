"""Ward resolver using actual HeatWatch database / demographic registry (01-48)."""

from __future__ import annotations

import re
from typing import Any

from backend.app.services.store import store


def get_all_wards() -> dict[str, dict[str, Any]]:
    """Return all valid Ahmedabad wards keyed by zero-padded ward_id ('01'..'48')."""
    return store._load_local_demographics()


def resolve_ward_ids(text: str, explicit_ward_id: str | None = None) -> tuple[list[str], list[str]]:
    """Extract valid ward IDs and any invalid numeric ward references from text.

    Returns (valid_ward_ids, invalid_ward_refs).
    """
    wards = get_all_wards()
    valid: list[str] = []
    invalid: list[str] = []

    if explicit_ward_id is not None and str(explicit_ward_id).strip() != "":
        wid = str(explicit_ward_id).strip().zfill(2)
        if wid in wards:
            valid.append(wid)
        else:
            invalid.append(str(explicit_ward_id).strip())

    # Match "ward 12", "ward #08", "ward no 15"
    for match in re.finditer(r"\bward\s*(?:no\.?|number|#)?\s*(\d{1,3})\b", text, re.IGNORECASE):
        raw_num = match.group(1)
        wid = str(int(raw_num)).zfill(2)
        if wid in wards:
            if wid not in valid:
                valid.append(wid)
        else:
            if raw_num not in invalid:
                invalid.append(raw_num)

    # Match ward names (longest first to avoid partial shadowing)
    lowered = text.lower()
    for wid, info in sorted(wards.items(), key=lambda kv: len(kv[1]["ward_name"]), reverse=True):
        wname = str(info["ward_name"]).lower()
        if len(wname) >= 4 and re.search(rf"\b{re.escape(wname)}\b", lowered):
            if wid not in valid:
                valid.append(wid)

    return valid, invalid


def get_ward_metadata(ward_id: str) -> dict[str, Any] | None:
    wid = str(ward_id).strip().zfill(2)
    return get_all_wards().get(wid)
