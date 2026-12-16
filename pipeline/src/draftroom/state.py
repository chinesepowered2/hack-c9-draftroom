"""Partial-state merging and full-state replacement for GRID seriesState."""

from __future__ import annotations

from typing import Any


def merge_list_by_id(base: list[Any], patch: list[Any]) -> list[Any]:
    """Merge a list of dict objects keyed by 'id' into base without deleting missing items.

    If patch contains dicts with an 'id' field (or base does), items with matching
    string IDs are recursively merged in place and new IDs are appended. Items
    present in base but absent from patch are preserved.
    If items are not id-bearing dicts, the patch list replaces base.
    """
    if not patch:
        return base

    is_id_list = any(isinstance(item, dict) and "id" in item for item in patch)
    if not is_id_list:
        return list(patch)

    index: dict[str, int] = {}
    for i, item in enumerate(base):
        if isinstance(item, dict) and "id" in item:
            index[str(item["id"])] = i

    for item in patch:
        if isinstance(item, dict) and "id" in item:
            item_id = str(item["id"])
            pos = index.get(item_id)
            if pos is not None:
                merge_state_inplace(base[pos], item)
            else:
                index[item_id] = len(base)
                base.append(item)
        else:
            base.append(item)
    return base


def merge_state_inplace(base: dict[str, Any], patch: dict[str, Any]) -> dict[str, Any]:
    """Recursively merge partial GRID state `patch` into `base` in place.

    Keys missing from `patch` are preserved in `base`. Lists of dicts with 'id'
    are merged by ID without deleting items missing from `patch`.
    """
    for key, val in patch.items():
        if val is None:
            continue
        existing = base.get(key)
        if isinstance(existing, dict) and isinstance(val, dict):
            merge_state_inplace(existing, val)
        elif isinstance(existing, list) and isinstance(val, list):
            base[key] = merge_list_by_id(existing, val)
        else:
            base[key] = val
    return base


def apply_series_state(
    current_state: dict[str, Any] | None,
    incoming_state: dict[str, Any] | None,
    includes_full_state: bool,
) -> dict[str, Any] | None:
    """Apply an event's seriesState to the tracked state.

    Full states replace the tracked state. Partial states merge by ID.
    """
    if incoming_state is None:
        return current_state
    if includes_full_state or current_state is None:
        return incoming_state
    return merge_state_inplace(current_state, incoming_state)


def remove_game_from_state(state: dict[str, Any] | None, game_id: str) -> None:
    """Explicitly remove a game by ID from state (used on series-!started-game)."""
    if not state:
        return
    games = state.get("games")
    if isinstance(games, list):
        state["games"] = [
            g for g in games if not (isinstance(g, dict) and str(g.get("id")) == game_id)
        ]
