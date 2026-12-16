"""Derived rules verification and coverage analytics (`draftroom build`)."""

from __future__ import annotations

import re
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path

import duckdb

from draftroom.aggregates import AggregatesSummary, build_all_aggregates
from draftroom.db import connect
from draftroom.meta import read_meta_teams

YEAR_RE = re.compile(r"\b(20\d{2})\b")

STANDARD_PRO_DRAFT_ORDER = ",".join([
    "ban:blue",
    "ban:red",
    "ban:blue",
    "ban:red",
    "ban:blue",
    "ban:red",
    "pick:blue",
    "pick:red",
    "pick:red",
    "pick:blue",
    "pick:blue",
    "pick:red",
    "ban:red",
    "ban:blue",
    "ban:red",
    "ban:blue",
    "pick:red",
    "pick:blue",
    "pick:blue",
    "pick:red",
])


def parse_league_and_year(event: str, started_at: str | None) -> tuple[str, int]:
    """Extract league (prefix before ' - ') and 4-digit year."""
    league = event.split(" - ", 1)[0].strip() if " - " in event else event.strip()
    m = YEAR_RE.search(event)
    if m:
        year = int(m.group(1))
    elif started_at and len(started_at) >= 4 and started_at[:4].isdigit():
        year = int(started_at[:4])
    else:
        year = 0
    return league, year


def classify_fearless_variant(
    same_team_reuse_picks: int,
    opp_team_reuse_picks: int,
) -> str:
    """Determine Fearless variant from reuse counts in game g >= 2."""
    if same_team_reuse_picks == 0 and opp_team_reuse_picks == 0:
        return "global"
    if same_team_reuse_picks == 0 and opp_team_reuse_picks > 0:
        return "team"
    return "none"


@dataclass(frozen=True)
class FearlessCheckRow:
    league: str
    year: int
    series_n: int
    same_team_reuse_picks: int
    opp_team_reuse_picks: int
    total_late_picks: int

    @property
    def variant(self) -> str:
        return classify_fearless_variant(
            self.same_team_reuse_picks, self.opp_team_reuse_picks,
        )


@dataclass(frozen=True)
class DraftOrderRow:
    league: str
    year: int
    games_n: int
    modal_sequence: str
    modal_games_n: int
    deviations_n: int


@dataclass(frozen=True)
class OpponentRecord:
    opponent_id: str
    opponent_name: str
    series_count: int
    games_count: int


@dataclass(frozen=True)
class BuildReport:
    fearless_rows: list[FearlessCheckRow]
    lcs_2026_variant: str
    lcs_2026_row: FearlessCheckRow | None
    draft_order_rows: list[DraftOrderRow]
    coverage_rows: list[tuple[str, int, int, int]]
    c9_team_id: str | None
    c9_opponents: list[OpponentRecord]
    c9_series_list: list[tuple[str, str, str, str, str, int]]
    top_c9_opponent: OpponentRecord | None
    aggregates: AggregatesSummary | None = None


