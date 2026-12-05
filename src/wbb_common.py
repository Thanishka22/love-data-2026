"""Shared helpers for the Love Data Week 2027 WBB analysis.

Everything reads from data/raw/*.parquet (never written to).
Large files are read with column selection and season filters only.
"""
from pathlib import Path

import numpy as np
import pandas as pd
import pyarrow.parquet as pq

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
DOCS = ROOT / "docs"
TABLES = ROOT / "outputs" / "tables"
TABLES.mkdir(parents=True, exist_ok=True)

SEASONS = list(range(2006, 2027))
BIG_TEN_ID = 7          # games.home_conference_id / away_conference_id (verified: Maryland 2->7 in 2015)
UNRANKED = 99           # games.*_current_rank uses 99 for "not ranked"
COVID_SEASON = 2021
INT32_SENTINEL = 2.0e8  # |coordinate| above this = ESPN "missing" sentinel (+/-2,147,483,647)

CONF_NAMES = {1: "America East", 2: "ACC", 3: "A-10", 4: "Big East", 5: "Big Sky", 6: "Big South",
              7: "Big Ten", 8: "Big 12", 9: "Big West", 10: "CAA", 11: "C-USA", 12: "Ivy",
              13: "MAAC", 14: "MAC", 16: "MEAC", 18: "MVC", 19: "NEC", 20: "OVC", 21: "Pac-12",
              22: "Patriot", 23: "SEC", 24: "SoCon", 25: "Southland", 26: "SWAC", 27: "Sun Belt",
              29: "WCC", 30: "WAC", 44: "Mountain West", 45: "Horizon", 46: "ASUN", 47: "Summit",
              62: "American"}
POWER = {2: "ACC", 4: "Big East", 7: "Big Ten", 8: "Big 12", 21: "Pac-12", 23: "SEC"}


def read(name, columns=None, filters=None):
    """Read a parquet file from data/raw with optional column selection / pyarrow filters."""
    return pq.read_table(RAW / f"{name}.parquet", columns=columns, filters=filters).to_pandas()


GAME_COLS = ["game_id", "season", "season_type", "game_date", "status_type_name",
             "neutral_site", "conference_competition", "attendance", "venue_id", "venue_capacity",
             "home_id", "home_display_name", "home_conference_id", "home_score", "home_current_rank",
             "away_id", "away_display_name", "away_conference_id", "away_score", "away_current_rank",
             "notes_headline", "tournament_id", "PBP", "team_box", "player_box"]


def load_games(final_only=True):
    """games.parquet with the columns we use. final_only keeps STATUS_FINAL games
    (drops forfeits, postponed, canceled, suspended -- see decisions_log D1)."""
    g = read("games", columns=GAME_COLS)
    if final_only:
        g = g[g.status_type_name == "STATUS_FINAL"].copy()
    # D2: attendance 0 -> missing
    g["attendance_clean"] = g["attendance"].where(g["attendance"] > 0)
    # D3: capacity 0 -> missing
    g["capacity_clean"] = g["venue_capacity"].where(g["venue_capacity"] > 0)
    # D9: attendance above 40,000 is not plausible for any WBB venue in this data -> missing
    #     (one game: 2019 Michigan State vs Michigan, 111,368 in a 14,797-seat arena).
    #     A "> 2x capacity" rule was tried and rejected: it also removed 4 believable crowds where
    #     the game was likely moved to a bigger arena than the listed venue (see decisions_log D9).
    g.loc[g.attendance_clean > 40000, "attendance_clean"] = np.nan
    # D4: rank 99 / NaN -> unranked; keep separate flag for "rank field present"
    for side in ("home", "away"):
        r = g[f"{side}_current_rank"]
        g[f"{side}_rank_present"] = r.notna()
        g[f"{side}_rank"] = r.where((r >= 1) & (r <= 25))
    g["margin_home"] = g["home_score"] - g["away_score"]
    return g


def pbp_season(season, columns):
    """One season of play-by-play, selected columns only."""
    return read("play_by_play", columns=columns, filters=[("season", "=", season)])


def md_table(df, floatfmt=".1f"):
    """Small dependency-free DataFrame -> markdown table."""
    cols = [str(c) for c in df.columns]
    out = ["| " + " | ".join(cols) + " |", "|" + "|".join("---" for _ in cols) + "|"]
    for row in df.itertuples(index=False):   # itertuples keeps per-column dtypes (ints stay ints)
        cells = []
        for v in row:
            if isinstance(v, float):
                cells.append("" if pd.isna(v) else format(v, floatfmt))
            else:
                cells.append(str(v))
        out.append("| " + " | ".join(cells) + " |")
    return "\n".join(out)
