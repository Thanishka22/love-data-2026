# Decisions log

Every filtering or cleaning choice, why it was made, and how many rows it touches.
Raw files in `data/raw/` are never modified. All rules live in code (`src/wbb_common.py` unless noted).
Only the parquet files are used; the CSVs are identical copies (same columns and row counts).

| ID | Decision | Why | Rows affected | Where |
|---|---|---|---|---|
| D1 | Keep only games with `status_type_name == STATUS_FINAL` | Forfeits/postponed/canceled/suspended games have no real result | 97 of 114,705 games dropped (44 forfeit, 32 postponed, 19 canceled, 2 suspended) | `load_games()` |
| D2 | `attendance == 0` → missing (not zero) | 0 is used as "not recorded" (e.g., all 2006–2013 games, incl. the 2006 Final Four) | 0% of games have attendance > 0 before 2014; ~27–32% in 2014–19; 93% in 2020; 43% in 2021; 91–96% from 2022. See data_profile.md | `load_games()` |
| D3 | `venue_capacity == 0`/NaN → missing | Same reasoning | Capacity recorded ~96% of games 2014–2023, **0% in 2024–2026** | `load_games()` |
| D4 | `*_current_rank == 99` → unranked; ranks only trusted 1–25 | 99 is ESPN's "not ranked" code | Rank field populated only in 2024–2026 (100% of games); NaN before | `load_games()` |
| D5 | "D1 vs D1" filter: both `home_conference_id` and `away_conference_id` present | Games vs non-Division-I opponents (no conference id) are mostly lopsided home wins and would distort home-court/parity numbers | ~3–7% of games per season excluded from stories 1, 2, 5 | `02_screen_games.py` |
| D6 | NCAA tournament = postseason games (`season_type == 3`) whose `notes_headline` is not NIT/WNIT/WBI/WBIT/Consolation/Invitational | No explicit tournament flag | Gives exactly 63 games/season (2006–2021) and 67 (2022–2026, 68-team field) — matches the real bracket sizes. No 2020 tournament (COVID) | `02_screen_games.py` |
| D7 | Fill rate: when capacity is missing (2024–26), use the **same venue_id's** last known capacity | Capacity field disappears in 2024; venues rarely change size | ~4,400–4,700 games/season in 2024–26 get an imputed capacity. Fill rate judged unreliable anyway (median ~17%, games moved to other arenas) | `02_screen_games.py` |
| D8 | rankings: drop exact duplicate (poll, team, rank) rows | "Others receiving votes" teams appear twice in the AP list | 79 rows → fewer duplicates; Top 25 unaffected | `02_screen_games.py` |
| D9 | `attendance > 40,000` → missing | 2019 Michigan State vs Michigan lists 111,368 in a 14,797-seat arena (likely a typo of 11,368). A broader rule (> 2× listed capacity) was tested and **rejected**: it also removed 4 believable crowds (e.g., Kentucky–Duke 2016, 17,150) where the game was likely played in a bigger arena than the listed venue | 1 game | `load_games()` |
| D10 | Shot type from play **text**, case-insensitive (`free throw`, `three point`, `layup/tip/dunk/putback/alley` → rim 2, else 2-pt jumper) | `type_text` and wording change across eras (e.g., "made Three Point Jumper." vs. 2026 "misses 32-foot three point jumper"); `score_value` means "points scored" early but "value of the attempt" later | All shooting plays | `03_screen_pbp.py` |
| D11 | team_box `points_in_paint`, `fast_break_points`, `largest_lead`, `lead_changes`, `lead_percentage`, `turnover_points` stored as text → convert with `to_numeric` | Wrong type in the parquet | Paint/fast-break values only exist from 2024 | `03_screen_pbp.py` |
| D12 | Scoring runs: points derived from changes in `home_score`/`away_score` between consecutive events (not `score_value`); events where both scores change or a score goes down are skipped. Baseline = same scoring plays shuffled within each game (10 shuffles) | Robust to `score_value` changes. **Caveat:** the shuffle baseline ignores that possession alternates after a score, so it is not a fair "no momentum" model | Seasons 2020–2026 only | `03_screen_pbp.py` |
| D13 | game_box: drop duplicate (`game_id`, `athlete_id`) rows | Same player listed twice in a game | 71 rows | `04_screen_players.py` |
| D14 | "Played" = `did_not_play != True` and `minutes > 0` | Dictionary: DNP players may appear with zeroed stats | 1,686,735 → 1,181,384 player-game rows | `04_screen_players.py` |
| D14b (revision, used from `05_story_tables.py` on) | "Played" = `did_not_play != True` **and** (minutes > 0 **or** points, FGA or FTA > 0) | Missing minutes almost always means DNP (488,003 of 489,064 rows), but 1,061 non-DNP rows have missing minutes (mostly 2015–16) and about half of them scored | 1,191,399 player-game rows (vs 1,181,384 under D14) | `05_story_tables.py` |
| D15 | Clutch/comeback/runs restricted to 2020–2026 | Play-by-play coverage ≥ 91% of games and same 4-quarter format (quarters started 2015-16) | 2006–2019 PBP not used for those stories | `03_screen_pbp.py` |
| D16 | Transfers: player's team in a season = team with most games played; "moved" = different team than previous season. Reported from 2018 on | Needs box-score coverage in *both* seasons (≥ 93% from 2017) | 2015–2017 values shown in tables but not trustworthy (2014–16 coverage ~30%) | `04_screen_players.py` |
| D17 | Historical conference = `games.home_conference_id / away_conference_id` (conference at game time); `teams.parquet` conference used only for "today" | Verified: Maryland 2→7 in 2015, Nebraska 8→7 in 2012, Rutgers 4→62→7, UCLA/Washington 21→7 in 2025 | — | all scripts |
| D18 | Pre-2020 play-by-play/box samples treated as **partial samples**, not full seasons | Only 5–34% (PBP) / <1–32% (box) of games covered before 2017/2020; which games got covered is not random | Representativeness check: 2017–19 3PA rate in PBP subset (30.5/31.8/32.2%) vs full team_box (31.1/31.8/32.5%) — close | `03_screen_pbp.py` |

