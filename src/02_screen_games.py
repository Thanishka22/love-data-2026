"""Step 2a: screen game-level stories (1 attendance, 2 home court, 3 Big Ten, 4 Maryland, 5 upsets/parity).
Uses games.parquet only (complete for all 21 seasons) + rankings.parquet.
Prints headline numbers and writes tables to outputs/tables/.

Run:  .venv/bin/python src/02_screen_games.py
"""
import numpy as np
import pandas as pd

from wbb_common import TABLES, BIG_TEN_ID, POWER, CONF_NAMES, COVID_SEASON, load_games, read

pd.set_option("display.width", 250)
pd.set_option("display.max_columns", 40)

g = load_games()
extra = read("games", columns=["game_id", "status_period", "format_regulation_periods"])
g = g.merge(extra, on="game_id", how="left")
g["d1_both"] = g.home_conference_id.notna() & g.away_conference_id.notna()   # D5
g["home_win"] = (g.home_score > g.away_score).astype(int)


def wilson(k, n, z=1.96):
    """95% Wilson interval for a proportion (in %)."""
    if n == 0:
        return (np.nan, np.nan)
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * np.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return (100 * (c - h), 100 * (c + h))


# NCAA tournament games: postseason minus NIT/WNIT/WBI/WBIT/other invitational events (D6)
post = g.season_type == 3
other_pt = g.notes_headline.fillna("").str.contains(r"NIT|WBI|WBIT|Consolation|CONSOLATION|Invitational|INVITATIONAL|CBI",
                                                    regex=True)
g["ncaa_tourney"] = post & ~other_pt
print("NCAA tourney games per season:", g[g.ncaa_tourney].groupby("season").size().to_dict())

# =============================================================================
print("\n================ 1. ATTENDANCE ================")
hg = g[(~g.neutral_site) & (g.season_type == 2) & g.d1_both]  # regular-season true home games
att = hg.groupby("season").agg(home_games=("game_id", "size"),
                               with_att=("attendance_clean", "count"),
                               median_att=("attendance_clean", "median"),
                               mean_att=("attendance_clean", "mean"),
                               p90_att=("attendance_clean", lambda s: s.quantile(.9)))
att["pct_recorded"] = 100 * att.with_att / att.home_games
print(att.round(0).to_string())
att.to_csv(TABLES / "s1_attendance_by_season.csv")

# Matched teams: same home team, 2020 (last full pre-COVID, 93% recorded) vs 2026
mt = hg.dropna(subset=["attendance_clean"]).groupby(["home_id", "season"]).attendance_clean.agg(["median", "size"]).reset_index()
piv = mt[mt["size"] >= 5].pivot(index="home_id", columns="season", values="median")
both = piv[[2020, 2023, 2024, 2025, 2026]].dropna()
chg = both[2026] / both[2020]
print(f"Matched home teams with >=5 recorded home games in 2020,2023-26: n={len(both)}")
print(f"  median of team medians: 2020={both[2020].median():.0f}, 2023={both[2023].median():.0f}, "
      f"2024={both[2024].median():.0f}, 2025={both[2025].median():.0f}, 2026={both[2026].median():.0f}")
print(f"  share of teams whose median grew 2020->2026: {100*(chg>1).mean():.0f}%; median ratio {chg.median():.2f}x")

# Big Ten vs rest (matched teams, conference at game time 2026)
conf26 = hg[hg.season == 2026].groupby("home_id").home_conference_id.first()
both = both.join(conf26.rename("conf26"))
grp = both.assign(group=np.where(both.conf26 == BIG_TEN_ID, "Big Ten",
                                 np.where(both.conf26.isin(POWER), "Other power", "Rest")))
print(grp.groupby("group")[[2020, 2023, 2024, 2025, 2026]].median().round(0).assign(n=grp.groupby("group").size()))

# Fill rate: capacity missing 2024-26 -> impute from same venue_id's last known capacity (D7)
cap_known = g[g.capacity_clean.notna() & g.venue_id.notna()].sort_values("season").groupby("venue_id").capacity_clean.last()
hg = hg.assign(cap_imp=hg.capacity_clean.fillna(hg.venue_id.map(cap_known)))
fr = hg.dropna(subset=["attendance_clean", "cap_imp"]).assign(fill=lambda d: d.attendance_clean / d.cap_imp)
fill = fr.groupby("season").agg(n=("fill", "size"), median_fill=("fill", "median"),
                                over_capacity_pct=("fill", lambda s: 100 * (s > 1.0).mean()),
                                sellout_like_pct=("fill", lambda s: 100 * (s >= 0.95).mean()))
print(fill.round(2).to_string())
fill.to_csv(TABLES / "s1_fill_rate_by_season.csv")
print("Top 10 attended games (all game types):")
print(g.nlargest(10, "attendance_clean")[["season", "game_date", "home_display_name", "away_display_name",
                                             "attendance_clean", "neutral_site", "notes_headline"]].to_string())

