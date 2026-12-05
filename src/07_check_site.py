"""Check that the numbers shown on the website match the tables in outputs/tables/.

Reads the CSVs directly (NOT docs/data/site.json), formats each headline number the way the page
shows it, and looks for it in a rendered copy of the page (HTML saved from a browser after the
JavaScript has run, e.g. Chrome DevTools: copy outerHTML, or headless Chrome --dump-dom).

Run:  .venv/bin/python src/07_check_site.py rendered_page.html [another_state.html ...]
(pass a second copy saved with every trap card flipped to "Naive" to check the naive explanations too)
"""
import html
import re
from decimal import Decimal, ROUND_HALF_UP
import sys
from pathlib import Path

import pandas as pd

T = Path(__file__).resolve().parents[1] / "outputs" / "tables"
page = " ".join(html.unescape(re.sub(r"<[^>]+>", " ", Path(a).read_text())) for a in sys.argv[1:])
page = re.sub(r"\s+", " ", page)

# round half up, like the page (d3.format); Python's own rounding sends exact ties like 16.25 to 16.2
_r = lambda v, d: Decimal(repr(float(v))).quantize(Decimal(1).scaleb(-d), rounding=ROUND_HALF_UP)
f0 = lambda v: f"{_r(v, 0):,}"
f1 = lambda v: f"{_r(v, 1)}"
f2 = lambda v: f"{_r(v, 2)}"
sgn = lambda v: ("+" if v > 0 else "−") + f"{_r(abs(v), 0)}%"
checks = []


def expect(label, text):
    checks.append((label, text, text in page))


# Panel 1 — transfers
p2 = pd.read_csv(T / "p2_transfer_rates.csv").set_index("season")
expect("2026 transfer rate (gap rule)", f1(p2.loc[2026, "B_cov_rate"]) + "%")
expect("2019 transfer rate (gap rule)", f1(p2.loc[2019, "B_cov_rate"]) + "%")
expect("2019 transfer rate (consecutive)", f1(p2.loc[2019, "A_cov_rate"]) + "%")
expect("2026 returning players", f0(p2.loc[2026, "B_cov_returning"]))
expect("2026 movers", f0(p2.loc[2026, "B_cov_moved"]))
expect("tile: 35%", f"{p2.loc[2026, 'B_cov_rate']:.0f}%")
for s in range(2018, 2027):
    expect(f"table {s} gap-rule rate", f1(p2.loc[s, "B_cov_rate"]) + "%")

# Panel 2 — Big Ten tournament wins
sp = pd.read_csv(T / "p1_big_ten_split.csv").set_index("season")
by = pd.read_csv(T / "p1_ncaa_wins_by_conference.csv")
c26 = by[by.season == 2026].set_index("group")
expect("2026 Big Ten wins", f"{int(sp.loc[2026, 'big_ten_total_wins'])} NCAA tournament wins in 2026")
expect("2026 long-time wins", f"Long-time members won {int(sp.loc[2026, 'wins__members before 2024-25'])}")
expect("2026 newcomer wins", f"newcomers won {int(sp.loc[2026, 'wins__2024-25 newcomers'])}")
expect("SEC 2026 wins", f"SEC {int(c26.loc['SEC', 'wins'])}")
expect("2026 Big Ten bids", f"{int(c26.loc['Big Ten', 'tourney_teams'])} teams in the 2026 field")
expect("2026 Big Ten wins per team", f2(c26.loc["Big Ten", "wins_per_team"]))
expect("2026 Big East wins per team", f"Big East ({f2(c26.loc['Big East', 'wins_per_team'])})")
expect("2006-19 average", f1(sp.loc[:2019, "big_ten_total_wins"].mean()))
eras = pd.read_csv(T / "p1_eras.csv").set_index(["era", "group"])
expect("era 2006-19 wpt", f2(eras.loc[("2006-2019", "Big Ten"), "wins_per_team"]))
expect("era 2023-26 wpt", f2(eras.loc[("2023-2026", "Big Ten"), "wins_per_team"]))
tg = pd.read_csv(T / "p1_title_games.csv").set_index("season")
expect("2026 title score", f"{int(tg.loc[2026, 'winner_pts'])}–{int(tg.loc[2026, 'loser_pts'])}")

