"""Riot Data Dragon fetcher and GRID champion mapper (`draftroom ddragon`)."""

from __future__ import annotations

import json
import logging
import re
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import duckdb

from draftroom.db import connect
from draftroom.meta import read_meta_characters

logger = logging.getLogger(__name__)

DDRAGON_VERSIONS_URL = "https://ddragon.leagueoflegends.com/api/versions.json"
DDRAGON_CHAMPION_URL_TMPL = (
    "https://ddragon.leagueoflegends.com/cdn/{version}/data/en_US/champion.json"
)

_NON_ALNUM_RE = re.compile(r"[^a-z0-9]")

# Explicit normalized aliases -> Data Dragon champion key (id field in champion.json)
CHAMPION_ALIASES: dict[str, str] = {
    "wukong": "MonkeyKing",
    "monkeyking": "MonkeyKing",
    "renataglasc": "Renata",
    "renata": "Renata",
    "ksante": "KSante",
    "belveth": "Belveth",
    "nunuwillump": "Nunu",
    "nunuandwillump": "Nunu",
    "nunu": "Nunu",
    "kaisa": "Kaisa",
    "chogath": "Chogath",
    "khazix": "Khazix",
    "kogmaw": "KogMaw",
    "reksai": "RekSai",
    "velkoz": "Velkoz",
    "leblanc": "Leblanc",
    "drmundo": "DrMundo",
    "mundo": "DrMundo",
    "fiddlesticks": "Fiddlesticks",
    "jarvaniv": "JarvanIV",
    "leesin": "LeeSin",
    "masteryi": "MasterYi",
    "missfortune": "MissFortune",
    "tahmkench": "TahmKench",
    "twistedfate": "TwistedFate",
    "xinzhao": "XinZhao",
    "aurelionsol": "AurelionSol",
}


@dataclass(frozen=True)
class DDragonChampion:
    dd_key: str
    name: str
    tags: tuple[str, ...]
    partype: str
    resource: str


@dataclass(frozen=True)
class DDragonSummary:
    dd_version: str
    total_champions: int
    matched_champions: int
    draft_champions_total: int
    draft_champions_matched: int
    unmatched: list[tuple[str, str]]

    @property
    def draft_match_rate(self) -> float:
        if self.draft_champions_total == 0:
            return 1.0
        return self.draft_champions_matched / self.draft_champions_total


def normalize_champ_token(name: str) -> str:
    """Normalize champion name to lowercase alphanumeric token."""
    return _NON_ALNUM_RE.sub("", name.strip().lower())


def normalize_resource(partype: str) -> str:
    """Map Data Dragon partype into a compact resource bucket for model features."""
    pt = partype.strip().lower()
    if not pt or pt == "none":
        return "none"
    if pt == "mana":
        return "mana"
    if pt == "energy":
        return "energy"
    if pt in {
        "fury",
        "rage",
        "ferocity",
        "grit",
        "blood well",
        "courage",
        "heat",
        "flow",
    }:
        return "fury"
    return "other"


def _fetch_json(url: str, timeout_s: float = 30.0) -> Any:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "draftroom-pipeline/0.1 (hackathon)"},
    )
    with urllib.request.urlopen(req, timeout=timeout_s) as resp:
        raw = resp.read()
    return json.loads(raw.decode("utf-8"))


