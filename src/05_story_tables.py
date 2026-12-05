"""Story tables for "Rebuilt: How the Big Ten became women's basketball's new power".
Writes chart-ready CSVs to outputs/tables/p1_* ... p5_* and prints headline numbers.
Descriptive only: nothing here tests causes.

Run:  .venv/bin/python src/05_story_tables.py
"""
import numpy as np
import pandas as pd

from wbb_common import TABLES, BIG_TEN_ID, CONF_NAMES, load_games, read

pd.set_option("display.width", 250)
pd.set_option("display.max_columns", 40)
OUT = TABLES
NEWCOMERS = {26: "UCLA", 30: "USC", 2483: "Oregon", 264: "Washington"}   # joined Big Ten for 2024-25 (season 2025)
COMPARE = {7: "Big Ten", 23: "SEC", 2: "ACC", 8: "Big 12", 4: "Big East"}
MD, IOWA = 120, 2294
COMPLETE = 0.90   # team-season counts as "complete" if >= 90% of its final games have player box rows (D20)

g = load_games()                      # final games only, attendance cleaned (D1, D2, D9)
raw_att = read("games", columns=["game_id", "attendance"])   # for the naive trap numbers only

# ----------------------------------------------------------------------------
# long "team-game" view with conference AT GAME TIME
tgm = pd.concat([
    g[["game_id", "season", "season_type", "home_id", "home_conference_id", "home_score", "away_score"]]
    .set_axis(["game_id", "season", "season_type", "team_id", "conf", "pts", "opp"], axis=1),
    g[["game_id", "season", "season_type", "away_id", "away_conference_id", "away_score", "home_score"]]
    .set_axis(["game_id", "season", "season_type", "team_id", "conf", "pts", "opp"], axis=1)])
tgm["win"] = tgm.pts > tgm.opp
team_conf = tgm.dropna(subset=["conf"]).groupby(["season", "team_id"]).conf.agg(lambda s: s.mode().iat[0])

# NCAA tournament games (D6)
other_pt = g.notes_headline.fillna("").str.contains(r"NIT|WBI|WBIT|Consolation|CONSOLATION|Invitational|INVITATIONAL|CBI", regex=True)
ncaa_ids = set(g.loc[(g.season_type == 3) & ~other_pt, "game_id"])
nt = tgm[tgm.game_id.isin(ncaa_ids)].copy()

# =============================================================================
# PANEL 1 — THE RISE
# =============================================================================
nt["group"] = nt.conf.map(COMPARE)
p1 = nt.dropna(subset=["group"]).groupby(["season", "group"]).agg(
    tourney_teams=("team_id", "nunique"), wins=("win", "sum"), games=("win", "size")).reset_index()
p1["wins_per_team"] = p1.wins / p1.tourney_teams
# make sure every season x conference exists (0 teams -> 0 wins)
full = pd.MultiIndex.from_product([sorted(nt.season.unique()), COMPARE.values()], names=["season", "group"])
p1 = p1.set_index(["season", "group"]).reindex(full).fillna({"tourney_teams": 0, "wins": 0, "games": 0}).reset_index()
p1.to_csv(OUT / "p1_ncaa_wins_by_conference.csv", index=False)

