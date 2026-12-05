"""Step 2b: screen play-by-play stories (6 shot selection, 7 clutch, 8 scoring runs).
play_by_play.parquet is read ONE SEASON AT A TIME with only the needed columns.

Run:  .venv/bin/python src/03_screen_pbp.py
"""
import numpy as np
import pandas as pd

from wbb_common import TABLES, SEASONS, INT32_SENTINEL, load_games, read, pbp_season

pd.set_option("display.width", 250)
pd.set_option("display.max_columns", 40)
rng = np.random.default_rng(2027)

g = load_games()
final_ids = set(g.game_id)
winner = g.set_index("game_id").eval("home_score > away_score").rename("home_won")

COLS = ["game_id", "game_play_number", "period_number", "start_game_seconds_remaining",
        "team_id", "home_team_id", "home_score", "away_score", "scoring_play", "shooting_play",
        "text", "coordinate_x", "coordinate_y"]


def classify(text):
    """Shot type from play text (case-insensitive; wording changes across eras, see decisions_log D10)."""
    t = text.str.lower()
    return np.select([t.str.contains("free throw"), t.str.contains("three point"),
                      t.str.contains("layup|lay up|tip|dunk|putback|alley"),],
                     ["FT", "3PT", "rim2"], default="jump2")


shot_rows, clutch_rows, run_rows, comeback_rows = [], [], [], []
zone_2026 = None
for s in SEASONS:
    p = pbp_season(s, COLS)
    p = p[p.game_id.isin(final_ids)].sort_values(["game_id", "game_play_number"])
    n_games = p.game_id.nunique()

    # ---------------- 6. shot mix ----------------
    sh = p[p.shooting_play == True].copy()
    sh["kind"] = classify(sh.text.fillna(""))
    sh["made"] = sh.scoring_play == True
    fga = sh[sh.kind != "FT"]
    mix = fga.kind.value_counts(normalize=True) * 100
    shot_rows.append(dict(season=s, games=n_games, fga=len(fga), pct_3pt=mix.get("3PT", 0), pct_rim2=mix.get("rim2", 0),
                          pct_jump2=mix.get("jump2", 0),
                          fg3_pct=100 * fga[fga.kind == "3PT"].made.mean(),
                          ft_per_fga=(sh.kind == "FT").sum() / max(len(fga), 1)))
    if s == 2026:
        xy = fga[fga.coordinate_x.abs() < INT32_SENTINEL].copy()
        xy["dist"] = np.hypot(41.75 - xy.coordinate_x.abs(), xy.coordinate_y)
        xy["zone"] = pd.cut(xy.dist, [-0.1, 4, 10, 16, 22, 100], labels=["0-4 ft", "4-10 ft", "10-16 ft", "16-22 ft", "22+ ft"])
        xy.loc[xy.kind == "3PT", "zone"] = "22+ ft"
        zone_2026 = xy.groupby("zone", observed=True).agg(attempts=("made", "size"), fg_pct=("made", lambda m: 100 * m.mean()))
        zone_2026["pts_per_shot"] = zone_2026.fg_pct / 100 * np.where(zone_2026.index == "22+ ft", 3, 2)
        zone_2026["share"] = 100 * zone_2026.attempts / zone_2026.attempts.sum()

    if s < 2020:          # clutch/runs only where coverage >= 91% and quarters format
        print(s, "shots done", n_games)
        continue

    # score margin before each event (home perspective)
    p["margin_after"] = p.home_score - p.away_score
    p["margin_before"] = p.groupby("game_id").margin_after.shift(1).fillna(0)
    p["clock"] = p.start_game_seconds_remaining

    # ---------------- 7. clutch ----------------
    sh = sh.join(p[["margin_before", "clock"]])
    late = (sh.period_number >= 4) & (sh.clock <= 120)
    close = sh.margin_before.abs() <= 5
    sh["clutch"] = late & close
    for label, sub in (("clutch", sh[sh.clutch]), ("other", sh[~sh.clutch])):
        ft = sub[sub.kind == "FT"]
        fg = sub[sub.kind != "FT"]
        clutch_rows.append(dict(season=s, situation=label, ft_n=len(ft), ft_pct=100 * ft.made.mean(),
                                fg_n=len(fg), fg_pct=100 * fg.made.mean(),
                                three_share=100 * (fg.kind == "3PT").mean()))
    # comeback: margin at the last event with >120s left in regulation Q4
    q4 = p[(p.period_number == 4) & (p.clock > 120)]
    st = q4.groupby("game_id").margin_after.last()
    cb = pd.DataFrame({"margin": st, "home_won": winner.reindex(st.index)})
    cb["deficit"] = cb.margin.abs()
    cb["leader_won"] = np.where(cb.margin > 0, cb.home_won, ~cb.home_won)
    cb = cb[cb.margin != 0]
    cb["season"] = s
    comeback_rows.append(cb)

    # ---------------- 8. scoring runs ----------------
    p["dh"] = p.groupby("game_id").home_score.diff().fillna(p.home_score)
    p["da"] = p.groupby("game_id").away_score.diff().fillna(p.away_score)
    sc = p[((p.dh > 0) ^ (p.da > 0)) & (p.dh >= 0) & (p.da >= 0)][["game_id", "period_number", "dh", "da"]].copy()
    sc["side"] = np.where(sc.dh > 0, 1, -1)
    sc["pts"] = sc.dh + sc.da

    def max_runs(df):
        new = (df.side != df.groupby("game_id").side.shift()) | (df.game_id != df.game_id.shift())
        rid = new.cumsum()
        runs = df.groupby(rid).agg(game_id=("game_id", "first"), side=("side", "first"),
                                   pts=("pts", "sum"), period=("period_number", "first"))
        return runs

    real = max_runs(sc)
    big = real[real.pts >= 10]
    per_game_real = big.groupby("game_id").size().reindex(sc.game_id.unique(), fill_value=0)
    # random-order baseline: shuffle scoring plays within each game, 10 times (D12)
    perm = []
    for _ in range(10):
        sh_sc = sc.assign(k=rng.random(len(sc))).sort_values(["game_id", "k"])
        rr = max_runs(sh_sc)
        perm.append((rr.pts >= 10).sum() / sc.game_id.nunique())
    # did the team with a 10-0+ run win?
    bw = big.join(winner, on="game_id")
    bw["run_team_won"] = np.where(bw.side == 1, bw.home_won, ~bw.home_won)
    run_rows.append(dict(season=s, games=sc.game_id.nunique(), runs10_per_game=per_game_real.mean(),
                         games_with_run10_pct=100 * (per_game_real > 0).mean(),
                         random_baseline_per_game=np.mean(perm), random_sd=np.std(perm),
                         run_team_won_pct=100 * bw.run_team_won.mean(),
                         q1=100 * (big.period == 1).mean(), q2=100 * (big.period == 2).mean(),
                         q3=100 * (big.period == 3).mean(), q4=100 * (big.period == 4).mean()))
    print(s, "done", n_games)

