# Story shortlist — BTAA Love Data Week 2027 (UMD student track)

Data: NCAA Women's Basketball, ESPN via SportsDataverse/wehoop, seasons 2006–2026 (season = year it ends).
All numbers are reproducible from `src/01_data_profile.py` to `src/04_screen_players.py`; tables in `outputs/tables/`.
Cleaning rules: `docs/decisions_log.md`. Coverage: `docs/data_profile.md`.
Language is descriptive: none of the numbers below show *why* something happened.

## Step 2: screening results (all 10 candidates)

| # | Story | Headline number(s) | Sample size | Main caveat | Verdict |
|---|---|---|---|---|---|
| 1 | Attendance boom | Same 346 home teams: median crowd 755 (2020) → 836 (2026), **+8%**; Big Ten teams 3,598 → 4,325 (+20%); rest of D-I flat (604 → 628). Total recorded home attendance 7.33M → 8.83M (+20%). Iowa median 3,564 (2014) → 14,998 (sellouts 2024–26) | ~4,600–4,850 home games/season with attendance (2020, 2022–26) | **No attendance before 2014**; 2014–19 only 27–32% recorded (biased toward big programs, so the naive chart shows a fake *drop* in 2020); capacity missing 2024–26, so the fill rate is unreliable | **Shortlist (#2)** |
| 2 | Home-court advantage | Conference-game home win% 60.0% (2006) → 55.2% (2026); 2021 = 54.3% (95% CI 52.4–56.2), avg margin 1.6 pts vs ~3.0 in other seasons | ~2,800–3,300 conference games/season, all 21 seasons | Small effect; 2026 is as low as 2021, so the "no fans" dip is hard to separate from a long decline | Strong data, modest drama: backup |
| 3 | Big Ten rise | NCAA tournament wins: ~5/yr (2006–19) → 13 (2023) → **20 (2026, most of any conference)**; pre-2025 members alone 11 in 2026. 8 of the final 2026 AP Top 25 (tied with SEC); UCLA #1. vs. other power conferences in non-conference games: 45% (2006–12) → 50% (2024–26) | 63–67 tournament games/yr; 47–76 Big Ten power non-conference games/yr (2021: 19) | Realignment inflates recent totals (UCLA/USC/Oregon/Washington = 9 of 20 wins in 2026); tournament counts are small; only 5 Big Ten Final Four appearances in 20 tournaments | **Shortlist (#3)** |
| 4 | Maryland | 2006 title: 78–75 over Duke in OT (`status_period` = 3 in the halves era). 21–0 conference record in its first Big Ten season (2015). Home median crowd 3,694 (2014) → 6,591–7,049 (2023–26) | ~30–38 games/season | Small samples; works best as a **thread inside** story 1 or 3, not as the main story | Use as a local hook |
| 5 | Upsets & parity | Unranked teams beat ranked teams 10–12% of the time (2024–26); a top-5 team at home lost 1.9% (n = 160). Blowouts (20+ pts) rose 23.4% → **28.2%** of D-I games (2006 → 2026, highest of 21 seasons) | Ranks: ~550–590 games/season, **only 3 seasons**. Margins: ~5,100–5,500 games/season | No rank data before 2024, so no "upsets over time"; the blowout trend is real but small | Blowout trend is a possible add-on |
| 6 | Shot selection | 3-pt share of shots 26% (2006) → 34% (2026); 2-pt jumpers 40% → 26%. 2026 points per shot: at the rim (0–4 ft) 1.18, threes 0.92, mid-range (10–22 ft) 0.66–0.67 | 2026: ~707k shots with coordinates; 2006–19 partial samples (250–1,857 games/season) | Shot coordinates exist for **2026 only** (25% of 2025); pre-2020 is a non-random sample (it agrees with the full box scores within 0.6 pts in 2017–19) | Strong visuals: backup |
| 7 | Clutch (last 2:00, ±5) | Free-throw % slightly **higher** in clutch moments (72% vs 71%); FG% lower (38% vs 40.5%). Down 3 with 2:00 left → trailing team wins 17.9% (n = 1,638) | ~6,000–10,000 clutch FTs and FGAs/season, 2020–26 | Selection effects (who gets fouled, intentional fouls); well-known territory | Low priority |
| 8 | Scoring runs (10–0+) | ~1.1 runs per game; 69–71% of games have one; the team with the run wins ~80%; Q4 has the fewest (15–16%) | ~3,600–6,000 games/season, 2020–26 | The random-order baseline (1.6/game) is **not fair** (possession alternates after a score); "team with run wins" is confounded with team quality | Low priority |
| 9 | Star usage / scoring distribution | Top scorer's share of team points flat at ~29% (2014–2026); 30-pt games flat at 3–4 per 1,000 player-games. Standout seasons: Kelsey Plum 2017 (31.7 ppg), Caitlin Clark 2024 (31.6 ppg, 1,234 pts) | ~10,500–12,000 team-games/season (2017+) | No trend: the "star era" isn't visible in concentration | Drop (Clark can appear in story 1) |
| 10 | **Surprise: the transfer era** | Among players seen in two straight seasons, share on a **different team**: 2.5% (2018) → 9.2% (2021) → 16.6% (2022) → **29.0% (2026)**. Share of all points scored by first-year transfers: 1.8% (2018) → **25.2% (2026)**; Big Ten 26.6% | 2,661–3,862 returning players/season; 67 → 1,103 movers | Relies on ESPN keeping the same `athlete_id` after a transfer (spot-checked: Van Lith, Miles, Betts, Latson all tracked correctly); needs box scores in both seasons, so it is reliable from 2018 | **Shortlist (#1)** |

Also found: the coverage pattern itself (when the record became complete) is a story worth one panel in any final viz. See data_profile.md.

---

## Step 3: top 3

Scoring: 1 (weak) to 5 (strong). a = interest to a general Big Ten audience, b = strength of evidence, c = data completeness, d = visual potential, e = fit with "Handle with Care".

| Rank | Story | a | b | c | d | e | Total |
|---|---|---|---|---|---|---|---|
| 1 | The transfer era | 5 | 5 | 4 | 4 | 4 | 22 |
| 2 | The attendance boom, handled with care | 4 | 3 | 3 | 4 | 5 | 19 |
| 3 | The Big Ten's rise | 5 | 3 | 5 | 4 | 2 | 19 |

### 1. "Musical chairs: almost 1 in 3 returning players now changes teams"
**Headline:** In 2018, 1 in 40 returning women's college players was on a new team. By 2026 it was nearly 1 in 3, and those transfers scored a quarter of all points.

**Key numbers**
- 2.5% → **29.0%** of returning players on a new team (2018 → 2026; n = 2,661 and 3,810 returning players)
- 1,103 players changed teams before the 2026 season (67 in 2018)
- First-year transfers scored **25.2%** of all D-I points in 2026 (1.8% in 2018); 26.6% within the Big Ten

**Main caveat:** Transfers are found by matching ESPN `athlete_id` across seasons. A player who skips a season, or whose ID changes, is missed, so the counts are likely a *lower bound*. Policy changes (e.g., the 2021 one-time transfer rule) line up in time, but this data can't prove they caused the jump.

**Chart sketch**
1. **Line chart**: % of returning players on a new team, 2018–2026, with a dated annotation for the 2021 rule change (context, not a causal claim). Each point labelled with n.
2. **Flow (Sankey/alluvial)**: movers by conference tier (power ↔ non-power), 2018–21 vs 2022–26 (e.g., power → power moves 101 → 604).
3. **Stacked area**: share of points scored by first-year transfers vs. returners vs. others, D-I and Big Ten side by side.
4. **Small multiples**: 4–6 well-known player paths (team logos by season) as human examples, with Maryland players as the local hook.

### 2. "The attendance boom, handled with care"
**Headline:** The record shows the women's game drawing bigger crowds, but mostly at the top. Plotted naively, the same data shows attendance *falling*.

**Key numbers**
- Same 346 home teams: median crowd **755 → 836 (+8%)**, 2020 → 2026. Total recorded home attendance **7.33M → 8.83M (+20%)**
- Big Ten home teams 3,598 → 4,325 (+20%); Iowa 3,564 (2014) → 14,998 (2024–26); Maryland 3,694 (2014) → 6,600 (2026)
- Recording coverage: **0%** of games before 2014, 27–32% in 2014–19, 96–98% from 2022. The naive median drops from 2,479 (2019) to 857 (2020) only because small schools started being counted

**Main caveat:** No attendance before 2014, so the "boom" can only be measured from 2020 (the first nearly complete season) onward. 2021 had limited or no fans. Capacity is missing for 2024–26, so fill rates are imputed and unreliable.

**Chart sketch**
1. **"Wrong vs. right" pair**: the naive median-by-season line (with its fake 2020 crash) next to a coverage bar chart (% of games recorded), the core "handle with care" lesson.
2. **Matched-teams slope chart**: 2020 → 2026 median crowd per team, highlighting the Big Ten, Iowa and Maryland.
3. **Distribution (ridgeline/violin)** of home crowds per season, 2020–2026: the top tail grows, the middle barely moves.
4. **Missing-data calendar heatmap**: seasons × columns (attendance, capacity, rank, PBP, coordinates), showing what we could and could not measure.

### 3. "The Big Ten's rise"
**Headline:** The Big Ten went from about 5 NCAA tournament wins a year to a conference-high 20 in 2026. Its long-time members account for 11 of those, so realignment explains only part of the jump.

**Key numbers**
- NCAA tournament wins: avg ~5.1/yr (2006–19) → 13 (2023) → **20 (2026)**, the most of any conference (SEC 19, ACC 15)
- Pre-2025 members alone: 10, 10, 13, 9, 8, 11 wins (2021–2026)
- **8** Big Ten teams in the final 2026 AP Top 25 (tied with SEC); UCLA #1. vs. other power conferences in non-conference games: 45% (2006–12) → 50% (2024–26, n = 218)

**Main caveat:** Membership changed (11 → 12 → 14 → 18 teams), and tournament wins are small counts (~63–67 games/yr), so a few upsets swing a season. Non-conference gains are modest. Only 5 Big Ten Final Four appearances in 20 tournaments.

**Chart sketch**
1. **Stacked bars**: Big Ten NCAA tournament wins per season, original members vs. the four 2025 newcomers (newcomers' earlier Pac-12 wins shown in grey).
2. **Bump chart**: conference rank by tournament wins, 2006–2026, six power conferences.
3. **Membership timeline**: Nebraska 2012, Maryland/Rutgers 2015, UCLA/USC/Oregon/Washington 2025.
4. **Final 2026 AP Top 25**, coloured by conference, with Maryland highlighted (#20).

---

### Honorable mentions
- **The vanishing mid-range** (story 6): best single image (the 2026 shot chart), but 2026 is the only season with coordinates.
- **Home court is shrinking** (story 2): the most complete data (all 21 seasons), but a small effect.
- **Combination idea:** the Big Ten angle can run through #1 (transfers into Big Ten teams) or #2 (Big Ten crowds) to suit the audience.

**Next step: choose one story. I'll wait for your decision before building any final charts.**
