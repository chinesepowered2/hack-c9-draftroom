"""Offline unit tests for partial-state merging, session splitting, and event replay."""

from __future__ import annotations

from typing import Any

from draftroom.build import STANDARD_PRO_DRAFT_ORDER
from draftroom.meta import SeriesIndexEntry
from draftroom.replay import replay_envelopes
from draftroom.state import apply_series_state, remove_game_from_state

PRO_SLOTS: list[tuple[str, str]] = [
    ("ban", "blue"),
    ("ban", "red"),
    ("ban", "blue"),
    ("ban", "red"),
    ("ban", "blue"),
    ("ban", "red"),
    ("pick", "blue"),
    ("pick", "red"),
    ("pick", "red"),
    ("pick", "blue"),
    ("pick", "blue"),
    ("pick", "red"),
    ("ban", "red"),
    ("ban", "blue"),
    ("ban", "red"),
    ("ban", "blue"),
    ("pick", "red"),
    ("pick", "blue"),
    ("pick", "blue"),
    ("pick", "red"),
]


def _entry(series_id: str = "900001") -> SeriesIndexEntry:
    return SeriesIndexEntry(
        series_id=series_id,
        event="LCS - Split 1 2026",
        stage="Regular Season",
        scheduled_start="2026-01-24T21:00:00Z",
        teams="Cloud9 Kia vs Team Liquid",
        file_rel=f"lol/events_{series_id}_grid.jsonl.zst",
    )


def _envelope(seq: int, events: list[dict[str, Any]], series_id: str = "900001") -> dict[str, Any]:
    return {
        "id": f"env-{seq}",
        "correlationId": f"corr-{seq}",
        "occurredAt": "2026-01-24T21:05:00.000Z",
        "seriesId": series_id,
        "sequenceNumber": seq,
        "events": events,
    }