def compute_fearless_check(con: duckdb.DuckDBPyConnection) -> list[FearlessCheckRow]:
    """Compute cross-game champion reuse in valid series with >= 2 games."""
    rows = con.execute(
        """
        SELECT s.series_id,
               s.event,
               s.started_at,
               g.game_id,
               g.game_number,
               da.team_id,
               da.champion_id
        FROM series s
                 JOIN games g ON g.series_id = s.series_id
                 JOIN draft_actions da ON da.game_id = g.game_id
        WHERE s.valid = TRUE
          AND g.valid = TRUE
          AND da.kind = 'pick'
        ORDER BY s.series_id, g.game_number, da.seq
        """,
    ).fetchall()

    # Group picks by series -> game_number -> list of (team_id, champion_id)
    series_meta: dict[str, tuple[str, int]] = {}
    series_games: dict[str, dict[int, list[tuple[str, str]]]] = defaultdict(
        lambda: defaultdict(list),
    )
    for sid, event, started_at, _gid, gnum, tid, cid in rows:
        sid_s = str(sid)
        if sid_s not in series_meta:
            series_meta[sid_s] = parse_league_and_year(str(event or ""), started_at)
        series_games[sid_s][int(gnum)].append((str(tid), str(cid)))

    # Aggregate by (league, year)
    agg: dict[tuple[str, int], list[int]] = defaultdict(lambda: [0, 0, 0, 0])
    # [series_n, same_team_reuse, opp_team_reuse, total_late_picks]

    for sid, games_by_num in series_games.items():
        if len(games_by_num) < 2:
            continue
        ly = series_meta[sid]
        agg[ly][0] += 1

        picked_by_team: dict[str, set[str]] = defaultdict(set)
        ordered_gnums = sorted(games_by_num.keys())

        for idx, gnum in enumerate(ordered_gnums):
            picks = games_by_num[gnum]
            if idx >= 1:
                for tid, cid in picks:
                    agg[ly][3] += 1
                    if cid in picked_by_team.get(tid, set()):
                        agg[ly][1] += 1
                    if any(
                            cid in champs
                                    for other_tid, champs in picked_by_team.items()
                                    if other_tid != tid
                    ):
                        agg[ly][2] += 1
            for tid, cid in picks:
                picked_by_team[tid].add(cid)

    result = [
        FearlessCheckRow(
            league=league,
            year=year,
            series_n=vals[0],
            same_team_reuse_picks=vals[1],
            opp_team_reuse_picks=vals[2],
            total_late_picks=vals[3],
        )
        for (league, year), vals in
        sorted(agg.items(), key=lambda kv: (kv[0][1], kv[0][0]))
    ]
    return result


def compute_draft_order_check(con: duckdb.DuckDBPyConnection) -> list[DraftOrderRow]:
    """Compute modal (kind, side) draft sequence per league-year and deviation
    counts."""
    rows = con.execute(
        """
        SELECT s.event,
               s.started_at,
               g.game_id,
               da.seq,
               da.kind,
               da.side
        FROM series s
                 JOIN games g ON g.series_id = s.series_id
                 JOIN draft_actions da ON da.game_id = g.game_id
        WHERE s.valid = TRUE
          AND g.valid = TRUE
        ORDER BY g.game_id, da.seq
        """,
    ).fetchall()

    game_ly: dict[str, tuple[str, int]] = {}
    game_seq: dict[str, list[str]] = defaultdict(list)
    for event, started_at, gid, _seq, kind, side in rows:
        gid_s = str(gid)
        if gid_s not in game_ly:
            game_ly[gid_s] = parse_league_and_year(str(event or ""), started_at)
        game_seq[gid_s].append(f"{kind}:{side}")

    by_ly: dict[tuple[str, int], Counter[str]] = defaultdict(Counter)
    for gid_s, tokens in game_seq.items():
        by_ly[game_ly[gid_s]][",".join(tokens)] += 1

    out: list[DraftOrderRow] = []
    for (league, year), counter in sorted(
            by_ly.items(),
            key=lambda kv: (kv[0][1], kv[0][0]),
    ):
        total = sum(counter.values())
        modal_seq, modal_n = counter.most_common(1)[0]
        out.append(
            DraftOrderRow(
                league=league,
                year=year,
                games_n=total,
                modal_sequence=modal_seq,
                modal_games_n=modal_n,
                deviations_n=total - modal_n,
            ),
        )
    return out