shots = pd.DataFrame(shot_rows)
print("\n=========== 6. SHOT MIX (games with PBP; early seasons are partial samples) ===========")
print(shots.round(1).to_string(index=False))
shots.to_csv(TABLES / "s6_shot_mix_pbp.csv", index=False)
print("2026 shot zones (coordinates):\n", zone_2026.round(2).to_string())
zone_2026.to_csv(TABLES / "s6_zones_2026.csv")

# team_box 3PA rate + representativeness check of the covered subset
tb = read("team_box", columns=["game_id", "season", "field_goals_attempted", "three_point_field_goals_attempted",
                               "free_throws_attempted", "points_in_paint", "fast_break_points", "team_score"])
tb = tb[tb.game_id.isin(final_ids)]
for c in ("points_in_paint", "fast_break_points"):   # stored as text in the parquet (D11)
    tb[c] = pd.to_numeric(tb[c], errors="coerce")
tbs = tb.groupby("season").agg(team_games=("game_id", "size"), fga=("field_goals_attempted", "sum"),
                               tpa=("three_point_field_goals_attempted", "sum"),
                               pts=("team_score", "mean"), paint=("points_in_paint", "mean"),
                               fastbreak=("fast_break_points", "mean"))
tbs["pct_3pa"] = 100 * tbs.tpa / tbs.fga
print("\nteam_box 3PA rate:\n", tbs.round(1).to_string())
tbs.to_csv(TABLES / "s6_team_box_3pa.csv")

print("\n=========== 7. CLUTCH (2020-2026) ===========")
cl = pd.DataFrame(clutch_rows)
print(cl.round(1).to_string(index=False))
cl.to_csv(TABLES / "s7_clutch.csv", index=False)
cb = pd.concat(comeback_rows)
cbt = cb[cb.deficit <= 12].groupby("deficit").agg(n=("leader_won", "size"), trailing_team_won_pct=("leader_won", lambda s: 100 * (1 - s.mean())))
print("Trailing team win % by deficit with 2:00 left in Q4 (2020-26):\n", cbt.round(1).to_string())
cbt.to_csv(TABLES / "s7_comeback_by_deficit.csv")
print("Share of games within 5 at 2:00 left:", round(100 * (cb.deficit <= 5).mean(), 1), "n games", len(cb))

print("\n=========== 8. SCORING RUNS (10-0 or better, 2020-2026) ===========")
rn = pd.DataFrame(run_rows)
print(rn.round(2).to_string(index=False))
rn.to_csv(TABLES / "s8_runs.csv", index=False)
