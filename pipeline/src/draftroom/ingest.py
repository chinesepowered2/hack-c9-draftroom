"""Parallel incremental ingest orchestrator for GRID LoL feeds."""

from __future__ import annotations

import logging
import multiprocessing
import time
from concurrent.futures import ProcessPoolExecutor, as_completed
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from draftroom.db import connect, get_ingested_manifest, insert_batch
from draftroom.meta import (
    RosterRow,
    SeriesIndexEntry,
    read_lol_series_index,
    read_meta_characters,
    read_meta_game_patches,
    read_meta_rosters,
    read_valid_sessions,
)
from draftroom.replay import SeriesParseResult, replay_zst_file

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class IngestSummary:
    total_indexed: int
    skipped: int
    ingested: int
    elapsed_s: float
    warnings_count: int


_WORKER_META_PATCHES: dict[str, str] = {}
_WORKER_CHARACTERS_MAP: dict[str, str] = {}


def _init_worker(meta_patches: dict[str, str], characters_map: dict[str, str]) -> None:
    global _WORKER_META_PATCHES, _WORKER_CHARACTERS_MAP
    _WORKER_META_PATCHES = meta_patches
    _WORKER_CHARACTERS_MAP = characters_map


def _worker_parse_series(
    args: tuple[
        Path,
        SeriesIndexEntry,
        set[int] | None,
        int,
        float,
    ],
) -> tuple[SeriesParseResult, int, float]:
    """Top-level picklable worker function for ProcessPoolExecutor."""
    file_path, entry, valid_sess, file_size, file_mtime = args
    parsed = replay_zst_file(
        file_path,
        series_entry=entry,
        valid_sessions=valid_sess,
        meta_patches=_WORKER_META_PATCHES,
        characters_map=_WORKER_CHARACTERS_MAP,
    )
    return parsed, file_size, file_mtime


def _select_rosters_for_series(
    parsed: SeriesParseResult,
    meta_rosters_by_game: dict[str, list[RosterRow]],
) -> tuple[list[tuple[Any, ...]], list[str]]:
    """Prefer meta/rosters.csv where present and cross-check player IDs against feed."""
    feed_by_game: dict[str, list[tuple[Any, ...]]] = {}
    for row in parsed.feed_roster_rows:
        feed_by_game.setdefault(str(row[0]), []).append(row)

    chosen_rows: list[tuple[Any, ...]] = []
    warnings: list[str] = []

    for game_row in parsed.game_rows:
        gid = str(game_row[0])
        meta_rows = meta_rosters_by_game.get(gid)
        feed_rows = feed_by_game.get(gid, [])

        if meta_rows:
            if feed_rows:
                meta_pids = {r.player_id for r in meta_rows}
                feed_pids = {str(r[2]) for r in feed_rows if str(r[4])}
                if feed_pids and meta_pids != feed_pids:
                    warnings.append(
                        f"game {gid}: meta/rosters.csv players ({len(meta_pids)}) differ "
                        f"from feed players ({len(feed_pids)})"
                    )
            for r in meta_rows:
                chosen_rows.append(
                    (
                        r.game_id,
                        r.team_id,
                        r.player_id,
                        r.player_name,
                        r.champion_id,
                        r.champion_name,
                    )
                )
        else:
            # Deduplicate by (game_id, player_id)
            seen_pids: set[str] = set()
            for row in feed_rows:
                pid = str(row[2])
                if pid not in seen_pids:
                    seen_pids.add(pid)
                    chosen_rows.append(row)

    return chosen_rows, warnings


