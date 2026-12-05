"""Step 2c: screen player-level stories (9 star usage / scoring distribution, 10 transfers & extras).
game_box.parquet read with selected columns only. Main window 2017-2026 (box coverage >= 93%).

Run:  .venv/bin/python src/04_screen_players.py
"""
import numpy as np
import pandas as pd

from wbb_common import TABLES, BIG_TEN_ID, POWER, load_games, read

pd.set_option("display.width", 250)
pd.set_option("display.max_columns", 40)

g = load_games()
conf_at_game = pd.concat([g[["game_id", "home_id", "home_conference_id"]].set_axis(["game_id", "team_id", "conf"], axis=1),
                          g[["game_id", "away_id", "away_conference_id"]].set_axis(["game_id", "team_id", "conf"], axis=1)])

pb = read("game_box", columns=["game_id", "season", "season_type", "athlete_id", "athlete_display_name", "team_id",
                               "team_display_name", "minutes", "points", "field_goals_attempted",
                               "free_throws_attempted", "turnovers", "did_not_play", "team_score"])
n0 = len(pb)
pb = pb[pb.game_id.isin(g.game_id)]
pb = pb.drop_duplicates(["game_id", "athlete_id"])                         # D13
played = pb[(pb.did_not_play != True) & (pb.minutes.fillna(0) > 0)].copy()  # D14
print(f"game_box rows {n0:,} -> final games {len(pb):,} -> played (min>0, not DNP) {len(played):,}")

# ================= 9. scoring concentration =================
tg = played.groupby(["season", "game_id", "team_id"]).agg(team_pts=("points", "sum"), top=("points", "max"),
                                                           players=("athlete_id", "size"),
                                                           top_fga=("field_goals_attempted", "max"),
                                                           fga=("field_goals_attempted", "sum")).reset_index()
tg = tg[tg.team_pts > 0]
tg["top_share"] = tg.top / tg.team_pts
conc = tg.groupby("season").agg(team_games=("game_id", "size"), top_scorer_share=("top_share", lambda s: 100 * s.mean()),
                                players_used=("players", "mean"),
                                top_fga_share=("top_fga", "sum"))
conc["top_fga_share"] = 100 * conc.top_fga_share / tg.groupby("season").fga.sum()
big = played.groupby("season").points.agg(games_30plus=lambda s: (s >= 30).sum(), games_40plus=lambda s: (s >= 40).sum(),
                                          player_games="size")
conc = conc.join(big)
conc["per_1000_30plus"] = 1000 * conc.games_30plus / conc.player_games
print(conc.round(1).to_string())
conc.to_csv(TABLES / "s9_concentration.csv")

ps = played.groupby(["season", "athlete_id"]).agg(name=("athlete_display_name", "last"), team=("team_display_name", "last"),
                                                  G=("game_id", "size"), PTS=("points", "sum"), MIN=("minutes", "sum"),
                                                  FGA=("field_goals_attempted", "sum"), FTA=("free_throws_attempted", "sum"),
                                                  TOV=("turnovers", "sum")).reset_index()
ps["PPG"] = ps.PTS / ps.G
q = ps[(ps.G >= 20) & (ps.season >= 2017)]
print("\nTop 12 scoring seasons 2017-2026 (min 20 games in data):")
print(q.nlargest(12, "PPG")[["season", "name", "team", "G", "PTS", "PPG"]].round(1).to_string(index=False))
print("Total points, top 5 single seasons (any season with data):")
print(ps.nlargest(5, "PTS")[["season", "name", "team", "G", "PTS", "PPG"]].round(1).to_string(index=False))

# ================= 10a. transfers =================
# primary team per player-season = team with most games played
prim = played.groupby(["season", "athlete_id", "team_id"]).size().rename("n").reset_index() \
    .sort_values("n").groupby(["season", "athlete_id"]).tail(1).set_index(["athlete_id", "season"]).team_id
pc = prim.reset_index()
pc["prev_team"] = pc.set_index(["athlete_id", "season"]).index.map(
    lambda ix: prim.get((ix[0], ix[1] - 1), np.nan))
ret = pc.dropna(subset=["prev_team"])
ret = ret.assign(moved=ret.team_id != ret.prev_team)
tr = ret.groupby("season").agg(returning=("moved", "size"), moved=("moved", "sum"))
tr["moved_pct"] = 100 * tr.moved / tr.returning
print("\nPlayers on a DIFFERENT team than last season (among players seen in both seasons):")
print(tr.round(1).to_string())
tr.to_csv(TABLES / "s10_transfers.csv")
# where do movers go? conference of new team (at game time) for power vs not
team_conf = conf_at_game.merge(g[["game_id", "season"]], on="game_id").groupby(["season", "team_id"]).conf.agg(lambda s: s.mode().iat[0] if s.notna().any() else np.nan)
mv = ret[ret.moved & (ret.season >= 2018)].copy()
mv["to_conf"] = [team_conf.get((s, t), np.nan) for s, t in zip(mv.season, mv.team_id)]
mv["from_conf"] = [team_conf.get((s - 1, t), np.nan) for s, t in zip(mv.season, mv.prev_team)]
mv["to_power"] = mv.to_conf.isin(POWER)
mv["from_power"] = mv.from_conf.isin(POWER)
print("Movers: from power -> to power crosstab by era:")
print(pd.crosstab([np.where(mv.season >= 2022, "2022-26", "2018-21")], [mv.from_power, mv.to_power]))
# share of points scored by transfers (players in their first season at a new team)
pts_by = played.merge(ret[["athlete_id", "season", "moved"]], on=["athlete_id", "season"], how="left")
sh = pts_by.groupby("season").apply(lambda d: 100 * d.loc[d.moved == True, "points"].sum() / d.points.sum())
print("Share of all points scored by players in first season at a new team:", sh.round(1).to_dict())
b10 = pts_by.merge(conf_at_game, on=["game_id", "team_id"])
b10 = b10[b10.conf == BIG_TEN_ID]
print("  ...within Big Ten teams:", b10.groupby("season").apply(lambda d: 100 * d.loc[d.moved == True, "points"].sum() / d.points.sum()).round(1).to_dict())

# ================= sanity checks (known transfers) =================
for nm in ["Hailey Van Lith", "Olivia Miles", "Lauren Betts", "Ta'Niya Latson", "Shyanne Sellers"]:
    sub = prim.reset_index().merge(played[["athlete_id", "athlete_display_name", "team_id", "team_display_name"]]
                                   .drop_duplicates(["athlete_id", "team_id"]), on=["athlete_id", "team_id"])
    print(nm, sub[sub.athlete_display_name == nm][["season", "team_display_name"]].values.tolist())