# =============================================================================
print("\n================ 2. HOME-COURT ADVANTAGE ================")
nn = g[(~g.neutral_site) & g.d1_both & (g.season_type == 2)]
rows = []
for s, d in nn.groupby("season"):
    for label, sub in (("all", d), ("conference", d[d.conference_competition])):
        k, n = sub.home_win.sum(), len(sub)
        lo, hi = wilson(k, n)
        rows.append(dict(season=s, games=label, n=n, home_win_pct=100 * k / n, ci_lo=lo, ci_hi=hi,
                         mean_margin=sub.margin_home.mean()))
hca = pd.DataFrame(rows)
print(hca[hca.games == "conference"].round(1).to_string(index=False))
hca.to_csv(TABLES / "s2_home_court_by_season.csv", index=False)
c = hca[hca.games == "conference"].set_index("season")
others = c.drop(COVID_SEASON)
print(f"Conference games home win%: 2021={c.loc[2021,'home_win_pct']:.1f} (n={c.loc[2021,'n']}), "
      f"other seasons mean={others.home_win_pct.mean():.1f} (range {others.home_win_pct.min():.1f}-{others.home_win_pct.max():.1f}); "
      f"margin 2021={c.loc[2021,'mean_margin']:.2f} vs others {others.mean_margin.mean():.2f}")

# =============================================================================
print("\n================ 3. BIG TEN vs OTHER CONFERENCES ================")
# non-conference games between two teams from different power conferences (at game time)
nc = g[(~g.conference_competition) & g.home_conference_id.isin(POWER) & g.away_conference_id.isin(POWER)
       & (g.home_conference_id != g.away_conference_id)]
long = pd.concat([
    pd.DataFrame(dict(season=nc.season, conf=nc.home_conference_id, win=nc.home_score > nc.away_score,
                      margin=nc.home_score - nc.away_score, post=nc.season_type == 3)),
    pd.DataFrame(dict(season=nc.season, conf=nc.away_conference_id, win=nc.away_score > nc.home_score,
                      margin=nc.away_score - nc.home_score, post=nc.season_type == 3))])
long["conf"] = long.conf.map(POWER)
pw = long.groupby(["season", "conf"]).agg(n=("win", "size"), win_pct=("win", lambda s: 100 * s.mean()),
                                          margin=("margin", "mean")).reset_index()
pw.to_csv(TABLES / "s3_power_nonconf_by_season.csv", index=False)
print(pw.pivot(index="season", columns="conf", values="win_pct").round(0).to_string())
print("Big Ten sample sizes:", pw[pw.conf == "Big Ten"].set_index("season").n.to_dict())
eras = long.assign(era=pd.cut(long.season, [2005, 2012, 2019, 2023, 2026], labels=["2006-12", "2013-19", "2020-23", "2024-26"]))
print(eras.groupby(["conf", "era"], observed=True).win.agg(lambda s: f"{100*s.mean():.0f}% (n={len(s)})").unstack().to_string())

# NCAA tournament wins by conference
nt = g[g.ncaa_tourney]
tw = pd.concat([nt.loc[nt.home_score > nt.away_score, ["season", "home_conference_id"]].set_axis(["season", "conf"], axis=1),
                nt.loc[nt.away_score > nt.home_score, ["season", "away_conference_id"]].set_axis(["season", "conf"], axis=1)])
tw["conf"] = tw.conf.map(CONF_NAMES).fillna("other")
twp = tw.groupby(["season", "conf"]).size().unstack(fill_value=0)[[c for c in POWER.values()]]
print("NCAA tournament wins by power conference:\n", twp.to_string())
twp.to_csv(TABLES / "s3_ncaa_tourney_wins_by_conf.csv")
r = read("rankings").drop_duplicates(["name", "team_id", "current"])  # D8
ap = r[(r.name == "AP Top 25") & (r.current.between(1, 25))]
teams = read("teams", columns=["team_id", "conference_short_name"])
print("Final 2026 AP Top 25 by (current) conference:", ap.merge(teams, on="team_id").conference_short_name.value_counts().to_dict())

# =============================================================================
print("\n================ 4. MARYLAND ================")
MD = 120
md = g[(g.home_id == MD) | (g.away_id == MD)].copy()
md["md_home"] = md.home_id == MD
md["md_pts"] = np.where(md.md_home, md.home_score, md.away_score)
md["opp_pts"] = np.where(md.md_home, md.away_score, md.home_score)
md["win"] = md.md_pts > md.opp_pts
md["conf"] = np.where(md.md_home, md.home_conference_id, md.away_conference_id)
mds = md.groupby("season").agg(conf=("conf", lambda s: CONF_NAMES.get(s.mode().iat[0])), G=("win", "size"),
                               W=("win", "sum"), conf_W=("win", lambda s: s[md.loc[s.index, "conference_competition"]].sum()),
                               conf_G=("conference_competition", "sum"),
                               ncaa_W=("win", lambda s: s[md.loc[s.index, "ncaa_tourney"]].sum()),
                               margin=("md_pts", lambda s: (s - md.loc[s.index, "opp_pts"]).mean()))
