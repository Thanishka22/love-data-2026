# Rebuilt: How the Big Ten became women's basketball's new power

BTAA Love Data Week 2027 Data Viz Championship, UMD student track. Data: NCAA Women's Basketball,
ESPN via SportsDataverse/wehoop, seasons 2006–2026 (season = year it ends; 2026 = 2025-26).
Big Ten = conference id 7 **at game time**. Language is descriptive throughout: the panels show what happened
*at the same time*, not what caused what.

Reproduce: `.venv/bin/python src/05_story_tables.py` → `outputs/tables/p1_*` … `p5_*` (log: `05_story_tables.log`).
Cleaning and definitions: `docs/decisions_log.md` (D1–D27). Coverage: `docs/data_profile.md`.

---

## Panel 1 — The rise
**Headline:** The Big Ten won **20 NCAA tournament games in 2026**, the most of any conference and about four times its
2006–2019 average (~5 per year). UCLA won the title (79–51 over South Carolina). Teams that were already
Big Ten members before 2024-25 won 11 of the 20.

| | 2006–2019 | 2021–2022 | 2023–2026 |
|---|---|---|---|
| Big Ten wins per tournament team | 0.99 (71 wins / 72 bids) | 1.54 | 1.53 (58 / 38) |
| SEC | 1.69 | 1.33 | 2.00 |
| ACC | 1.82 | 1.31 | 1.55 |
| Big East | 1.59 | 2.17 | 1.67 |
| Big 12 | 1.43 | 1.64 | 1.00 |

- Pre-2025 members alone: 10, 10, 13, 9, 8, 11 wins (2021–2026), vs. 1–8 per year in 2006–2019.
- 2024-25 newcomers (UCLA, USC, Oregon, Washington): 8 wins (2025), 9 (2026). The same four schools won 2–7 per year
  as Pac-12 members in 2016–2024 (6–7 in 2016–19, 5 in 2024; `newcomers_wins_while_in_pac12`).
- A Big Ten team reached the final in 3 of the last 4 tournaments (Iowa 2023, 2024; UCLA 2026, champion).

**Sample size:** 63 tournament games per year (67 from 2022). The Big Ten had 3–12 teams in the field per year.
**Caveats:**
- The **total** partly reflects more teams. The Big Ten had 12 bids in 2026, the most of these conferences, so on
  **wins per team** it was 1.67 in 2026, behind the Big East (2.00) and SEC (1.90).