b10 = nt[nt.conf == BIG_TEN_ID].copy()
b10["member_type"] = np.where(b10.team_id.isin(NEWCOMERS), "2024-25 newcomers", "members before 2024-25")
p1b = b10.groupby(["season", "member_type"]).agg(wins=("win", "sum"), tourney_teams=("team_id", "nunique")).unstack(fill_value=0)
p1b.columns = [f"{a}__{b}" for a, b in p1b.columns]
p1b = p1b.reindex(sorted(nt.season.unique()), fill_value=0)
# context: newcomers' wins while still in the Pac-12
pre = nt[nt.team_id.isin(NEWCOMERS) & (nt.conf != BIG_TEN_ID)].groupby("season").win.sum()
p1b["newcomers_wins_while_in_pac12"] = pre.reindex(p1b.index, fill_value=0)
p1b["big_ten_total_wins"] = p1b.filter(like="wins__").sum(axis=1)
p1b.index.name = "season"
p1b.to_csv(OUT / "p1_big_ten_split.csv")
print("PANEL 1 — Big Ten NCAA tournament wins (game-time membership):")
print(p1b.to_string())
print(p1.pivot(index="season", columns="group", values="wins_per_team").round(2).to_string())
era = p1.assign(era=pd.cut(p1.season, [2005, 2019, 2022, 2026], labels=["2006-2019", "2021-2022", "2023-2026"]))
p1e = era.groupby(["era", "group"], observed=True)[["wins", "tourney_teams"]].sum()
p1e["wins_per_team"] = p1e.wins / p1e.tourney_teams
print(p1e.round(2).unstack().to_string())
p1e.reset_index().to_csv(OUT / "p1_eras.csv", index=False)

# =============================================================================
# PANEL 2 — THE RESHUFFLE (transfers, stress-tested)
# =============================================================================
pb = read("game_box", columns=["game_id", "season", "athlete_id", "athlete_display_name", "team_id",
                               "team_display_name", "minutes", "points", "field_goals_attempted",
                               "free_throws_attempted", "did_not_play"])
pb = pb[pb.game_id.isin(g.game_id)].drop_duplicates(["game_id", "athlete_id"])            # D13
# team-season coverage: share of the team's final games that have ANY player-box rows for that team
have = pb[["game_id", "team_id"]].drop_duplicates().assign(has=1)
cov = tgm.merge(have, on=["game_id", "team_id"], how="left").fillna({"has": 0}) \
    .groupby(["season", "team_id"]).has.mean().rename("coverage")
complete = cov >= COMPLETE
cov.reset_index().to_csv(OUT / "p2_team_season_coverage.csv", index=False)

played = pb[(pb.did_not_play != True) & ((pb.minutes.fillna(0) > 0) | (pb.points > 0) |
                                         (pb.field_goals_attempted > 0) | (pb.free_throws_attempted > 0))].copy()  # D14 (revised)
# D22: Division I teams only (team has a conference id at game time that season). Non-D-I schools appear in
# game_box only when they play a D-I team, so a player "moving" to/from them is mostly a box-score artifact.
d1_keys = set(team_conf.index)
n_before = len(played)
played = played[[k in d1_keys for k in zip(played.season, played.team_id)]].copy()
print(f"\nD22: player-game rows on non-D-I teams removed: {n_before - len(played):,} of {n_before:,}")
names = played.groupby("athlete_id").athlete_display_name.last()
tname = pd.concat([played.groupby("team_id").team_display_name.last()])
prim = played.groupby(["season", "athlete_id", "team_id"]).size().rename("n").reset_index() \
    .sort_values(["n", "team_id"]).groupby(["season", "athlete_id"]).tail(1)            # D16
prim_d = prim.set_index(["athlete_id", "season"]).team_id.to_dict()
is_complete = complete.to_dict()   # (season, team_id) -> bool


def cpl(season, team):
    return bool(is_complete.get((season, team), False))


rows = []
for a, s, t in prim[["athlete_id", "season", "team_id"]].itertuples(index=False):
    p1_ = prim_d.get((a, s - 1))
    p2_ = prim_d.get((a, s - 2))
    rec = dict(athlete_id=a, season=s, team=t, prev1=p1_, prev2=p2_)
    # Definition A: consecutive seasons
    if p1_ is not None:
        rec["A_ret"] = True
        rec["A_moved"] = t != p1_
        rec["A_cov"] = cpl(s, t) and cpl(s - 1, p1_)
    # Definition B: allow a one-season gap (use s-1 if present, else s-2)
    prev, gap = (p1_, False) if p1_ is not None else (p2_, True)
    if prev is not None:
        rec["B_ret"] = True
        rec["B_moved"] = t != prev
        rec["B_gap"] = gap
        rec["B_prev"] = prev
        # coverage rule: both teams complete in the seasons we compare; for a gap, both teams must ALSO be
        # complete in the gap season, so an "absence" is a real absence and not a missing box score (D21)
        rec["B_cov"] = cpl(s, t) and (cpl(s - 1, prev) if not gap else
                                      cpl(s - 2, prev) and cpl(s - 1, prev) and cpl(s - 1, t))
    rows.append(rec)