def fetch_ddragon_files(
    ddragon_dir: Path,
    *,
    force: bool = False,
    version: str | None = None,
) -> tuple[str, dict[str, Any]]:
    """Fetch and cache Data Dragon versions.json and champion.json into ddragon_dir."""
    ddragon_dir.mkdir(parents=True, exist_ok=True)
    versions_path = ddragon_dir / "versions.json"

    if force or not versions_path.exists():
        logger.info("Fetching Data Dragon versions from %s", DDRAGON_VERSIONS_URL)
        versions_data = _fetch_json(DDRAGON_VERSIONS_URL)
        versions_path.write_text(
            json.dumps(versions_data, separators=(",", ":")),
            encoding="utf-8",
        )
    else:
        versions_data = json.loads(versions_path.read_text(encoding="utf-8"))

    if not isinstance(versions_data, list) or not versions_data:
        raise RuntimeError("Invalid Data Dragon versions.json payload")

    chosen_version = version or str(versions_data[0])
    champ_path = ddragon_dir / f"champion_{chosen_version}.json"

    if force or not champ_path.exists():
        url = DDRAGON_CHAMPION_URL_TMPL.format(version=chosen_version)
        logger.info(
            "Fetching Data Dragon champion.json (%s) from %s",
            chosen_version,
            url,
        )
        champ_payload = _fetch_json(url)
        champ_path.write_text(
            json.dumps(champ_payload, separators=(",", ":")),
            encoding="utf-8",
        )
    else:
        champ_payload = json.loads(champ_path.read_text(encoding="utf-8"))

    meta_path = ddragon_dir / "latest.json"
    meta_path.write_text(
        json.dumps({"version": chosen_version, "championFile": champ_path.name}),
        encoding="utf-8",
    )
    return chosen_version, champ_payload


def build_ddragon_lookup(
    champ_payload: dict[str, Any],
) -> tuple[dict[str, DDragonChampion], dict[str, str]]:
    """Parse Data Dragon champion.json into key->record and normalized-token->key
    maps."""
    data = champ_payload.get("data", {})
    by_key: dict[str, DDragonChampion] = {}
    token_to_key: dict[str, str] = {}

    for key, info in data.items():
        dd_key = str(info.get("id") or key)
        name = str(info.get("name") or dd_key)
        tags_raw = info.get("tags") or []
        tags = tuple(str(t) for t in tags_raw)
        partype = str(info.get("partype") or "None")
        rec = DDragonChampion(
            dd_key=dd_key,
            name=name,
            tags=tags,
            partype=partype,
            resource=normalize_resource(partype),
        )
        by_key[dd_key] = rec
        token_to_key[normalize_champ_token(dd_key)] = dd_key
        token_to_key[normalize_champ_token(name)] = dd_key

    return by_key, token_to_key


def match_champion_to_ddragon(
    champ_name: str,
    by_key: dict[str, DDragonChampion],
    token_to_key: dict[str, str],
) -> DDragonChampion | None:
    """Match a GRID champion name to a Data Dragon champion record."""
    if not champ_name:
        return None
    if champ_name in by_key:
        return by_key[champ_name]

    tok = normalize_champ_token(champ_name)
    if not tok:
        return None

    # Direct normalized match on DD id or display name
    matched_key = token_to_key.get(tok)
    if matched_key and matched_key in by_key:
        return by_key[matched_key]

    # Explicit alias table (e.g., Wukong -> MonkeyKing, Renata Glasc -> Renata)
    alias_key = CHAMPION_ALIASES.get(tok)
    if alias_key:
        if alias_key in by_key:
            return by_key[alias_key]
        # Handle minor casing differences like FiddleSticks vs Fiddlesticks
        alias_tok = normalize_champ_token(alias_key)
        resolved = token_to_key.get(alias_tok)
        if resolved and resolved in by_key:
            return by_key[resolved]

    return None


def _collect_grid_champions(
    con: duckdb.DuckDBPyConnection,
    data_dir: Path | None,
) -> tuple[dict[str, str], set[str]]:
    """Collect GRID champion_id -> name from meta/characters.csv, draft_actions,
    and rosters."""
    champs: dict[str, str] = {}
    if data_dir is not None:
        for cid, name in read_meta_characters(data_dir).items():
            if cid and name:
                champs[cid] = name

    draft_ids: set[str] = set()
    for cid, cname in con.execute(
            """
            SELECT DISTINCT champion_id, champion_name
            FROM draft_actions
            WHERE champion_id IS NOT NULL
              AND champion_id != ''
            """,
    ).fetchall():
        cid_s = str(cid).strip()
        cname_s = str(cname or "").strip()
        if cid_s:
            draft_ids.add(cid_s)
            if cid_s not in champs or not champs[cid_s]:
                champs[cid_s] = cname_s

    for cid, cname in con.execute(
        """
        SELECT DISTINCT champion_id, champion_name
        FROM rosters
        WHERE champion_id IS NOT NULL
          AND champion_id != ''
        """,
    ).fetchall():
        cid_s = str(cid).strip()
        cname_s = str(cname or "").strip()
        if cid_s and (cid_s not in champs or not champs[cid_s]):
            champs[cid_s] = cname_s

    return champs, draft_ids