# Panel 3 — twist
p3 = pd.read_csv(T / "p3_big_ten_2026_teams.csv")
cor = pd.read_csv(T / "p3_correlations.csv")
r = cor[(cor.x == "transfer_pts_share") & (cor.y == "win_pct")].iloc[0]
expect("r", "r = " + f2(r.pearson_r).replace("-", "−"))
expect("p", "p ≈ " + f2(r.perm_p))
expect("n teams", f"n = {int(r.n)}")
expect("median x", f1(p3.transfer_pts_share.median()) + "%")
expect("median y", f1(p3.win_pct.median()) + "%")
md = p3[p3.highlight == "Maryland"].iloc[0]
expect("Maryland share", f1(md.transfer_pts_share) + "%")
expect("Maryland record", f"{int(md.W)}–{int(md.G - md.W)}")
ucla = p3[p3.team == "UCLA Bruins"].iloc[0]
expect("UCLA share", f1(ucla.transfer_pts_share) + "%")
expect("UCLA record", f"{int(ucla.W)}–{int(ucla.G - ucla.W)}")
for _, t in p3.iterrows():
    expect(f"table {t.team}", f1(t.transfer_pts_share) + "%")

# Panel 4 — crowds
p4 = pd.read_csv(T / "p4_crowds_same_teams.csv")
main = p4[p4.panel_set.str.startswith("main")]
b = main[main.group == "Big Ten (members before 2024-25)"].set_index("season").median_of_team_medians
rest = main[main.group == "Rest of D-I"].set_index("season").median_of_team_medians
expect("Big Ten 2020", f0(b[2020]))
expect("Big Ten 2026", f0(b[2026]))
expect("rest 2020", f0(rest[2020]))
expect("rest 2026", f0(rest[2026]))
expect("Big Ten change", sgn(100 * (b[2026] / b[2020] - 1)))
expect("rest change", sgn(100 * (rest[2026] / rest[2020] - 1)))
expect("same-set teams", f0(main[(main.group == "All same-set teams") & (main.season == 2020)].teams.iloc[0]))
cal = pd.read_csv(T / "p4_callouts_iowa_maryland.csv")
io = cal[cal.team == "Iowa"].set_index("season")
mdc = cal[cal.team == "Maryland"].set_index("season")
expect("Iowa 2026", f0(io.loc[2026, "median_home_attendance"]))
expect("Iowa 2014", f0(io.loc[2014, "median_home_attendance"]))
expect("Iowa capacity", f0(io.last_listed_capacity.iloc[0]))
expect("Iowa % capacity", f1(100 * io.loc[2026, "median_home_attendance"] / io.last_listed_capacity.iloc[0]) + "%")
expect("Maryland 2014", f0(mdc.loc[2014, "median_home_attendance"]))
expect("Maryland 2026", f0(mdc.loc[2026, "median_home_attendance"]))
expect("Maryland capacity", f0(mdc.last_listed_capacity.iloc[0]))

# Panel 5 — traps
tn = pd.read_csv(T / "p5_traps_numbers.csv").set_index(["trap", "metric"])
v = lambda t, m, k: tn.loc[(t, m), k]
expect("trap1 naive %", sgn(v("attendance_drop", "pct change 2019->2020", "naive")))
expect("trap1 careful %", sgn(v("attendance_drop", "pct change 2019->2020", "careful")))
expect("trap2 naive", f0(v("conference_today", "Big Ten NCAA tournament wins 2006-2024", "naive")))
expect("trap2 careful", f0(v("conference_today", "Big Ten NCAA tournament wins 2006-2024", "careful")))
expect("trap3 naive", f1(v("sit_out", "transfer rate 2019 (%)", "naive")) + "%")
expect("trap4 naive", f1(v("coverage", "transfer rate 2015 (%)", "naive")) + "%")
expect("trap4 returning raw", f0(v("coverage", "returning players 2015", "naive")))
expect("trap4 returning covered", f0(v("coverage", "returning players 2015", "careful")))
expect("trap5 naive", f0(v("typo", "largest recorded crowd 2006-2026", "naive")))
expect("trap5 careful", f0(v("typo", "largest recorded crowd 2006-2026", "careful")))
expect("trap5 MSU naive mean", f0(v("typo", "Michigan State 2019 mean home attendance", "naive")))
expect("trap5 MSU careful mean", f0(v("typo", "Michigan State 2019 mean home attendance", "careful")))

# Footer
cov = pd.read_csv(T / "coverage_by_season.csv")
expect("total games", f0(cov["games (all)"].sum()))


# ---------------------------------------------------------------------------------------------
# Static text written directly into docs/index.html (read before any JavaScript runs)
raw = Path(__file__).resolve().parents[1] / "docs" / "index.html"
raw_txt = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", raw.read_text())))


def expect_raw(label, text):
    checks.append(("[static HTML] " + label, text, text in raw_txt))