def _make_draft_envelopes(
    game_id: str,
    blue_team_id: str,
    red_team_id: str,
    start_seq: int = 2,
    champ_prefix: str = "champ",
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Generate 20 synthetic pro draft envelopes and matching final draftActions."""
    envs: list[dict[str, Any]] = []
    state_draft_actions: list[dict[str, Any]] = []
    for idx, (kind, side) in enumerate(PRO_SLOTS):
        tid = blue_team_id if side == "blue" else red_team_id
        cid = f"{champ_prefix}-{idx}"
        cname = f"Champ{idx}"
        ev_type = "team-banned-character" if kind == "ban" else "team-picked-character"
        da = {
            "id": f"draft-action-{idx + 1}",
            "sequenceNumber": idx + 1,
            "type": kind,
            "drafter": {"id": tid, "type": "team"},
            "draftable": {"id": cid, "type": "character", "name": cname},
        }
        state_draft_actions.append(da)
        envs.append(
            _envelope(
                start_seq + idx,
                [
                    {
                        "id": f"ev-{start_seq + idx}",
                        "type": ev_type,
                        "actor": {
                            "type": "team",
                            "id": tid,
                            "state": {"id": tid, "side": side},
                        },
                        "target": {
                            "type": "character",
                            "id": cid,
                            "state": {"id": cid, "name": cname},
                        },
                        "includesFullState": False,
                        "seriesState": {
                            "id": "900001",
                            "games": [{"id": game_id, "draftActions": [da]}],
                        },
                    }
                ],
            )
        )
    return envs, state_draft_actions


def test_partial_state_merge_preserves_missing_games() -> None:
    full_state = {
        "id": "900001",
        "format": "best-of-3",
        "valid": True,
        "teams": [
            {"id": "47351", "name": "Cloud9 Kia", "score": 1},
            {"id": "47363", "name": "Team Liquid", "score": 0},
        ],
        "games": [
            {
                "id": "g1",
                "sequenceNumber": 1,
                "finished": True,
                "clock": {"currentSeconds": 1800},
                "teams": [
                    {"id": "47351", "side": "blue", "won": True, "players": [{"id": "p1", "name": "P1"}]},
                    {"id": "47363", "side": "red", "won": False, "players": [{"id": "p2", "name": "P2"}]},
                ],
            },
            {
                "id": "g2",
                "sequenceNumber": 2,
                "finished": False,
                "clock": {"currentSeconds": 100},
                "teams": [
                    {"id": "47351", "side": "red", "players": [{"id": "p1", "name": "P1"}]},
                    {"id": "47363", "side": "blue", "players": [{"id": "p2", "name": "P2"}]},
                ],
            },
        ],
    }

    state = apply_series_state(None, full_state, includes_full_state=True)
    # Partial update only touches g2 clock and p1 position; g1 must NOT be deleted.
    partial = {
        "id": "900001",
        "games": [
            {
                "id": "g2",
                "clock": {"currentSeconds": 125},
                "teams": [
                    {
                        "id": "47351",
                        "players": [{"id": "p1", "position": {"x": 5000.0, "y": 6000.0}}],
                    }
                ],
            }
        ],
    }
    merged = apply_series_state(state, partial, includes_full_state=False)
    assert merged is not None
    game_ids = [g["id"] for g in merged["games"]]
    assert game_ids == ["g1", "g2"]
    assert merged["games"][0]["finished"] is True
    assert merged["games"][1]["clock"]["currentSeconds"] == 125
    assert merged["games"][1]["teams"][0]["side"] == "red"
    assert merged["games"][1]["teams"][0]["players"][0]["position"] == {"x": 5000.0, "y": 6000.0}
    assert merged["games"][1]["teams"][0]["players"][0]["name"] == "P1"

    # Explicit removal via remove_game_from_state deletes only the specified game.
    remove_game_from_state(merged, "g1")
    assert [g["id"] for g in merged["games"]] == ["g2"]


def test_draft_extraction_20_actions_and_mismatch_warning() -> None:
    draft_envs, state_das = _make_draft_envelopes("game-1", "47351", "47363", start_seq=2)
    # Intentionally swap first two actions in final full state to verify warning + event order preference
    swapped_state_das = list(state_das)
    swapped_state_das[0], swapped_state_das[1] = (
        {**state_das[1], "sequenceNumber": 1},
        {**state_das[0], "sequenceNumber": 2},
    )

    envelopes = [
        _envelope(1, [{"type": "grid-started-feed", "includesFullState": False}]),
        *draft_envs,
        _envelope(
            22,
            [
                {
                    "type": "series-ended-game",
                    "includesFullState": True,
                    "seriesState": {
                        "id": "900001",
                        "format": "best-of-3",
                        "startedAt": "2026-01-24T21:00:00Z",
                        "valid": True,
                        "teams": [
                            {"id": "47351", "name": "Cloud9 Kia", "score": 1},
                            {"id": "47363", "name": "Team Liquid", "score": 0},
                        ],
                        "games": [
                            {
                                "id": "game-1",
                                "sequenceNumber": 1,
                                "titleVersion": {"name": "16.2"},
                                "startedAt": "2026-01-24T21:05:00Z",
                                "finished": True,
                                "clock": {"currentSeconds": 1820},
                                "draftActions": swapped_state_das,
                                "teams": [
                                    {"id": "47351", "side": "blue", "won": True, "players": []},
                                    {"id": "47363", "side": "red", "won": False, "players": []},
                                ],
                            }
                        ],
                    },
                }
            ],
        ),
    ]

    parsed = replay_envelopes(envelopes, series_entry=_entry())
    assert len(parsed.game_rows) == 1
    assert len(parsed.draft_rows) == 20
    assert [r[1] for r in parsed.draft_rows] == list(range(20))
    observed_order = ",".join(f"{r[2]}:{r[4]}" for r in parsed.draft_rows)
    assert observed_order == STANDARD_PRO_DRAFT_ORDER
    # Event order must be preferred over swapped final state
    assert parsed.draft_rows[0][5] == "champ-0"
    assert parsed.draft_rows[1][5] == "champ-1"
    assert any("preferring event order" in w for w in parsed.warnings)


def test_bang_reversal_of_game_start_drops_game_and_derived_rows() -> None:
    bad_draft_envs, bad_das = _make_draft_envelopes("game-bad", "47351", "47363", start_seq=2, champ_prefix="bad")
    good_draft_envs, good_das = _make_draft_envelopes("game-good", "47351", "47363", start_seq=30, champ_prefix="good")

    envelopes = [
        _envelope(1, [{"type": "grid-started-feed", "includesFullState": False}]),
        *bad_draft_envs,
        _envelope(
            22,
            [
                {
                    "type": "series-started-game",
                    "actor": {"type": "series", "id": "900001"},
                    "target": {"type": "game", "id": "game-bad"},
                    "includesFullState": True,
                    "seriesState": {
                        "id": "900001",
                        "format": "best-of-3",
                        "valid": True,
                        "teams": [
                            {"id": "47351", "score": 0},
                            {"id": "47363", "score": 0},
                        ],
                        "games": [
                            {
                                "id": "game-bad",
                                "sequenceNumber": 1,
                                "clock": {"currentSeconds": 60},
                                "draftActions": bad_das,
                                "teams": [
                                    {
                                        "id": "47351",
                                        "side": "blue",
                                        "players": [
                                            {"id": "p1", "name": "Blaber", "position": {"x": 1000.0, "y": 2000.0}}
                                        ],
                                    },
                                    {
                                        "id": "47363",
                                        "side": "red",
                                        "players": [
                                            {"id": "p2", "name": "UmTi", "position": {"x": 9000.0, "y": 8000.0}}
                                        ],
                                    },
                                ],
                            }
                        ],
                    },
                }
            ],
        ),
        # Objective, kill, tower, position on game-bad
        _envelope(
            23,
            [
                {
                    "type": "player-killed-player",
                    "actor": {"type": "player", "id": "p1", "state": {"teamId": "47351"}},
                    "target": {"type": "player", "id": "p2"},
                    "includesFullState": False,
                    "seriesState": {"id": "900001", "games": [{"id": "game-bad", "clock": {"currentSeconds": 95}}]},
                },
                {
                    "type": "player-completed-slayVoidGrub",
                    "actor": {"type": "player", "id": "p1", "state": {"teamId": "47351"}},
                    "target": {"type": "slayVoidGrub", "id": "slayVoidGrub"},
                    "includesFullState": False,
                    "seriesState": {"id": "900001", "games": [{"id": "game-bad", "clock": {"currentSeconds": 370}}]},
                },
            ],
        ),
        # Roll back game-bad!
        _envelope(
            24,
            [
                {
                    "type": "series-!started-game",
                    "actor": {"type": "series", "id": "900001"},
                    "target": {"type": "game", "id": "game-bad"},
                    "includesFullState": False,
                    "seriesState": {"id": "900001", "games": []},
                }
            ],
        ),
        # Replay as game-good
        *good_draft_envs,
        _envelope(
            50,
            [
                {
                    "type": "series-started-game",
                    "actor": {"type": "series", "id": "900001"},
                    "target": {"type": "game", "id": "game-good"},
                    "includesFullState": True,
                    "seriesState": {
                        "id": "900001",
                        "format": "best-of-3",
                        "valid": True,
                        "teams": [
                            {"id": "47351", "score": 0},
                            {"id": "47363", "score": 0},
                        ],
                        "games": [
                            {
                                "id": "game-good",
                                "sequenceNumber": 1,
                                "clock": {"currentSeconds": 10},
                                "draftActions": good_das,
                                "teams": [
                                    {
                                        "id": "47351",
                                        "side": "blue",
                                        "players": [
                                            {"id": "p1", "name": "Blaber", "position": {"x": 1200.0, "y": 1300.0}}
                                        ],
                                    },
                                    {
                                        "id": "47363",
                                        "side": "red",
                                        "players": [
                                            {"id": "p2", "name": "UmTi", "position": {"x": 13000.0, "y": 13500.0}}
                                        ],
                                    },
                                ],
                            }
                        ],
                    },
                }
            ],
        ),
        # StateDelta position at t=12 (same 5s bucket as 10 -> skipped) and t=15 (new 5s bucket -> kept)
        # Plus t=250 (>240 -> ignored)
        _envelope(
            51,
            [
                {
                    "type": "player-used-ability",
                    "actor": {
                        "type": "player",
                        "id": "p1",
                        "stateDelta": {"position": {"x": 1250.0, "y": 1350.0}},
                    },
                    "includesFullState": False,
                    "seriesState": {"id": "900001", "games": [{"id": "game-good", "clock": {"currentSeconds": 12}}]},
                },
                {
                    "type": "player-used-ability",
                    "actor": {
                        "type": "player",
                        "id": "p1",
                        "stateDelta": {"position": {"x": 3000.0, "y": 3500.0}},
                    },
                    "includesFullState": False,
                    "seriesState": {"id": "900001", "games": [{"id": "game-good", "clock": {"currentSeconds": 15}}]},
                },
                {
                    "type": "player-used-ability",
                    "actor": {
                        "type": "player",
                        "id": "p1",
                        "stateDelta": {"position": {"x": 7000.0, "y": 7500.0}},
                    },
                    "includesFullState": False,
                    "seriesState": {"id": "900001", "games": [{"id": "game-good", "clock": {"currentSeconds": 250}}]},
                },
            ],
        ),
        # Dragon slay with both elemental drake and generic slayDragon in same envelope -> only 1 row!
        _envelope(
            52,
            [
                {
                    "type": "player-completed-slayHextechDrake",
                    "actor": {"type": "player", "id": "p1", "state": {"teamId": "47351"}},
                    "target": {"type": "slayHextechDrake", "id": "slayHextechDrake"},
                    "includesFullState": False,
                    "seriesState": {"id": "900001", "games": [{"id": "game-good", "clock": {"currentSeconds": 480}}]},
                },
                {
                    "type": "player-completed-slayDragon",
                    "actor": {"type": "player", "id": "p1", "state": {"teamId": "47351"}},
                    "target": {"type": "slayDragon", "id": "slayDragon"},
                    "includesFullState": False,
                    "seriesState": {"id": "900001", "games": [{"id": "game-good", "clock": {"currentSeconds": 480}}]},
                },
            ],
        ),
        # First blood and first tower (by team)
        _envelope(
            53,
            [
                {
                    "type": "player-killed-player",
                    "actor": {"type": "player", "id": "p2", "state": {"teamId": "47363"}},
                    "target": {"type": "player", "id": "p1"},
                    "includesFullState": False,
                    "seriesState": {"id": "900001", "games": [{"id": "game-good", "clock": {"currentSeconds": 260}}]},
                },
                {
                    "type": "team-destroyed-tower",
                    "actor": {"type": "team", "id": "47351"},
                    "target": {"type": "tower", "id": "red-top-1"},
                    "includesFullState": False,
                    "seriesState": {"id": "900001", "games": [{"id": "game-good", "clock": {"currentSeconds": 820}}]},
                },
            ],
        ),
        _envelope(
            54,
            [
                {
                    "type": "series-ended-game",
                    "includesFullState": True,
                    "seriesState": {
                        "id": "900001",
                        "format": "best-of-3",
                        "valid": True,
                        "teams": [
                            {"id": "47351", "score": 1},
                            {"id": "47363", "score": 0},
                        ],
                        "games": [
                            {
                                "id": "game-good",
                                "sequenceNumber": 1,
                                "finished": True,
                                "clock": {"currentSeconds": 1900},
                                "draftActions": good_das,
                                "teams": [
                                    {"id": "47351", "side": "blue", "won": True, "players": []},
                                    {"id": "47363", "side": "red", "won": False, "players": []},
                                ],
                            }
                        ],
                    },
                }
            ],
        ),
    ]

    parsed = replay_envelopes(envelopes, series_entry=_entry())

    # Only game-good survives; game-bad and all its derived rows are gone
    assert [g[0] for g in parsed.game_rows] == ["game-good"]
    assert all(r[0] == "game-good" for r in parsed.draft_rows)
    assert len(parsed.draft_rows) == 20
    assert parsed.draft_rows[0][5] == "good-0"

    # Only the deduplicated hextech dragon on game-good survives
    assert parsed.objective_rows == [("game-good", "47351", "dragon", 480, "hextech")]

    # Firsts only on game-good
    assert parsed.first_rows == [("game-good", "47363", 260, "47351", 820)]

    # Early positions only on game-good, downsampled per 5s and <= 240s
    assert all(p[0] == "game-good" for p in parsed.position_rows)
    p1_samples = [(p[2], p[3], p[4]) for p in parsed.position_rows if p[1] == "p1"]
    assert p1_samples == [(10, 1200.0, 1300.0), (15, 3000.0, 3500.0)]


def test_two_session_file_keeps_only_valid_session_2885343_pattern() -> None:
    s1_draft, s1_das = _make_draft_envelopes("sess1-game1", "47363", "47351", start_seq=2, champ_prefix="s1")
    s2_draft, s2_das = _make_draft_envelopes("sess2-game1", "47363", "47351", start_seq=2, champ_prefix="s2")

    envelopes = [
        # Session 1 (valid)
        _envelope(1, [{"type": "grid-started-feed", "includesFullState": False}], series_id="2885343"),
        *s1_draft,
        _envelope(
            22,
            [
                {
                    "type": "series-ended-game",
                    "includesFullState": True,
                    "seriesState": {
                        "id": "2885343",
                        "format": "best-of-3",
                        "valid": True,
                        "teams": [
                            {"id": "47363", "score": 2},
                            {"id": "47351", "score": 0},
                        ],
                        "games": [
                            {
                                "id": "sess1-game1",
                                "sequenceNumber": 1,
                                "finished": True,
                                "clock": {"currentSeconds": 1750},
                                "draftActions": s1_das,
                                "teams": [
                                    {"id": "47363", "side": "blue", "won": True, "players": []},
                                    {"id": "47351", "side": "red", "won": False, "players": []},
                                ],
                            }
                        ],
                    },
                }
            ],
            series_id="2885343",
        ),
        _envelope(23, [{"type": "grid-ended-feed", "includesFullState": False}], series_id="2885343"),
        # Session 2 (invalid fragment, sequenceNumber restarts at 1)
        _envelope(1, [{"type": "grid-started-feed", "includesFullState": False}], series_id="2885343"),
        *s2_draft,
        _envelope(
            22,
            [
                {
                    "type": "grid-ended-feed",
                    "includesFullState": True,
                    "seriesState": {
                        "id": "2885343",
                        "format": "best-of-3",
                        "valid": False,
                        "teams": [
                            {"id": "47363", "score": 0},
                            {"id": "47351", "score": 0},
                        ],
                        "games": [
                            {
                                "id": "sess2-game1",
                                "sequenceNumber": 1,
                                "finished": False,
                                "clock": {"currentSeconds": 30},
                                "draftActions": s2_das,
                                "teams": [
                                    {"id": "47363", "side": "blue", "won": False, "players": []},
                                    {"id": "47351", "side": "red", "won": False, "players": []},
                                ],
                            }
                        ],
                    },
                }
            ],
            series_id="2885343",
        ),
    ]

    # Authority from meta/games.csv: only session 1 is valid
    parsed = replay_envelopes(envelopes, series_entry=_entry("2885343"), valid_sessions={1})
    assert parsed.series_row[9] is True
    assert parsed.series_row[7] == 2
    assert parsed.series_row[8] == 0
    assert [g[0] for g in parsed.game_rows] == ["sess1-game1"]
    assert all(d[0] == "sess1-game1" for d in parsed.draft_rows)
    assert len(parsed.draft_rows) == 20

    # Also verify fallback mode (valid_sessions=None) drops session 2 because seriesState.valid is False
    parsed_fallback = replay_envelopes(envelopes, series_entry=_entry("2885343"), valid_sessions=None)
    assert [g[0] for g in parsed_fallback.game_rows] == ["sess1-game1"]

    # Completely invalid series (valid_sessions=set()) records series valid=False and skips all games
    parsed_invalid = replay_envelopes(envelopes, series_entry=_entry("2885343"), valid_sessions=set())
    assert parsed_invalid.series_row[9] is False
    assert parsed_invalid.game_rows == []
    assert parsed_invalid.draft_rows == []