def compute_coverage(
    con: duckdb.DuckDBPyConnection,
    teams_map: dict[str, str],
) -> tuple[
    list[tuple[str, int, int, int]],
    str | None,
    list[OpponentRecord],
    list[tuple[str, str, str, str, str, int]],
]:
    """Compute league-year coverage and Cloud9 Kia 2026 LCS opponents."""
    game_rows = con.execute(
        """
        SELECT s.series_id,
               s.event,
               s.stage,
               s.started_at,
               s.team1_id,
               s.team2_id,
               COUNT(g.game_id) AS games_n
        FROM series s
                 JOIN games g ON g.series_id = s.series_id
        WHERE s.valid = TRUE
          AND g.valid = TRUE
        GROUP BY s.series_id, s.event, s.stage, s.started_at, s.team1_id, s.team2_id
        ORDER BY s.started_at, s.series_id
        """,
    ).fetchall()

    ly_series: dict[tuple[str, int], int] = defaultdict(int)
    ly_games: dict[tuple[str, int], int] = defaultdict(int)

    for _sid, event, _stage, started_at, _t1, _t2, gn in game_rows:
        ly = parse_league_and_year(str(event or ""), started_at)
        ly_series[ly] += 1
        ly_games[ly] += int(gn)

    coverage_rows = [
        (league, year, ly_series[(league, year)], ly_games[(league, year)])
        for (league, year) in sorted(ly_series.keys(), key=lambda x: (x[1], x[0]))
    ]

    # Locate Cloud9 Kia team_id via meta/teams.csv
    c9_team_id: str | None = None
    for tid, name in teams_map.items():
        if name == "Cloud9 Kia":
            c9_team_id = tid
            break

    c9_opp_series: Counter[str] = Counter()
    c9_opp_games: Counter[str] = Counter()
    c9_series_list: list[tuple[str, str, str, str, str, int]] = []

    if c9_team_id is not None:
        for sid, event, stage, started_at, t1, t2, gn in game_rows:
            league, year = parse_league_and_year(str(event or ""), started_at)
            if league != "LCS" or year != 2026:
                continue
            t1_s = str(t1) if t1 is not None else ""
            t2_s = str(t2) if t2 is not None else ""
            if c9_team_id not in (t1_s, t2_s):
                continue
            opp_id = t2_s if t1_s == c9_team_id else t1_s
            opp_name = teams_map.get(opp_id, f"team:{opp_id}")
            c9_opp_series[opp_id] += 1
            c9_opp_games[opp_id] += int(gn)
            c9_series_list.append((
                str(sid),
                str(event),
                str(stage or ""),
                opp_id,
                opp_name,
                int(gn),
            ))

    c9_opponents = [
        OpponentRecord(
            opponent_id=opp_id,
            opponent_name=teams_map.get(opp_id, f"team:{opp_id}"),
            series_count=cnt,
            games_count=c9_opp_games[opp_id],
        )
        for opp_id, cnt in sorted(
            c9_opp_series.items(),
            key=lambda kv: (-kv[1], -c9_opp_games[kv[0]], kv[0]),
        )
    ]

    return coverage_rows, c9_team_id, c9_opponents, c9_series_list


def persist_build_tables(
    con: duckdb.DuckDBPyConnection,
    *,
    fearless_rows: list[FearlessCheckRow],
    draft_order_rows: list[DraftOrderRow],
    rules_findings: list[tuple[str, str]],
) -> None:
    """Write fearless_check, rules_findings, and draft_order_check tables to DuckDB."""
    con.execute("BEGIN TRANSACTION")
    try:
        con.execute("DROP TABLE IF EXISTS fearless_check")
        con.execute(
            """
            CREATE TABLE fearless_check
            (
                league                VARCHAR,
                year                  INTEGER,
                series_n              INTEGER,
                same_team_reuse_picks INTEGER,
                opp_team_reuse_picks  INTEGER,
                total_late_picks      INTEGER
            )
            """,
        )
        if fearless_rows:
            con.executemany(
                "INSERT INTO fearless_check VALUES (?, ?, ?, ?, ?, ?)",
                [
                    (
                        r.league,
                        r.year,
                        r.series_n,
                        r.same_team_reuse_picks,
                        r.opp_team_reuse_picks,
                        r.total_late_picks,
                    )
                    for r in fearless_rows
                ],
            )

        con.execute("DROP TABLE IF EXISTS rules_findings")
        con.execute(
            """
            CREATE TABLE rules_findings
            (
                key   VARCHAR PRIMARY KEY,
                value VARCHAR
            )
            """,
        )
        if rules_findings:
            con.executemany(
                "INSERT INTO rules_findings VALUES (?, ?)",
                rules_findings,
            )

        con.execute("DROP TABLE IF EXISTS draft_order_check")
        con.execute(
            """
            CREATE TABLE draft_order_check
            (
                league         VARCHAR,
                year           INTEGER,
                games_n        INTEGER,
                modal_sequence VARCHAR,
                modal_games_n  INTEGER,
                deviations_n   INTEGER
            )
            """,
        )
        if draft_order_rows:
            con.executemany(
                "INSERT INTO draft_order_check VALUES (?, ?, ?, ?, ?, ?)",
                [
                    (
                        r.league,
                        r.year,
                        r.games_n,
                        r.modal_sequence,
                        r.modal_games_n,
                        r.deviations_n,
                    )
                    for r in draft_order_rows
                ],
            )
        con.execute("COMMIT")
    except Exception:
        con.execute("ROLLBACK")
        raise