home_att = md[md.md_home & ~md.neutral_site & (md.season_type == 2)].groupby("season").attendance_clean.agg(["count", "median"])
mds = mds.join(home_att.rename(columns={"count": "home_att_n", "median": "home_att_median"}))
print(mds.round(1).to_string())
mds.to_csv(TABLES / "s4_maryland_by_season.csv")
t = md[(md.season == 2006) & md.notes_headline.str.contains("CHAMPIONSHIP", na=False)]
print("2006 title game:", t[["game_date", "home_display_name", "home_score", "away_display_name", "away_score", "status_period", "attendance"]].to_dict("records"))

# =============================================================================
print("\n================ 5. UPSETS & PARITY ================")
rk = g[g.season.isin([2024, 2025, 2026])]
one = rk[rk.home_rank.notna() ^ rk.away_rank.notna()].copy()   # exactly one team ranked 1-25
one["ranked_home"] = one.home_rank.notna()
one["rank"] = one.home_rank.fillna(one.away_rank)
one["ranked_won"] = np.where(one.ranked_home, one.home_score > one.away_score, one.away_score > one.home_score)
one["venue"] = np.where(one.neutral_site, "neutral", np.where(one.ranked_home, "ranked at home", "ranked away"))
one["tier"] = pd.cut(one["rank"], [0, 5, 10, 25], labels=["1-5", "6-10", "11-25"])
up = one.groupby(["season"]).ranked_won.agg(n="size", upset_pct=lambda s: 100 * (1 - s.mean()))
print("Ranked vs unranked, unranked win% (upset rate) by season:\n", up.round(1).to_string())
print(one.groupby(["tier", "venue"], observed=True).ranked_won.agg(n="size", upset_pct=lambda s: 100 * (1 - s.mean())).round(1).to_string())
# Parity over all 21 seasons (games table is complete)
d1 = g[g.d1_both & (g.season_type == 2)].assign(absm=lambda d: d.margin_home.abs())
par = d1.groupby("season").agg(n=("absm", "size"), median_margin=("absm", "median"),
                               blowout_20plus_pct=("absm", lambda s: 100 * (s >= 20).mean()),
                               within_5_pct=("absm", lambda s: 100 * (s <= 5).mean()),
                               overtime_pct=("status_period", lambda s: 100 * (s > s.mode().iat[0]).mean()))
print(par.round(1).to_string())
par.to_csv(TABLES / "s5_parity_by_season.csv")

# ================= extra checks =================
print("\n--- Big Ten NCAA tournament wins: original members vs. joined 2024-25 (UCLA, USC, Oregon, Washington) ---")
NEW_B10 = {26: "UCLA", 30: "USC", 2483: "Oregon", 264: "Washington"}
ntw = pd.concat([nt.loc[nt.home_score > nt.away_score, ["season", "home_id", "home_conference_id"]].set_axis(["season", "team", "conf"], axis=1),
                 nt.loc[nt.away_score > nt.home_score, ["season", "away_id", "away_conference_id"]].set_axis(["season", "team", "conf"], axis=1)])
b = ntw[ntw.conf == BIG_TEN_ID].assign(group=lambda d: np.where(d.team.isin(NEW_B10), "joined 2025", "pre-2025 members"))
print(b.groupby(["season", "group"]).size().unstack(fill_value=0).to_string())
print("Same four schools' NCAA wins while in Pac-12:", ntw[ntw.team.isin(NEW_B10)].groupby("season").size().to_dict())
print("Final Four teams (semifinal + final participants) by conference at game time, by era:")
ff = nt[nt.notes_headline.str.contains("FINAL FOUR|Final Four|NATIONAL CHAMPIONSHIP|National Championship|CHAMPIONSHIP AT", regex=True, na=False)]
ffl = pd.concat([ff[["season", "home_id", "home_conference_id"]].set_axis(["season", "team", "conf"], axis=1),
                 ff[["season", "away_id", "away_conference_id"]].set_axis(["season", "team", "conf"], axis=1)]).drop_duplicates()
print(ffl.groupby("season").size().to_dict())
print(ffl.assign(conf=ffl.conf.map(CONF_NAMES)).groupby("conf").size().sort_values(ascending=False).to_dict())

print("\n--- attendance concentration: share of all recorded home attendance at the top 10% of home teams ---")
for s in [2020, 2023, 2024, 2025, 2026]:
    t = hg[(hg.season == s)].groupby("home_id").attendance_clean.sum().sort_values(ascending=False)
    k = max(1, int(len(t) * .1))
    print(s, f"top10% teams share={100*t.iloc[:k].sum()/t.sum():.1f}%  total recorded={t.sum():,.0f}  teams={len(t)}")
print("\n--- suspicious attendance values ---")
sus = g[(g.attendance_clean > 25000)]
print(sus[["season", "game_date", "home_display_name", "away_display_name", "attendance", "venue_capacity", "neutral_site"]].to_string())
print("Iowa home median attendance by season:", hg[hg.home_id == 2294].groupby("season").attendance_clean.median().to_dict())