def persist_champions_table(
    con: duckdb.DuckDBPyConnection,
    *,
    dd_version: str,
    champ_payload: dict[str, Any],
    data_dir: Path | None = None,
) -> DDragonSummary:
    """Map GRID champions to Data Dragon metadata and persist the champions table."""
    by_key, token_to_key = build_ddragon_lookup(champ_payload)
    grid_champs, draft_ids = _collect_grid_champions(con, data_dir)

    rows: list[tuple[Any, ...]] = []
    unmatched: list[tuple[str, str]] = []
    matched_ids: set[str] = set()

    for cid, cname in sorted(
            grid_champs.items(),
            key=lambda kv: (kv[1].lower(), kv[0]),
    ):
        dd_rec = match_champion_to_ddragon(cname, by_key, token_to_key)
        if dd_rec is not None:
            matched_ids.add(cid)
            rows.append((
                cid,
                cname or dd_rec.name,
                dd_rec.dd_key,
                json.dumps(list(dd_rec.tags), separators=(",", ":")),
                dd_rec.partype,
                dd_rec.resource,
                dd_version,
            ))
        else:
            unmatched.append((cid, cname))
            rows.append((
                cid,
                cname,
                "",
                "[]",
                "Unknown",
                "other",
                dd_version,
            ))

    con.execute("BEGIN TRANSACTION")
    try:
        con.execute("DROP TABLE IF EXISTS champions")
        con.execute(
            """
            CREATE TABLE champions
            (
                champion_id VARCHAR PRIMARY KEY,
                name        VARCHAR,
                dd_key      VARCHAR,
                tags        VARCHAR,
                partype     VARCHAR,
                resource    VARCHAR,
                dd_version  VARCHAR
            )
            """,
        )
        if rows:
            con.executemany(
                "INSERT INTO champions VALUES (?, ?, ?, ?, ?, ?, ?)",
                rows,
            )
        con.execute("COMMIT")
    except Exception:
        con.execute("ROLLBACK")
        raise

    draft_matched = sum(1 for cid in draft_ids if cid in matched_ids)
    return DDragonSummary(
        dd_version=dd_version,
        total_champions=len(grid_champs),
        matched_champions=len(matched_ids),
        draft_champions_total=len(draft_ids),
        draft_champions_matched=draft_matched,
        unmatched=unmatched,
    )


def run_ddragon(
    *,
    data_dir: Path,
    db_path: Path,
    ddragon_dir: Path,
    force: bool = False,
    version: str | None = None,
) -> DDragonSummary:
    """Fetch Riot Data Dragon champion metadata and populate DuckDB champions table."""
    dd_version, champ_payload = fetch_ddragon_files(
        ddragon_dir,
        force=force,
        version=version,
    )
    con = connect(db_path)
    try:
        summary = persist_champions_table(
            con,
            dd_version=dd_version,
            champ_payload=champ_payload,
            data_dir=data_dir,
        )
    finally:
        con.close()
    return summary


def format_ddragon_summary(summary: DDragonSummary) -> str:
    """Format a compact report for `draftroom ddragon`."""
    lines = [
        f"Data Dragon version: {summary.dd_version}",
        f"Champions matched (all GRID): {summary.matched_champions}/"
        f"{summary.total_champions}",
        (
            f"Champions matched (seen in drafts): "
            f"{summary.draft_champions_matched}/{summary.draft_champions_total} "
            f"({summary.draft_match_rate * 100:.1f}%)"
        ),
    ]
    if summary.unmatched:
        unmatched_str = ", ".join(f"{name} ({cid})" for cid, name in summary.unmatched)
        lines.append(f"Unmatched champions ({len(summary.unmatched)}): {unmatched_str}")
    else:
        lines.append("Unmatched champions: none")
    return "\n".join(lines)
