"""Bundle the chart-ready tables (outputs/tables/p1_*..p5_*, coverage_by_season.csv) into
docs/data/site.json for the GitHub Pages site. No new analysis happens here: this only
selects, renames and reshapes columns, so every number on the page traces back to a table.

Run (after 01 and 05):  .venv/bin/python src/06_export_site_data.py
"""
import json
import math
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
T = ROOT / "outputs" / "tables"
OUT = ROOT / "docs" / "data"
OUT.mkdir(parents=True, exist_ok=True)

SHORT = {"Illinois Fighting Illini": "Illinois", "Indiana Hoosiers": "Indiana", "Iowa Hawkeyes": "Iowa",
         "Maryland Terrapins": "Maryland", "Michigan State Spartans": "Michigan St", "Michigan Wolverines": "Michigan",
         "Minnesota Golden Gophers": "Minnesota", "Nebraska Cornhuskers": "Nebraska", "Northwestern Wildcats": "Northwestern",
         "Ohio State Buckeyes": "Ohio State", "Oregon Ducks": "Oregon", "Penn State Lady Lions": "Penn State",
         "Purdue Boilermakers": "Purdue", "Rutgers Scarlet Knights": "Rutgers", "UCLA Bruins": "UCLA",
         "USC Trojans": "USC", "Washington Huskies": "Washington", "Wisconsin Badgers": "Wisconsin"}


def clean(o):
    """NaN -> None so the JSON is valid."""
    if isinstance(o, float) and math.isnan(o):
        return None
    if isinstance(o, dict):
        return {k: clean(v) for k, v in o.items()}
    if isinstance(o, list):
        return [clean(v) for v in o]
    return o


cov = pd.read_csv(T / "coverage_by_season.csv").set_index("season")
gb_cov = cov["% game_box"]

# ---------------- Panel 1: reshuffle ----------------
p2 = pd.read_csv(T / "p2_transfer_rates.csv").set_index("season")
reshuffle = []
for s in range(2018, 2027):
    r = p2.loc[s]
    # partial = any season the definition looks at has player-box coverage below 99% of games
    partA = min(gb_cov[s], gb_cov[s - 1]) < 99
    partB = min(gb_cov[s], gb_cov[s - 1], gb_cov[s - 2]) < 99
    reshuffle.append(dict(season=s, covid=(s == 2021),
                          A=dict(rate=r.A_cov_rate, n=int(r.A_cov_returning), moved=int(r.A_cov_moved), partial=bool(partA)),
                          B=dict(rate=r.B_cov_rate, n=int(r.B_cov_returning), moved=int(r.B_cov_moved), partial=bool(partB),
                                 after_gap=int(r.B_cov_moved_after_gap)),
                          box_coverage_pct=min(gb_cov[s], gb_cov[s - 1], gb_cov[s - 2])))

# ---------------- Panel 2: rise ----------------
sp = pd.read_csv(T / "p1_big_ten_split.csv")
rise_split = [dict(season=int(x.season), longtime=int(x["wins__members before 2024-25"]),
                   newcomers=int(x["wins__2024-25 newcomers"]),
                   longtime_teams=int(x["tourney_teams__members before 2024-25"]),
                   newcomer_teams=int(x["tourney_teams__2024-25 newcomers"]),
                   newcomers_in_pac12=int(x.newcomers_wins_while_in_pac12), total=int(x.big_ten_total_wins))
              for _, x in sp.iterrows()]
eras = pd.read_csv(T / "p1_eras.csv")
rise_eras = [dict(era=x.era, conf=x.group, wins=int(x.wins), teams=int(x.tourney_teams), wpt=x.wins_per_team)
             for _, x in eras.iterrows()]
byconf = pd.read_csv(T / "p1_ncaa_wins_by_conference.csv")
c26 = byconf[byconf.season == 2026]
rise_2026 = [dict(conf=x.group, wins=int(x.wins), teams=int(x.tourney_teams), wpt=x.wins_per_team) for _, x in c26.iterrows()]
titles = pd.read_csv(T / "p1_title_games.csv")
t26 = titles[titles.season == 2026].iloc[0]
title_2026 = dict(winner=t26.winner, winner_short=SHORT.get(t26.winner, t26.winner), winner_pts=int(t26.winner_pts),
                  loser=t26.loser, loser_short=t26.loser.replace(" Gamecocks", ""), loser_pts=int(t26.loser_pts),
                  winner_conf=t26.winner_conf)