tr = pd.DataFrame(rows)
for c in ["A_ret", "A_moved", "A_cov", "B_ret", "B_moved", "B_gap", "B_cov"]:
    tr[c] = tr[c].astype("boolean").fillna(False).astype(bool)


def rate(df, ret, moved, mask=None):
    d = df[df[ret]] if mask is None else df[df[ret] & df[mask]]
    return pd.Series({"returning": len(d), "moved": int(d[moved].sum()),
                      "rate_pct": 100 * d[moved].mean() if len(d) else np.nan})


seasons = range(2010, 2027)
out = []
for s in seasons:
    d = tr[tr.season == s]
    A_all, A_cov = rate(d, "A_ret", "A_moved"), rate(d, "A_ret", "A_moved", "A_cov")
    B_all, B_cov = rate(d, "B_ret", "B_moved"), rate(d, "B_ret", "B_moved", "B_cov")
    teams_complete = int(complete.xs(s, level="season").sum()) if s in complete.index.get_level_values(0) else 0
    out.append({"season": s, "teams_complete": teams_complete,
                "A_all_returning": A_all.returning, "A_all_moved": A_all.moved, "A_all_rate": A_all.rate_pct,
                "A_cov_returning": A_cov.returning, "A_cov_moved": A_cov.moved, "A_cov_rate": A_cov.rate_pct,
                "B_all_returning": B_all.returning, "B_all_moved": B_all.moved, "B_all_rate": B_all.rate_pct,
                "B_cov_returning": B_cov.returning, "B_cov_moved": B_cov.moved, "B_cov_rate": B_cov.rate_pct,
                "B_cov_moved_after_gap": int(d[d.B_ret & d.B_cov & d.B_moved & d.B_gap].shape[0])})
p2 = pd.DataFrame(out)
FLAGS = {2021: "COVID season; extra year of eligibility granted to 2020-21 players",
         2022: "first season after the NCAA one-time transfer exception (adopted April 2021)",
         2024: "multiple-time transfer restrictions lifted (court order Dec 2023; NCAA rule April 2024)",
         2025: "first full season without multiple-transfer restrictions",
         2026: "first season after the House settlement (roster limits, revenue sharing)"}
p2["context_flag"] = p2.season.map(FLAGS).fillna("")
p2["small_sample"] = p2.B_cov_returning < 300
p2.to_csv(OUT / "p2_transfer_rates.csv", index=False)
print("\nPANEL 2 — transfer rate (% of returning players on a different team)")
print(p2.drop(columns=["context_flag"]).round(1).to_string(index=False))

# spot-check list: top 10 2026 scorers among detected transfers (definition B, coverage-restricted)
pts26 = played[played.season == 2026].groupby("athlete_id").points.sum()
mv26 = tr[(tr.season == 2026) & tr.B_moved & tr.B_cov].copy()
mv26["pts_2026"] = mv26.athlete_id.map(pts26)
mv26["name"] = mv26.athlete_id.map(names)
mv26["old_team"] = mv26.B_prev.map(tname)
mv26["old_team_last_season"] = np.where(mv26.B_gap, 2024, 2025)
mv26["new_team"] = mv26.team.map(tname)
spot = mv26.nlargest(10, "pts_2026")[["name", "athlete_id", "old_team", "old_team_last_season", "new_team", "pts_2026"]]
spot.to_csv(OUT / "p2_spotcheck_2026_transfers.csv", index=False)
print("\nSpot-check: top-10 scoring detected transfers in 2026\n", spot.to_string(index=False))
gap_examples = tr[tr.B_moved & tr.B_gap & tr.B_cov & tr.season.between(2018, 2021)].head(8).copy()
gap_examples["name"] = gap_examples.athlete_id.map(names)
gap_examples["old"] = gap_examples.B_prev.map(tname)
gap_examples["new"] = gap_examples.team.map(tname)
print("Examples of sit-out-year transfers (gap rule):\n", gap_examples[["season", "name", "old", "new"]].to_string(index=False))