def run_ingest(
    *,
    data_dir: Path,
    db_path: Path,
    workers: int = 4,
    force: bool = False,
    series_filter: set[str] | None = None,
    batch_size: int = 25,
) -> IngestSummary:
    """Ingest all LoL series from lol/series.csv into DuckDB incrementally."""
    t0 = time.perf_counter()

    entries = read_lol_series_index(data_dir)
    if series_filter is not None:
        entries = [e for e in entries if e.series_id in series_filter]

    con = connect(db_path)
    try:
        manifest = {} if force else get_ingested_manifest(con)

        # Determine which series need work
        to_process: list[tuple[SeriesIndexEntry, Path, int, float]] = []
        skipped = 0
        for entry in entries:
            file_path = data_dir / entry.file_rel
            st = file_path.stat()
            file_size = int(st.st_size)
            file_mtime = float(st.st_mtime)
            prev = manifest.get(entry.series_id)
            if not force and prev is not None and prev[0] == file_size and prev[1] == file_mtime:
                skipped += 1
                continue
            to_process.append((entry, file_path, file_size, file_mtime))

        total_indexed = len(entries)
        if not to_process:
            elapsed = time.perf_counter() - t0
            logger.info(
                "Ingest complete: %d indexed, %d skipped, 0 ingested in %.2fs",
                total_indexed,
                skipped,
                elapsed,
            )
            return IngestSummary(
                total_indexed=total_indexed,
                skipped=skipped,
                ingested=0,
                elapsed_s=elapsed,
                warnings_count=0,
            )

        valid_sessions_map = read_valid_sessions(data_dir)
        meta_patches = read_meta_game_patches(data_dir)
        characters_map = read_meta_characters(data_dir)
        meta_rosters_by_game = read_meta_rosters(data_dir, valid_sessions_map)

        logger.info(
            "Starting ingest: %d to process (%d skipped) with %d workers",
            len(to_process),
            skipped,
            workers,
        )

        # Prepare batch buffers
        b_series: list[tuple[Any, ...]] = []
        b_games: list[tuple[Any, ...]] = []
        b_drafts: list[tuple[Any, ...]] = []
        b_rosters: list[tuple[Any, ...]] = []
        b_objs: list[tuple[Any, ...]] = []
        b_firsts: list[tuple[Any, ...]] = []
        b_pos: list[tuple[Any, ...]] = []
        b_manifest: list[tuple[Any, ...]] = []

        ingested = 0
        warnings_count = 0

        def flush_batch() -> None:
            if not b_series:
                return
            insert_batch(
                con,
                series_rows=b_series,
                game_rows=b_games,
                draft_rows=b_drafts,
                roster_rows=b_rosters,
                objective_rows=b_objs,
                first_rows=b_firsts,
                position_rows=b_pos,
                manifest_rows=b_manifest,
            )
            b_series.clear()
            b_games.clear()
            b_drafts.clear()
            b_rosters.clear()
            b_objs.clear()
            b_firsts.clear()
            b_pos.clear()
            b_manifest.clear()

        def consume_result(
            parsed: SeriesParseResult,
            file_size: int,
            file_mtime: float,
        ) -> None:
            nonlocal ingested, warnings_count
            roster_rows, roster_warnings = _select_rosters_for_series(
                parsed, meta_rosters_by_game
            )
            all_warnings = parsed.warnings + roster_warnings
            for w in all_warnings:
                logger.warning("%s", w)
            warnings_count += len(all_warnings)

            now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
            b_series.append(parsed.series_row)
            b_games.extend(parsed.game_rows)
            b_drafts.extend(parsed.draft_rows)
            b_rosters.extend(roster_rows)
            b_objs.extend(parsed.objective_rows)
            b_firsts.extend(parsed.first_rows)
            b_pos.extend(parsed.position_rows)
            b_manifest.append((parsed.series_row[0], file_size, file_mtime, now_utc))

            ingested += 1
            if len(b_series) >= batch_size:
                flush_batch()
            if ingested % 50 == 0 or ingested == len(to_process):
                elapsed_now = time.perf_counter() - t0
                logger.info(
                    "Progress: %d/%d series ingested (%.1fs elapsed)",
                    ingested,
                    len(to_process),
                    elapsed_now,
                )

        task_args = [
            (
                file_path,
                entry,
                valid_sessions_map.get(entry.series_id),
                file_size,
                file_mtime,
            )
            for entry, file_path, file_size, file_mtime in to_process
        ]

        if workers <= 1 or len(task_args) == 1:
            _init_worker(meta_patches, characters_map)
            for item in task_args:
                parsed, fsize, fmtime = _worker_parse_series(item)
                consume_result(parsed, fsize, fmtime)
        else:
            mp_ctx = multiprocessing.get_context("spawn")
            with ProcessPoolExecutor(
                max_workers=workers,
                mp_context=mp_ctx,
                initializer=_init_worker,
                initargs=(meta_patches, characters_map),
            ) as pool:
                futures = [pool.submit(_worker_parse_series, item) for item in task_args]
                for fut in as_completed(futures):
                    parsed, fsize, fmtime = fut.result()
                    consume_result(parsed, fsize, fmtime)

        flush_batch()
    finally:
        con.close()

    elapsed = time.perf_counter() - t0
    logger.info(
        "Ingest complete: %d indexed, %d skipped, %d ingested, %d warnings in %.2fs",
        total_indexed,
        skipped,
        ingested,
        warnings_count,
        elapsed,
    )
    return IngestSummary(
        total_indexed=total_indexed,
        skipped=skipped,
        ingested=ingested,
        elapsed_s=elapsed,
        warnings_count=warnings_count,
    )