# ---------------- Panel 3: twist ----------------
p3 = pd.read_csv(T / "p3_big_ten_2026_teams.csv")
teams = [dict(team=SHORT[x.team], full=x.team, x=x.transfer_pts_share, min_share=x.transfer_min_share,
              y=x.win_pct, W=int(x.W), L=int(x.G - x.W), G=int(x.G), ncaa_wins=int(x.ncaa_wins),
              newcomers=int(x.first_year_transfers), players=int(x.players_used),
              joined_2025=bool(x.newcomer_2025), maryland=(x.highlight == "Maryland"))
         for _, x in p3.iterrows()]
corr = pd.read_csv(T / "p3_correlations.csv")
c = corr[(corr.x == "transfer_pts_share") & (corr.y == "win_pct")].iloc[0]
twist = dict(teams=teams, median_x=float(p3.transfer_pts_share.median()), median_y=float(p3.win_pct.median()),
             r=c.pearson_r, spearman=c.spearman_r, p=c.perm_p, n=int(c.n))

# ---------------- Panel 4: crowds ----------------
p4 = pd.read_csv(T / "p4_crowds_same_teams.csv")
main = p4[p4.panel_set.str.startswith("main")]
long = p4[p4.panel_set.str.startswith("long")]
LT, REST = "Big Ten (members before 2024-25)", "Rest of D-I"
crowds = dict(
    bigten=[dict(season=int(x.season), median=x.median_of_team_medians, teams=int(x.teams), games=int(x.games),
                 partial=False, covid=x.season == 2021) for _, x in main[main.group == LT].iterrows()] +
           [dict(season=int(x.season), median=x.median_of_team_medians, teams=int(x.teams), games=int(x.games),
                 partial=True, covid=False) for _, x in long[(long.group == LT) & (long.season < 2020)].iterrows()],
    rest=[dict(season=int(x.season), median=x.median_of_team_medians, teams=int(x.teams), games=int(x.games),
               partial=False, covid=x.season == 2021) for _, x in main[main.group == REST].iterrows()],
    main_set_teams=int(main[(main.group == "All same-set teams") & (main.season == 2020)].teams.iloc[0]),
)
crowds["bigten"].sort(key=lambda d: d["season"])
cal = pd.read_csv(T / "p4_callouts_iowa_maryland.csv")
crowds["callouts"] = {name: dict(capacity=float(d.last_listed_capacity.iloc[0]),
                                 series=[dict(season=int(x.season), median=x.median_home_attendance,
                                              games=int(x.recorded_home_games)) for _, x in d.sort_values("season").iterrows()])
                      for name, d in cal.groupby("team")}

# ---------------- Panel 5: traps ----------------
tn = pd.read_csv(T / "p5_traps_numbers.csv")
traps = {}
for _, x in tn.iterrows():
    traps.setdefault(x.trap, {})[x.metric] = dict(naive=x.naive, careful=x.careful)
s1 = pd.read_csv(T / "p5_trap1_series.csv")
traps["attendance_series"] = [dict(season=int(x.season), naive=x.all_games_median, careful=x.same_teams_median_long_set,
                                   recorded=x.pct_home_games_recorded) for _, x in s1.iterrows()]
traps["coverage_series"] = [dict(season=int(s), box_pct=float(gb_cov[s]), complete_teams=int(p2.loc[s].teams_complete),
                                 returning_all=int(p2.loc[s].A_all_returning), returning_cov=int(p2.loc[s].A_cov_returning))
                            for s in range(2010, 2027)]

site = dict(reshuffle=reshuffle,
            rise=dict(split=rise_split, eras=rise_eras, conf_2026=rise_2026, title_2026=title_2026),
            twist=twist, crowds=crowds, traps=traps,
            meta=dict(seasons="2006–2026", generated_by="src/06_export_site_data.py",
                      total_games=int(cov["games (all)"].sum())))
(OUT / "site.json").write_text(json.dumps(clean(site), indent=1, default=lambda o: o.item() if hasattr(o, "item") else str(o)))
print("wrote", OUT / "site.json", (OUT / "site.json").stat().st_size, "bytes")