- Small counts: one deep run (e.g., UCLA's 6 wins) moves a season a lot.
- No 2020 tournament (COVID).
- First Four games (from 2022) count as wins.

**Chart files:** `p1_big_ten_split.csv` (stacked bars: pre-2025 members vs newcomers, plus a grey Pac-12-era line),
`p1_ncaa_wins_by_conference.csv` (wins and wins per team, 5 conferences × 20 seasons), `p1_eras.csv`.

---

## Panel 2 — The reshuffle (stress-tested)
**Headline:** In 2019, about **1 in 12** returning D-I players was on a new team. In 2026 it was **about 1 in 3 (35%)**.
The trend survives every test. What changes is the size of the jump: about **4×** under the careful definition,
not the 11× the naive one suggests.

| Season | Consecutive seasons (A), covered | Gap allowed (B), covered | n returning (B) | Context (not tested) |
|---|---|---|---|---|
| 2018 | 2.4% | 4.2%\* | 2,232 | |
| 2019 | 3.0% | **8.3%** | 2,603 | |
| 2020 | 4.2% | 8.4% | 2,785 | |
| 2021 | 9.1% | 14.0% | 2,872 | ⚑ COVID season; extra year of eligibility |
| 2022 | 16.7% | 17.9% | 3,372 | ⚑ first season after the one-time transfer exception (April 2021) |
| 2023 | 21.5% | 23.0% | 3,262 | |
| 2024 | 20.6% | 22.1% | 3,229 | ⚑ multiple-transfer limits lifted (Dec 2023 / Apr 2024) |
| 2025 | 26.6% | 27.6% | 3,179 | ⚑ |
| 2026 | 33.2% | **35.3%** | 3,094 | ⚑ first season after the House settlement |

\*2018 under B is an underestimate: a gap year would be 2017, but 2016 coverage is too thin to check it.

**Stress-test results, in plain terms:**
1. **The sit-out-year rule matters a lot before 2021.** Allowing a one-season gap nearly triples the 2019 rate
   (3.0% → 8.3%), because transfers then usually sat out a year. From 2022 on it adds only 1–2 points.
2. **Restricting to teams with complete box scores** changes almost nothing from 2018 on (e.g., 2019 B: 8.5% → 8.3%).
   Before 2018 it removes most players (2017: 2,802 → 551 returning), so **2010–2017 rates are unusable**.
   2010–2013 have zero complete teams.
3. **D-I only** (D22) removed false moves to and from non-D-I schools. It *raised* recent rates (2026 A: 29.0% → 33.2%),
   because many non-D-I "returners" were stayers.
4. **Spot-check** (`p2_spotcheck_2026_transfers.csv`): the 10 top-scoring 2026 transfers, e.g., Olivia Miles
   (Notre Dame → TCU), Cotie McMahon (Ohio State → Ole Miss), Kiyomi McMiller (Rutgers → Penn State),
   Taliah Scott (Auburn → Baylor). **Please check these against rosters before publishing.**

**Caveats:**
- Players are matched by ESPN `athlete_id`. A changed ID, or a player who misses two seasons, is not caught,
  so these numbers are probably a **lower bound**.
- Freshmen and players arriving from junior colleges or non-D-I schools aren't counted as transfers.
- The policy flags are timeline context from general knowledge, not from this dataset. Verify the dates.

**Chart files:** `p2_transfer_rates.csv` (both definitions, raw and coverage-restricted, with n and flags),
`p2_team_season_coverage.csv`, `p2_spotcheck_2026_transfers.csv`.

---

## Panel 3 — Who rebuilt (2026 Big Ten teams, n = 18)
**Headline:** Big Ten teams leaned on first-year transfers to very different degrees. They supplied **4.6%** of
Ohio State's points and **72.5%** of Rutgers'. Across the 18 teams, the more transfer-reliant teams **tended to win
less**, not more (r = −0.45, n = 18, permutation p ≈ 0.06: weak and not conventionally significant).

| Highlight | Transfer share of points | Transfer share of minutes | Record | NCAA wins |
|---|---|---|---|---|
| **Maryland** | 36.8% (2 players) | 29.0% | 24–9 (72.7%) | 1 |
| UCLA (champion) | 25.3% | 28.1% | 37–1 | 6 |
| Iowa | 16.6% | 16.7% | 27–7 | 1 |
| Ohio State | 4.6% | 5.8% | 27–8 | 1 |
| Rutgers | 72.5% | 57.4% | 9–20 | 0 |

| x | y | Pearson r | Spearman r | permutation p |
|---|---|---|---|---|
| transfer share of points | win % | −0.45 | −0.46 | 0.06 |
| transfer share of minutes | win % | −0.42 | −0.38 | 0.08 |
| transfer share of points | NCAA wins | −0.30 | −0.44 | 0.22 |

**What this means for the story:** the data does **not** show "transfers built the Big Ten's rise" at the team
level in 2026. The transfer surge and the Big Ten's rise happened **at the same time**, across all of D-I. Within
the Big Ten, the winningest teams (UCLA, Michigan, Iowa, Ohio State) mostly relied on returning players.
Suggested framing: *"Everyone reshuffled; the Big Ten's winners mostly kept their core."*

**Caveats:**
- n = 18: one season, one conference. Correlation only.
- Struggling teams may recruit more transfers, so the direction could run either way.
- "First-year transfer" includes moves between Big Ten teams.

**Chart file:** `p3_big_ten_2026_teams.csv` (scatter: x = transfer share of points, y = win %, size = NCAA wins,
Maryland highlighted, newcomers marked), `p3_correlations.csv`.

---

## Panel 4 — The crowds
**Headline:** For the **same 346 home teams**, the 14 long-time Big Ten members' typical home crowd grew from
**3,625 (2020) to 4,242 (2026), +17%**. The rest of D-I grew from 717 to 767 (+7%).

| Same 346 teams, median of each team's median crowd | 2020 | 2022 | 2023 | 2024 | 2025 | 2026 |
|---|---|---|---|---|---|---|
| Big Ten, pre-2025 members (14 teams) | 3,625 | 3,000 | 3,230 | 3,587 | 4,028 | **4,242** |
| Big Ten newcomers (4 teams) ⚠ small n | 2,056 | 1,474 | 2,864 | 3,308 | 5,203 | 4,423 |
| Rest of D-I (328 teams) | 717 | 544 | 706 | 802 | 762 | **767** |

- **Longer view (66 teams, 2014–2026, mostly large programs; not representative):** the Big Ten's 14 were flat
  from 2014 to 2020 (3,629 → 3,625), then rose to 4,242 by 2026.
- **Iowa:** 3,564 (2014) → 6,942 (2020) → **14,998 every season 2024–26** (listed capacity 15,056).
- **Maryland:** 3,694 (2014) → 4,798 (2020) → 7,049 (2025) → **6,600 (2026)**, in a building listed at 17,950.
- 2021: COVID, limited or no fans; shown greyed (the newcomers have only 1 team with data).
- 2022 dips below 2020 for every group, a post-COVID recovery year.

**Sample size:** about 4,600–4,850 recorded home games per season (2020, 2022–26). Each team needs ≥ 5 recorded games in every set season.
**Caveats:**
- No attendance before 2014; 2014–19 only ~26–32% of games recorded.
- Attendance = 0 is treated as not recorded.
- The 2019 MSU–Michigan 111,368 is removed.
- Capacity is missing for 2024–26, so no fill rates.

**Chart files:** `p4_crowds_same_teams.csv` (both sets; `panel_set` and `coverage_note` columns),
`p4_callouts_iowa_maryland.csv`.

---

## Panel 5 — Handle with care: naive vs careful
| Trap | Naive | Careful | Why |
|---|---|---|---|
| 1. Attendance 2019 → 2020 | All recorded games: median **2,484 → 834 (−66%)** | Same 66 teams: **2,496 → 2,592 (+4%)** | Recorded share of home games jumped from 26% to 96%: small schools entered the data |
| 2. Who counts as Big Ten | Today's 18 members applied backwards: **193** NCAA wins 2006–2024 (2014: 10) | Conference at game time: **113** wins (2014: 6) | teams.parquet has today's conferences; UCLA/USC/Oregon/Washington were Pac-12, Maryland/Rutgers joined 2015, Nebraska 2012 |
| 3. Rank 99 | Big Ten teams' "average AP rank" in 2026 games = **59.8** | Ranked in **45%** of 590 team-games; average rank when ranked = **12.5** | 99 means "unranked"; ranks exist only for 2024–26 |
| 4. The 111,368 typo | MSU 2019 mean home crowd **11,746**; Big Ten 2019 mean 4,524; "record" 111,368 | **5,105**; 4,032; record 23,706 | 111,368 in a 14,797-seat arena. Medians barely move; means and records do |
| 5. Sit-out year | Consecutive seasons only: 2019 **3.0%** → 2026 33.2% (×11) | Gap allowed: 2019 **8.3%** → 2026 35.3% (×4) | Before 2021 most transfers sat out a year |

**Chart files:** `p5_handle_with_care.csv`, `p5_trap1_series.csv` (naive median, % recorded, same-teams median by season).

---

## Things to settle before building
1. **The title.** "Rebuilt" suggests transfers built the Big Ten. Panel 3 doesn't support that at the team level.
   Options: keep "Rebuilt" but make Panel 3 the twist, or retitle (e.g., "Reshuffled", "Same time, different stories").
2. How to show 2021 (grey point recommended) and the partial-coverage eras (hollow markers or start at 2018/2020).
3. Verify the policy dates (D27) and the 10 spot-check transfers against official rosters.