# =============================================================================
# PANEL 3 — WHO REBUILT (2026 Big Ten teams)
# =============================================================================
ft = tr[(tr.season == 2026)][["athlete_id", "team", "B_moved"]].rename(columns={"team": "team_id"})
p26 = played[played.season == 2026].merge(ft, on=["athlete_id", "team_id"], how="left")
p26["first_year_transfer"] = p26.B_moved.fillna(False).astype(bool)
b10_teams = [t for (s, t), c in team_conf.items() if s == 2026 and c == BIG_TEN_ID]
agg = p26[p26.team_id.isin(b10_teams)].groupby("team_id").apply(lambda d: pd.Series({
    "transfer_pts_share": 100 * d.loc[d.first_year_transfer, "points"].sum() / d.points.sum(),
    "transfer_min_share": 100 * d.loc[d.first_year_transfer, "minutes"].sum() / d.minutes.sum(),
    "first_year_transfers": d.loc[d.first_year_transfer, "athlete_id"].nunique(),
    "players_used": d.athlete_id.nunique()}), include_groups=False)
rec = tgm[(tgm.season == 2026)].groupby("team_id").agg(G=("win", "size"), W=("win", "sum"))
rec["win_pct"] = 100 * rec.W / rec.G
ncaa26 = nt[nt.season == 2026].groupby("team_id").agg(ncaa_games=("win", "size"), ncaa_wins=("win", "sum"))
p3 = agg.join(rec).join(ncaa26).fillna({"ncaa_games": 0, "ncaa_wins": 0})
p3["team"] = p3.index.map(tname)
p3["newcomer_2025"] = p3.index.isin(NEWCOMERS)
p3["highlight"] = np.where(p3.index == MD, "Maryland", "")
p3 = p3.reset_index().sort_values("transfer_pts_share", ascending=False)
p3.to_csv(OUT / "p3_big_ten_2026_teams.csv", index=False)
print("\nPANEL 3 — 2026 Big Ten teams\n", p3.round(1).to_string(index=False))


