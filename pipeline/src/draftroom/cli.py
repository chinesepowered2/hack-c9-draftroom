"""Command-line interface for the Draft Room data pipeline."""

from __future__ import annotations

import argparse
import logging
import sys
from typing import Sequence

from draftroom.build import format_report, run_build
from draftroom.config import (
    resolve_data_dir,
    resolve_db_path,
    resolve_ddragon_dir,
    resolve_export_dir,
)
from draftroom.ddragon import format_ddragon_summary, run_ddragon
from draftroom.export import DEFAULT_DEMO_SERIES_ID, format_export_summary, run_export
from draftroom.ingest import run_ingest


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="draftroom",
        description="Draft Room data pipeline for League of Legends Fearless Draft "
                    "analysis.",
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
        help="Path to stl-hackathon-2026-grid-starter (default: STL_DATA_DIR or "
             "../stl-hackathon-2026-grid-starter).",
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

    p_build = sub.add_parser(
        "build",
        help="Compute Fearless checks, draft order checks, and coverage.",
    )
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

    p_ddragon = sub.add_parser(
        "ddragon",
        help="Fetch Riot Data Dragon champion metadata into pipeline/.data/ddragon/ "
             "and populate champions table.",
    )
    p_ddragon.add_argument(
        "--data-dir",
        type=str,
        default=None,
        help="Path to stl-hackathon-2026-grid-starter (for meta/characters.csv).",
    )
    p_ddragon.add_argument(
        "--db",
        type=str,
        default=None,
        help="Path to DuckDB file (default: pipeline/.data/draftroom.duckdb).",
    )
    p_ddragon.add_argument(
        "--ddragon-dir",
        type=str,
        default=None,
        help="Path to Data Dragon cache dir (default: pipeline/.data/ddragon).",
    )
    p_ddragon.add_argument(
        "--force",
        action="store_true",
        help="Re-download versions.json and champion.json even if cached.",
    )
    p_ddragon.add_argument(
        "--version",
        type=str,
        default=None,
        help="Optional explicit Data Dragon version to fetch (default: latest).",
    )

    sub.add_parser("train", help="Train win probability model (not implemented yet).")

    p_export = sub.add_parser(
        "export",
        help="Export static JSON aggregates to web/public/data/.",
    )
    p_export.add_argument(
        "--data-dir",
        type=str,
        default=None,
        help="Path to stl-hackathon-2026-grid-starter (for meta/teams.csv).",
    )
    p_export.add_argument(
        "--db",
        type=str,
        default=None,
        help="Path to DuckDB file (default: pipeline/.data/draftroom.duckdb).",
    )
    p_export.add_argument(
        "--out-dir",
        type=str,
        default=None,
        help="Output directory for JSON aggregates (default: web/public/data).",
    )
    p_export.add_argument(
        "--demo-series",
        type=str,
        default=DEFAULT_DEMO_SERIES_ID,
        help=f"Single real series_id to include in demo_series.json (defa"
             f"ult: {DEFAULT_DEMO_SERIES_ID}).",
    )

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
            f"warnings={summary.warnings_count}, elapsed={summary.elapsed_s:.2f}s",
        )
        return 0

    if args.command == "build":
        data_dir = resolve_data_dir(args.data_dir)
        db_path = resolve_db_path(args.db)
        report = run_build(data_dir=data_dir, db_path=db_path)
        print(format_report(report))
        return 0

    if args.command == "ddragon":
        data_dir = resolve_data_dir(args.data_dir)
        db_path = resolve_db_path(args.db)
        ddragon_dir = resolve_ddragon_dir(args.ddragon_dir)
        summary = run_ddragon(
            data_dir=data_dir,
            db_path=db_path,
            ddragon_dir=ddragon_dir,
            force=args.force,
            version=args.version,
        )
        print(format_ddragon_summary(summary))
        return 0

    if args.command == "export":
        data_dir = resolve_data_dir(args.data_dir)
        db_path = resolve_db_path(args.db)
        out_dir = resolve_export_dir(args.out_dir)
        summary = run_export(
            data_dir=data_dir,
            db_path=db_path,
            out_dir=out_dir,
            demo_series_id=args.demo_series,
        )
        print(format_export_summary(summary))
        return 0

    if args.command == "train":
        print("not implemented yet")
        return 0

    parser.print_help()
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