r26, r19 = p2.loc[2026], p2.loc[2019]
expect_raw("hero big number", f"{_r(r26.B_cov_rate, 0)}%")
expect_raw("hero label", f"(8% in 2018-19)" if f"{_r(r19.B_cov_rate, 0)}" == "8" else f"({_r(r19.B_cov_rate, 0)}% in 2018-19)")
expect_raw("exact value", f"35.3% (1,092 of n = 3,094" if (f1(r26.B_cov_rate), f0(r26.B_cov_moved), f0(r26.B_cov_returning)) == ("35.3", "1,092", "3,094")
           else f"{f1(r26.B_cov_rate)}% ({f0(r26.B_cov_moved)} of n = {f0(r26.B_cov_returning)}")
expect_raw("tile exact", f"exactly {f1(r26.B_cov_rate)}% · n = {f0(r26.B_cov_returning)}")
expect_raw("2019 rate", f"{f1(r19.B_cov_rate)}% in 2018-19")
expect_raw("Big Ten 2026 wins", f"won {int(sp.loc[2026, 'big_ten_total_wins'])} NCAA tournament games in 2026")
expect_raw("bids", f"n = {int(c26.loc['Big Ten', 'tourney_teams'])} Big Ten teams in the 2026 field")
expect_raw("SEC/ACC", f"SEC {int(c26.loc['SEC', 'wins'])}, ACC {int(c26.loc['ACC', 'wins'])}")
expect_raw("average", f"average of {f1(sp.loc[:2019, 'big_ten_total_wins'].mean())} a year")
expect_raw("long-time/newcomer split", f"Long-time members won {int(sp.loc[2026, 'wins__members before 2024-25'])} and the 2024-25 newcomers {int(sp.loc[2026, 'wins__2024-25 newcomers'])}")
expect_raw("toc split", f"{int(sp.loc[2026, 'wins__members before 2024-25'])} by long-time members, {int(sp.loc[2026, 'wins__2024-25 newcomers'])} by newcomers")
expect_raw("per team", f"won {f2(c26.loc['Big Ten', 'wins_per_team'])}, behind the Big East ({f2(c26.loc['Big East', 'wins_per_team'])}) and SEC ({f2(c26.loc['SEC', 'wins_per_team'])})")
expect_raw("r and p", f"r = {f2(r.pearson_r).replace('-', '−')}, p ≈ {f2(r.perm_p)}")
expect_raw("UCLA", f"{f1(ucla.transfer_pts_share)}% of its points from newcomers and went {int(ucla.W)}–{int(ucla.G - ucla.W)}")
expect_raw("Maryland", f"Maryland got {f1(md.transfer_pts_share)}% and went {int(md.W)}–{int(md.G - md.W)}")
expect_raw("crowds Big Ten", f"from {f0(b[2020])} (2019-20) to {f0(b[2026])} (2025-26), {sgn(100 * (b[2026] / b[2020] - 1))}")
expect_raw("crowds rest", f"from {f0(rest[2020])} to {f0(rest[2026])}, {sgn(100 * (rest[2026] / rest[2020] - 1))}")
expect_raw("tile crowds", f"{sgn(100 * (b[2026] / b[2020] - 1))} vs {sgn(100 * (rest[2026] / rest[2020] - 1))}")
expect_raw("Iowa", f"Iowa drew {f0(io.loc[2026, 'median_home_attendance'])} a game ({f1(100 * io.loc[2026, 'median_home_attendance'] / io.last_listed_capacity.iloc[0])}%")
expect_raw("Maryland crowd", f"Maryland drew {f0(mdc.loc[2026, 'median_home_attendance'])}")
expect_raw("trap 1", f"a fake {sgn(v('attendance_drop', 'pct change 2019->2020', 'naive'))} attendance drop (really {sgn(v('attendance_drop', 'pct change 2019->2020', 'careful'))})")
expect_raw("trap 2", f"{f0(v('conference_today', 'Big Ten NCAA tournament wins 2006-2024', 'naive'))} vs {f0(v('conference_today', 'Big Ten NCAA tournament wins 2006-2024', 'careful'))}")
expect_raw("trap 3", f"({f1(v('sit_out', 'transfer rate 2019 (%)', 'naive'))}% vs {f1(v('sit_out', 'transfer rate 2019 (%)', 'careful'))}%)")
expect_raw("trap 5", f"{f0(v('typo', 'largest recorded crowd 2006-2026', 'naive'))}-fan typo")

bad = [c for c in checks if not c[2]]
for label, text, ok in checks:
    if not ok:
        print(f"MISSING  {label}: '{text}'")
print(f"{len(checks) - len(bad)} of {len(checks)} numbers found on the page.")
sys.exit(1 if bad else 0)
