"""Command-line interface for the Draft Room data pipeline."""

from __future__ import annotations

import argparse
import logging
import sys
from typing import Sequence

from draftroom.build import format_report, run_build
from draftroom.config import resolve_data_dir, resolve_db_path
from draftroom.ingest import run_ingest


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="draftroom",
        description="Draft Room data pipeline for League of Legends Fearless Draft analysis.",
    )
    parser.add_argument(
        "-v",
        "--verbose",
        action="store_true",
        help="Enable debug logging.",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_ingest = sub.add_parser("ingest", help="Stream GRID LoL feeds into DuckDB.")
    p_ingest.add_argument(
        "--workers",
        type=int,
        default=4,
        help="Number of ProcessPoolExecutor workers (default: 4).",
    )
    p_ingest.add_argument(
        "--force",
        action="store_true",
        help="Re-ingest all series even when size and mtime are unchanged.",
    )
    p_ingest.add_argument(
        "--data-dir",
        type=str,
        default=None,
        help="Path to stl-hackathon-2026-grid-starter (default: STL_DATA_DIR or ../stl-hackathon-2026-grid-starter).",
    )
    p_ingest.add_argument(
        "--db",
        type=str,
        default=None,
        help="Path to DuckDB file (default: pipeline/.data/draftroom.duckdb).",
    )
    p_ingest.add_argument(
        "--series",
        nargs="+",
        default=None,
        help="Optional list of specific series_ids to ingest.",
    )

    p_build = sub.add_parser("build", help="Compute Fearless checks, draft order checks, and coverage.")
    p_build.add_argument(
        "--data-dir",
        type=str,
        default=None,
        help="Path to stl-hackathon-2026-grid-starter (for meta/teams.csv).",
    )
    p_build.add_argument(
        "--db",
        type=str,
        default=None,
        help="Path to DuckDB file (default: pipeline/.data/draftroom.duckdb).",
    )

    sub.add_parser("train", help="Train win probability model (not implemented yet).")
    sub.add_parser("export", help="Export static aggregates to web/ (not implemented yet).")

    return parser


def main(argv: Sequence[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    logging.basicConfig(
        level=logging.DEBUG if args.verbose else logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
        stream=sys.stderr,
    )

    if args.command == "ingest":
        data_dir = resolve_data_dir(args.data_dir)
        db_path = resolve_db_path(args.db)
        series_filter = set(args.series) if args.series else None
        summary = run_ingest(
            data_dir=data_dir,
            db_path=db_path,
            workers=max(1, args.workers),
            force=args.force,
            series_filter=series_filter,
        )
        print(
            f"Ingest finished: indexed={summary.total_indexed}, "
            f"ingested={summary.ingested}, skipped={summary.skipped}, "
            f"warnings={summary.warnings_count}, elapsed={summary.elapsed_s:.2f}s"
        )
        return 0

    if args.command == "build":
        data_dir = resolve_data_dir(args.data_dir)
        db_path = resolve_db_path(args.db)
        report = run_build(data_dir=data_dir, db_path=db_path)
        print(format_report(report))
        return 0

    if args.command in ("train", "export"):
        print("not implemented yet")
        return 0

    parser.print_help()
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