def format_report(report: BuildReport) -> str:
    """Format a compact human-readable report of build findings."""
    lines: list[str] = []

    lines.append("=== FEARLESS DRAFT CHECK (valid series with >= 2 games) ===")
    lines.append(
        f"{'League':<24} {'Year':>4} {'Series':>6} {'SameReuse':>9} {'OppReuse':>8} "
        f"{'LatePicks':>9} {'Variant':>8}",
    )
    for r in report.fearless_rows:
        lines.append(
            f"{r.league:<24} {r.year:>4} {r.series_n:>6} {r.same_team_reuse_picks:>9} "
            f"{r.opp_team_reuse_picks:>8} {r.total_late_picks:>9} {r.variant:>8}",
        )

    if report.lcs_2026_row is not None:
        r = report.lcs_2026_row
        lines.append(
            f"LCS 2026 Fearless verdict: {report.lcs_2026_variant} "
            f"(series_n={r.series_n}, same_team_reuse={r.same_team_reuse_picks}, "
            f"opp_team_reuse={r.opp_team_reuse_picks}, total_late_picks="
            f"{r.total_late_picks})",
        )
    else:
        lines.append(
            f"LCS 2026 Fearless verdict: {report.lcs_2026_variant} (no multi-game LCS "
            f"2026 series)",
        )

    lines.append("")
    lines.append("=== DRAFT ORDER CHECK ===")
    lines.append(
        f"{'League':<24} {'Year':>4} {'Games':>6} {'Modal':>6} {'Dev':>5} "
        f"{'MatchesStandardPro':>18}",
    )
    for r in report.draft_order_rows:
        matches_std = "yes" if r.modal_sequence == STANDARD_PRO_DRAFT_ORDER else "no"
        lines.append(
            f"{r.league:<24} {r.year:>4} {r.games_n:>6} {r.modal_games_n:>6} "
            f"{r.deviations_n:>5} {matches_std:>18}",
        )

    lines.append("")
    lines.append("=== COVERAGE BY LEAGUE-YEAR (valid) ===")
    lines.append(f"{'League':<24} {'Year':>4} {'Series':>6} {'Games':>6}")
    total_s = 0
    total_g = 0
    for league, year, sn, gn in report.coverage_rows:
        total_s += sn
        total_g += gn
        lines.append(f"{league:<24} {year:>4} {sn:>6} {gn:>6}")
    lines.append(f"{'TOTAL':<24} {'':>4} {total_s:>6} {total_g:>6}")

    lines.append("")
    lines.append("=== CLOUD9 KIA 2026 LCS OPPONENTS ===")
    if report.c9_team_id is None:
        lines.append("Cloud9 Kia team_id not found in meta/teams.csv.")
    else:
        lines.append(
            f"Cloud9 Kia team_id={report.c9_team_id}, valid 2026 LCS series="
            f"{len(report.c9_series_list)}",
        )
        lines.append(f"{'Opponent':<28} {'TeamID':>8} {'Series':>6} {'Games':>6}")
        for opp in report.c9_opponents:
            lines.append(
                f"{opp.opponent_name:<28} {opp.opponent_id:>8} {opp.series_count:>6} "
                f"{opp.games_count:>6}",
            )
        if report.top_c9_opponent is not None:
            top = report.top_c9_opponent
            lines.append(
                f"Most frequent Cloud9 Kia 2026 LCS opponent: {top.opponent_name} "
                f"(team_id={top.opponent_id}, {top.series_count} series, "
                f"{top.games_count} games)",
            )
        lines.append("Cloud9 Kia 2026 LCS series list:")
        for sid, event, stage, opp_id, opp_name, gn in report.c9_series_list:
            lines.append(
                f"  series {sid}: {event} ({stage}) vs {opp_name} [id={opp_id}], "
                f"{gn} games",
            )

    if report.aggregates is not None:
        rs = report.aggregates.role_stats
        lines.append("")
        lines.append("=== STAGE-2 AGGREGATES & ROLE INFERENCE ===")
        lines.append(
            f"Role assignment: {rs.assigned_rows}/{rs.total_rows} "
            f"({rs.assignment_rate * 100:.2f}% assigned, "
            f"{rs.unassigned_rate * 100:.2f}% unassigned)",
        )
        lines.append(
            f"Lane swap team-games: {rs.lane_swap_team_games}/{rs.total_team_games} "
            f"({rs.lane_swap_rate * 100:.2f}%)",
        )
        lines.append(f"Recency reference timestamp: {report.aggregates.ref_date}")
        lines.append(f"{'Table':<24} {'Rows':>10}")
        for tbl, cnt in sorted(report.aggregates.table_counts.items()):
            lines.append(f"{tbl:<24} {cnt:>10}")

    return "\n".join(lines)