## Decisions for the "Rebuilt" story (`src/05_story_tables.py`)

| ID | Decision | Why | Rows affected |
|---|---|---|---|
| D19 | Crowds: regular-season, non-neutral home games where the **home** team has a conference id (opponent can be non-D-I) | Attendance belongs to the home team's crowd; the opponent's division doesn't matter | — |
| D20 | A team-season is **complete** if ≥ 90% of its final games have player-box rows for that team | Allows for a few missing box scores; 100% would drop teams over one missing game | Complete teams (count includes non-D-I opponents, which D22 later removes): 0 (2010–13), 65–72 (2014–16), 316–338 (2017–19), 549 (2020), 433 (2021), 571–663 (2022–26). Before 2018 too few teams are complete for a usable transfer rate |
| D21 | Transfer definitions. **A (consecutive):** team in season *s* ≠ team in *s−1*. **B (gap allowed):** if absent in *s−1*, compare with *s−2*. Coverage-restricted versions: both teams complete in the seasons compared; for a gap, both teams must **also** be complete in the gap season, so the absence is real, not a missing box score | Before 2021 transferring players usually sat out a year, which definition A misses | See p2_transfer_rates.csv |
| D22 | Transfers and Panel 3: **D-I teams only** (team has a conference id that season) | Non-D-I schools appear only when they play a D-I team, which created false "moves" (e.g., to Fresno Pacific, UNC Pembroke) and inflated "returning" counts with non-D-I players | 25,335 of 1,191,399 player-game rows removed |
| D23 | Big Ten split: "members before 2024-25" = every team with conference id 7 at game time except UCLA (26), USC (30), Oregon (2483), Washington (264). The newcomers' earlier Pac-12 wins are kept as a separate context column | User definition; avoids crediting Pac-12 history to the Big Ten | — |
| D24 | Crowd "same set": main = 346 home teams with ≥ 5 recorded home games in **each** of 2020, 2022–2026 (2021 shown but not required). Long = 66 teams with ≥ 5 in every season 2014–2026 except 2021. Groups are fixed by 2026 membership: 14 pre-2025 Big Ten members, 4 newcomers, rest | Same teams every season, so changes aren't caused by who enters the data. The long set is mostly large programs (median ~2,400 in 2014, vs ~750 for the main set in 2020), so it is **not** representative of D-I | — |
| D25 | Correlations in Panel 3: Pearson and Spearman r, with a two-sided permutation p-value (20,000 shuffles, seed 7); n = 18 teams | No scipy; small n, so a permutation test is more honest than a normal approximation | — |
| D26 | Panel 5 trap 3 uses the Big Ten's 2026 team-games (n = 590) | Simple, relatable example of rank 99 | — |
| D27 | Policy context flags in p2 (2021, 2022, 2024, 2025, 2026) come from general knowledge, **not from this dataset**; verify dates before publishing | Shown as timeline context only, never as causes | — |

## Still open
- 2021 (COVID: ~3,800 games, limited or no fans): show as a separate, greyed point on trend lines (recommended) or drop it.
- Partial-coverage points (2014–19 crowds, pre-2018 transfers): hollow markers, or start charts at 2018/2020.

## Website (`docs/index.html`, `docs/script.js`, built from `src/06_export_site_data.py`)

| ID | Decision | Why |
|---|---|---|
| D28 | Every number on the page is read from `docs/data/site.json`, which only reshapes `outputs/tables/` (p1–p5, coverage_by_season, p1_title_games, p5_traps_numbers). The only typed-in facts are the rule-change dates (Apr 2021, Apr 2024) | Traceability: "every number must come from the tables" |
| D29 | Transfer chart shows the coverage-restricted rates (definitions A and B); "partial" (hollow) marker = any season the definition compares has player box scores for < 99% of games | 2017–2019 coverage is 93–95%; from 2020 it's ≥ 99.9% |
| D30 | Crowds chart: 2014–2019 Big Ten points come from the long same-set (66 teams; the Big Ten's 14 are identical in both sets), drawn hollow; no rest-of-D-I line before 2020 because the long set's other 48 teams are big programs, not comparable with the 328-team set | Avoid splicing two different team sets into one line |
| D31 | Scatter quadrants split at the median of the 18 teams (26.0% of points from newcomers; 64.3% wins). Washington (25.96%) and Illinois (25.98%) sit within 0.1 points of the vertical line; the tooltip flags this | Medians are the user's spec; the flag keeps the zone labels honest |
| D32 | Wins per tournament team shown by period (2006–19, 2021–22, 2023–26) rather than per season | Single-season values rest on 1–12 teams and swing a lot |
