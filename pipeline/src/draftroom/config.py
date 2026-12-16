"""Configuration and path resolution for Draft Room pipeline."""

from __future__ import annotations

import os
from pathlib import Path

PIPELINE_DIR = Path(__file__).resolve().parents[2]
REPO_ROOT = PIPELINE_DIR.parent
DEFAULT_DB_PATH = PIPELINE_DIR / ".data" / "draftroom.duckdb"
DEFAULT_DDRAGON_DIR = PIPELINE_DIR / ".data" / "ddragon"
DEFAULT_EXPORT_DIR = REPO_ROOT / "web" / "public" / "data"
DEFAULT_TRAIN_REPORT_PATH = PIPELINE_DIR / ".data" / "train-report.json"
DEFAULT_PARITY_FIXTURE_PATH = (
    REPO_ROOT / "web" / "src" / "core" / "winmodel" / "__fixtures__" / "parity.json"
)
DEFAULT_DATA_DIR_REL = "../stl-hackathon-2026-grid-starter"


def resolve_data_dir(explicit: str | Path | None = None) -> Path:
    """Resolve the GRID starter data directory.

    Precedence:
    1. Explicit CLI argument
    2. STL_DATA_DIR environment variable
    3. ../stl-hackathon-2026-grid-starter relative to CWD (if it exists)
    4. ../stl-hackathon-2026-grid-starter relative to repo root
    """
    if explicit is not None:
        return Path(explicit).expanduser().resolve()

    env_val = os.environ.get("STL_DATA_DIR")
    if env_val:
        return Path(env_val).expanduser().resolve()

    cwd_candidate = Path(DEFAULT_DATA_DIR_REL).resolve()
    if cwd_candidate.exists():
        return cwd_candidate

    return (REPO_ROOT / DEFAULT_DATA_DIR_REL).resolve()


def resolve_db_path(explicit: str | Path | None = None) -> Path:
    """Resolve the DuckDB file path and ensure its parent directory exists."""
    path = (
        Path(
            explicit,
        ).expanduser().resolve() if explicit is not None else DEFAULT_DB_PATH
    )
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def resolve_ddragon_dir(explicit: str | Path | None = None) -> Path:
    """Resolve the local git-ignored Data Dragon cache directory."""
    path = (
        Path(
            explicit,
        ).expanduser().resolve() if explicit is not None else DEFAULT_DDRAGON_DIR
    )
    path.mkdir(parents=True, exist_ok=True)
    return path


def resolve_export_dir(explicit: str | Path | None = None) -> Path:
    """Resolve the static web export directory (default: web/public/data)."""
    path = (
        Path(
            explicit,
        ).expanduser().resolve() if explicit is not None else DEFAULT_EXPORT_DIR
    )
    path.mkdir(parents=True, exist_ok=True)
    return path


def resolve_train_report_path(explicit: str | Path | None = None) -> Path:
    """Resolve the git-ignored training report path (default:
    pipeline/.data/train-report.json)."""
    path = (
        Path(
            explicit,
        ).expanduser().resolve() if explicit is not None else DEFAULT_TRAIN_REPORT_PATH
    )
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def resolve_parity_fixture_path(explicit: str | Path | None = None) -> Path:
    """Resolve the browser parity fixture path."""
    path = (
        Path(
            explicit,
        ).expanduser().resolve() if explicit is not None else
        DEFAULT_PARITY_FIXTURE_PATH
    )
    path.parent.mkdir(parents=True, exist_ok=True)
    return path