def run_build(
    *,
    data_dir: Path,
    db_path: Path,
    teams_map: dict[str, str] | None = None,
) -> BuildReport:
    """Run build analytics on DuckDB, store summary tables, and return report."""
    if teams_map is None:
        teams_map = read_meta_teams(data_dir)

    con = connect(db_path)
    try:
        fearless_rows = compute_fearless_check(con)
        draft_order_rows = compute_draft_order_check(con)
        coverage_rows, c9_team_id, c9_opponents, c9_series_list = compute_coverage(
            con, teams_map,
        )

        lcs_2026_row = next(
            (r for r in fearless_rows if r.league == "LCS" and r.year == 2026),
            None,
        )
        lcs_2026_variant = (
            lcs_2026_row.variant if lcs_2026_row is not None else "unknown"
        )
        top_opp = c9_opponents[0] if c9_opponents else None

        rules_findings: list[tuple[str, str]] = [
            ("lcs_2026_fearless_variant", lcs_2026_variant),
        ]
        if lcs_2026_row is not None:
            rules_findings.extend([
                ("lcs_2026_series_n", str(lcs_2026_row.series_n)),
                (
                    "lcs_2026_same_team_reuse_picks",
                    str(lcs_2026_row.same_team_reuse_picks),
                ),
                (
                    "lcs_2026_opp_team_reuse_picks",
                    str(lcs_2026_row.opp_team_reuse_picks),
                ),
                ("lcs_2026_total_late_picks", str(lcs_2026_row.total_late_picks)),
            ])
        if top_opp is not None:
            rules_findings.extend([
                ("c9_2026_lcs_top_opponent_id", top_opp.opponent_id),
                ("c9_2026_lcs_top_opponent_name", top_opp.opponent_name),
                ("c9_2026_lcs_top_opponent_series_n", str(top_opp.series_count)),
                ("c9_2026_lcs_top_opponent_games_n", str(top_opp.games_count)),
            ])

        agg_summary = build_all_aggregates(
            con,
            parse_league_year_fn=parse_league_and_year,
        )

        rules_findings.extend([
            ("role_assignment_rate", f"{agg_summary.role_stats.assignment_rate:.6f}"),
            ("role_unassigned_rate", f"{agg_summary.role_stats.unassigned_rate:.6f}"),
            ("role_total_rows", str(agg_summary.role_stats.total_rows)),
            ("lane_swap_rate", f"{agg_summary.role_stats.lane_swap_rate:.6f}"),
            ("recency_ref_date", agg_summary.ref_date),
        ])

        persist_build_tables(
            con,
            fearless_rows=fearless_rows,
            draft_order_rows=draft_order_rows,
            rules_findings=rules_findings,
        )
    finally:
        con.close()

    return BuildReport(
        fearless_rows=fearless_rows,
        lcs_2026_variant=lcs_2026_variant,
        lcs_2026_row=lcs_2026_row,
        draft_order_rows=draft_order_rows,
        coverage_rows=coverage_rows,
        c9_team_id=c9_team_id,
        c9_opponents=c9_opponents,
        c9_series_list=c9_series_list,
        top_c9_opponent=top_opp,
        aggregates=agg_summary,
    )