def corr_with_perm(x, y, n_perm=20000, seed=7):
    """Pearson + Spearman r, and a two-sided permutation p-value for Pearson (no scipy needed)."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    r = np.corrcoef(x, y)[0, 1]
    rs = np.corrcoef(pd.Series(x).rank(), pd.Series(y).rank())[0, 1]
    rng = np.random.default_rng(seed)
    perm = np.array([np.corrcoef(x, rng.permutation(y))[0, 1] for _ in range(n_perm)])
    return r, rs, (np.abs(perm) >= abs(r)).mean()


cor = []
for y in ["win_pct", "ncaa_wins"]:
    r, rs, p = corr_with_perm(p3.transfer_pts_share, p3[y])
    cor.append(dict(x="transfer_pts_share", y=y, n=len(p3), pearson_r=r, spearman_r=rs, perm_p=p))
    r, rs, p = corr_with_perm(p3.transfer_min_share, p3[y])
    cor.append(dict(x="transfer_min_share", y=y, n=len(p3), pearson_r=r, spearman_r=rs, perm_p=p))
cor = pd.DataFrame(cor)
cor.to_csv(OUT / "p3_correlations.csv", index=False)
print(cor.round(3).to_string(index=False))

# =============================================================================
# PANEL 4 — THE CROWDS (same set of home teams)
# =============================================================================
hg = g[(~g.neutral_site) & (g.season_type == 2) & g.home_conference_id.notna()].copy()     # D19
rec_games = hg.dropna(subset=["attendance_clean"])
tm = rec_games.groupby(["home_id", "season"]).attendance_clean.agg(median="median", n="size").reset_index()
grp_of = lambda t: ("Big Ten newcomers (2025)" if t in NEWCOMERS else
                    "Big Ten (members before 2024-25)" if team_conf.get((2026, t)) == BIG_TEN_ID else "Rest of D-I")


def same_set(seasons_req, seasons_show, label):
    ok = tm[tm.season.isin(seasons_req) & (tm.n >= 5)].groupby("home_id").season.nunique()
    teams = ok[ok == len(seasons_req)].index
    d = tm[tm.home_id.isin(teams) & tm.season.isin(seasons_show)].copy()
    d["group"] = d.home_id.map(grp_of)
    res = d.groupby(["season", "group"]).agg(teams=("home_id", "nunique"), median_of_team_medians=("median", "median"),
                                             games=("n", "sum")).reset_index()
    allg = d.groupby("season").agg(teams=("home_id", "nunique"), median_of_team_medians=("median", "median"),
                                   games=("n", "sum")).reset_index().assign(group="All same-set teams")
    res = pd.concat([res, allg])
    res["panel_set"] = label
    return res, set(teams)


req_main = [2020, 2022, 2023, 2024, 2025, 2026]
crowd_main, set_main = same_set(req_main, range(2020, 2027), "main: 2020-2026 (>=5 recorded home games each of 2020, 2022-26)")
req_long = [2014, 2015, 2016, 2017, 2018, 2019, 2020, 2022, 2023, 2024, 2025, 2026]
crowd_long, set_long = same_set(req_long, range(2014, 2027), "long: 2014-2026 (>=5 recorded home games every season except 2021)")
p4 = pd.concat([crowd_main, crowd_long])
p4["coverage_note"] = np.select([p4.season == 2021, p4.season < 2020],
                                ["COVID: limited/no fans; only teams with >=5 recorded games shown",
                                 "2014-19: only ~27-32% of all games have attendance; set is NOT representative of D-I"], "")
p4.to_csv(OUT / "p4_crowds_same_teams.csv", index=False)
print("\nPANEL 4 — median of team median home attendance, same teams")
print(crowd_main.pivot(index="season", columns="group", values="median_of_team_medians").round(0).to_string())
print(crowd_main.pivot(index="season", columns="group", values="teams").to_string())
print(crowd_long.pivot(index="season", columns="group", values="median_of_team_medians").round(0).to_string())
print(crowd_long.pivot(index="season", columns="group", values="teams").to_string())
call = tm[tm.home_id.isin([IOWA, MD])].assign(team=lambda d: d.home_id.map({IOWA: "Iowa", MD: "Maryland"}))
cap = g[g.home_id.isin([IOWA, MD]) & g.capacity_clean.notna()].sort_values("season").groupby("home_id").capacity_clean.last()
call["last_listed_capacity"] = call.home_id.map(cap)
call.rename(columns={"median": "median_home_attendance", "n": "recorded_home_games"}).to_csv(OUT / "p4_callouts_iowa_maryland.csv", index=False)
print(call.pivot(index="season", columns="team", values="median").to_string(), cap.to_dict())

# =============================================================================
# PANEL 5 — HANDLE WITH CARE (naive vs careful)
# =============================================================================
traps = []
# 1. all-games median vs same-teams median (2019 -> 2020)
allmed = hg.groupby("season").attendance_clean.median()
cov_pct = hg.groupby("season").attendance_clean.apply(lambda s: 100 * s.notna().mean())
same = crowd_long[crowd_long.group == "All same-set teams"].set_index("season").median_of_team_medians
traps.append(dict(trap="1. Attendance 2019 -> 2020",
                  naive=f"All recorded games: median {allmed[2019]:.0f} -> {allmed[2020]:.0f} ({100*(allmed[2020]/allmed[2019]-1):+.0f}%)",
                  careful=f"Same {len(set_long)} teams: median {same[2019]:.0f} -> {same[2020]:.0f} ({100*(same[2020]/same[2019]-1):+.0f}%)",
                  why=f"Recorded share of home games jumped from {cov_pct[2019]:.0f}% to {cov_pct[2020]:.0f}%: small schools entered the data"))
# 2. today's membership vs game-time membership (NCAA wins 2006-2024)
today_b10 = set(read("teams", columns=["team_id", "conference_id"]).query("conference_id == 7").team_id)
naive_w = nt[nt.team_id.isin(today_b10) & (nt.season <= 2024)].win.sum()
care_w = nt[(nt.conf == BIG_TEN_ID) & (nt.season <= 2024)].win.sum()
naive_2014 = nt[nt.team_id.isin(today_b10) & (nt.season == 2014)].win.sum()
care_2014 = nt[(nt.conf == BIG_TEN_ID) & (nt.season == 2014)].win.sum()
traps.append(dict(trap="2. Who counts as Big Ten",
                  naive=f"Today's 18 members applied backwards: {naive_w} NCAA tournament wins 2006-2024 (2014: {naive_2014})",
                  careful=f"Conference at game time: {care_w} wins 2006-2024 (2014: {care_2014})",
                  why="teams.parquet has 2025-26 conferences; UCLA/USC/Oregon/Washington were Pac-12, Maryland/Rutgers joined 2015, Nebraska 2012"))
# 3. rank 99 as a number
rk = g[g.season == 2026]
b10_side = pd.concat([rk.loc[rk.home_conference_id == BIG_TEN_ID, "home_current_rank"],
                      rk.loc[rk.away_conference_id == BIG_TEN_ID, "away_current_rank"]])
real = b10_side[b10_side.between(1, 25)]
traps.append(dict(trap="3. Rank 99",
                  naive=f"Average AP rank of Big Ten teams in 2026 games = {b10_side.mean():.1f} (n={len(b10_side)} team-games)",
                  careful=f"Ranked in {100*len(real)/len(b10_side):.0f}% of team-games; average rank when ranked = {real.mean():.1f} (n={len(real)})",
                  why="99 is ESPN's code for 'unranked', not a position; ranks exist only for 2024-2026"))
# 4. the 111,368 error
msu = g[(g.season == 2019) & (g.home_id == 127) & (~g.neutral_site) & (g.season_type == 2)]
raw = msu.merge(raw_att, on="game_id", suffixes=("", "_raw"))
raw_pos = raw.attendance_raw.where(raw.attendance_raw > 0)
b10_19 = hg[(hg.season == 2019) & (hg.home_conference_id == BIG_TEN_ID)].merge(raw_att, on="game_id", suffixes=("", "_raw"))
b10_raw = b10_19.attendance_raw.where(b10_19.attendance_raw > 0)
traps.append(dict(trap="4. The 111,368 typo",
                  naive=f"Michigan State 2019 mean home crowd {raw_pos.mean():,.0f} (n={raw_pos.notna().sum()}); Big Ten 2019 mean {b10_raw.mean():,.0f}; record crowd 111,368",
                  careful=f"Without it: MSU mean {raw.attendance_clean.mean():,.0f}; Big Ten 2019 mean {b10_19.attendance_clean.mean():,.0f}; record crowd {g.attendance_clean.max():,.0f}",
                  why="111,368 in a 14,797-seat arena; medians barely move, means and maxima do"))
# 5. transfer rate with vs without gap rule
r = p2.set_index("season")
traps.append(dict(trap="5. Sit-out year",
                  naive=f"Consecutive seasons only: 2019 {r.loc[2019,'A_cov_rate']:.1f}%, 2026 {r.loc[2026,'A_cov_rate']:.1f}%",
                  careful=f"Allowing a one-season gap: 2019 {r.loc[2019,'B_cov_rate']:.1f}%, 2026 {r.loc[2026,'B_cov_rate']:.1f}%",
                  why="Before 2021 most transfers sat out a year, so consecutive-season matching misses them"))
p5 = pd.DataFrame(traps)
p5.to_csv(OUT / "p5_handle_with_care.csv", index=False)
print("\nPANEL 5")
for t in traps:
    print(f"- {t['trap']}\n    naive:   {t['naive']}\n    careful: {t['careful']}\n    why:     {t['why']}")
# chart-ready series for trap 1
pd.DataFrame({"all_games_median": allmed, "pct_home_games_recorded": cov_pct,
              "same_teams_median_long_set": same}).loc[2014:].to_csv(OUT / "p5_trap1_series.csv")

# ---- numeric version of the traps (chart/website-ready; every number on the site comes from here) ----
nums = [
    ("attendance_drop", "median home attendance 2019", allmed[2019], same[2019]),
    ("attendance_drop", "median home attendance 2020", allmed[2020], same[2020]),
    ("attendance_drop", "pct change 2019->2020", 100 * (allmed[2020] / allmed[2019] - 1), 100 * (same[2020] / same[2019] - 1)),
    ("attendance_drop", "pct of home games with attendance 2019", cov_pct[2019], np.nan),
    ("attendance_drop", "pct of home games with attendance 2020", cov_pct[2020], np.nan),
    ("attendance_drop", "teams in comparison", np.nan, len(set_long)),
    ("conference_today", "Big Ten NCAA tournament wins 2006-2024", naive_w, care_w),
    ("conference_today", "Big Ten NCAA tournament wins 2014", naive_2014, care_2014),
    ("sit_out", "transfer rate 2019 (%)", r.loc[2019, "A_cov_rate"], r.loc[2019, "B_cov_rate"]),
    ("sit_out", "transfer rate 2026 (%)", r.loc[2026, "A_cov_rate"], r.loc[2026, "B_cov_rate"]),
    ("sit_out", "ratio 2026/2019", r.loc[2026, "A_cov_rate"] / r.loc[2019, "A_cov_rate"], r.loc[2026, "B_cov_rate"] / r.loc[2019, "B_cov_rate"]),
    ("coverage", "transfer rate 2015 (%)", r.loc[2015, "A_all_rate"], r.loc[2015, "A_cov_rate"]),
    ("coverage", "returning players 2015", r.loc[2015, "A_all_returning"], r.loc[2015, "A_cov_returning"]),
    ("coverage", "returning players 2013", r.loc[2013, "A_all_returning"], r.loc[2013, "A_cov_returning"]),
    ("typo", "Michigan State 2019 mean home attendance", raw_pos.mean(), raw.attendance_clean.mean()),
    ("typo", "Michigan State 2019 recorded home games", raw_pos.notna().sum(), raw.attendance_clean.notna().sum()),
    ("typo", "Big Ten 2019 mean home attendance", b10_raw.mean(), b10_19.attendance_clean.mean()),
    ("typo", "largest recorded crowd 2006-2026", raw_att.attendance.max(), g.attendance_clean.max()),
]
pd.DataFrame(nums, columns=["trap", "metric", "naive", "careful"]).to_csv(OUT / "p5_traps_numbers.csv", index=False)

# ---- title games (for the UCLA 2026 mention) ----
tg_ = g[g.game_id.isin(ncaa_ids) & g.notes_headline.str.contains("National Championship|NATIONAL CHAMPIONSHIP|CHAMPIONSHIP AT", na=False)]
tg_ = tg_.assign(winner=np.where(tg_.home_score > tg_.away_score, tg_.home_display_name, tg_.away_display_name),
                 loser=np.where(tg_.home_score > tg_.away_score, tg_.away_display_name, tg_.home_display_name),
                 winner_pts=tg_[["home_score", "away_score"]].max(axis=1), loser_pts=tg_[["home_score", "away_score"]].min(axis=1),
                 winner_conf=np.where(tg_.home_score > tg_.away_score, tg_.home_conference_id, tg_.away_conference_id).astype(float))
tg_["winner_conf"] = tg_.winner_conf.map(CONF_NAMES)
tg_[["season", "game_date", "winner", "winner_pts", "loser", "loser_pts", "winner_conf"]].sort_values("season") \
    .to_csv(OUT / "p1_title_games.csv", index=False)
print(pd.read_csv(OUT / "p5_traps_numbers.csv").to_string())
