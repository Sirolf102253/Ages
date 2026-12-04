# Balance

How the thirteen nations are kept roughly even, and the evidence for it.

## The sweep

`tools/balance/factions.sweep.ts` plays AI-only games among four random
nations on a medium map, with every rule on, for up to 150 turns. It
records each nation's towns at the end (overall and by world), survival,
wins, and every town that changes hands (from whom, to whom, in which world).

```
npx vitest run --config tools/balance/vitest.config.ts
SWEEP_GAMES=40 SWEEP_SEED=2 npx vitest run --config tools/balance/vitest.config.ts
```

Each run writes `tools/balance/results-<seed>.json` (not committed). Running
three seeds side by side gives 120 games in about twelve minutes. The measure
used is a nation's **share of the table's towns** at the end: a fair share
is 0.25. With some thirty games per nation the noise is about ±0.03, so only
differences of 0.05 or more were acted on.

## What it found (first pass)

| | Surface | Hollow Earth | Aether |
|---|---|---|---|
| Share before | 0.17 | 0.32 | 0.28 |
| Share after | 0.23 | 0.27 | 0.26 |

- **The Surface was everyone's battlefield.** The Hollow Earth punishes
  visitors with darkness and the Aether with aether-sickness, but the
  Surface had no rule of its own. Hollow Earth and Aether nations took
  Surface towns (net 195 and 115 over 40 games) and held their own worlds;
  Surface nations rarely held anything below or above. Even alone on the
  Surface a Surface nation did worse (0.24) than a Hollow Earth nation
  sharing its world (0.29). Five nations share the Surface, against four in
  each other world, which explains a little more.
- **The Brine Court built the wrong things.** Its AI favoured barracks,
  temples and naval yards, so it fielded first-rank Drowned to the end and
  never the Kelpie Riders and Coral Giants of its stables and academy.
  Albion's favoured buildings had the same fault.
- **Outliers:** the Morlocks (0.37), the Starry Wisdom (0.36), Mars and the
  Tsardom were strongest; the Brine Court (0.08), Albion (0.15) and Agartha
  were weakest.

## Changes

- **Under the open sky** (a world rule): units born in the Hollow Earth or
  the Aether fight at −1 defence on the Surface. (Also tried at −1 attack as
  well: no measurable gain, so it stays at −1 defence, mirroring the Aether.)
- Albion: Lombard Street +20% gold (was +15%); its AI builds rifle ranges
  first.
- The Republic: Ville Lumière +15% gold (was +10%).
- The Brine Court: the Drowned have 12 HP and defence 5 and cost 30; the
  Tidecallers cost 34; Tithe of the Sea +4 gold per coastal city; its AI
  builds stables, academies and rifle ranges first and expands more.
- The Morlocks: the Engines Turn +1 production (was +2); Light-Blind +1
  attack in the dark (no longer +1 defence too); Engine-Tenders cost 33,
  Ghoul-Hounds attack 6, Night-Stalkers cost 72; a less grasping AI.
- The Tsardom: the Endless Host −10% (was −15%); a less grasping AI.
- Mars: the Red Weed +15% growth (was +25%).
- The Starry Wisdom: the Sign Ascendant +3 casting (was +5).
- The Sidereal Company: Company Time +1 movement (was +2).
- Agartha and Khem: bolder AIs that expand more.

## Where it stands

Shares after the pass (120 games): Mars 0.33, the Tsardom 0.31, the
Sidereal Company 0.31, the Morlocks 0.28, the Republic 0.26, Undermere 0.26,
the Dragon Throne 0.24, Albion 0.24, the Electorate 0.22, Agartha 0.21, the
Starry Wisdom 0.21, Khem 0.20, the Brine Court 0.13. The spread narrowed
from 0.08–0.37 to 0.13–0.33. Mars swings between 0.24 and 0.34 from sweep to
sweep. The Brine Court does well where it has the coast to itself (ten to
thirteen towns by turn 70) and poorly when it shares the Surface; that, and
human playtests, are for the next pass. The sweep measures the AI playing
itself: it finds what the AI cannot use and what is plainly too strong, not
what a person will find most fun.

## Second pass: the Brine Court

`SWEEP_WITH=brine` puts the Brine Court at every table, for a close look
(60 games a run). It held a fair share with the Surface to itself (0.24)
but fell to 0.12 with two other Surface nations beside it, and was wiped
out in a fifth of games; it lost towns evenly to whoever was next door.

| Tried | Brine share | Sharing the Surface with two |
|---|---|---|
| As after the first pass | 0.19 | 0.12 |
| Its drowned strike Terror too | 0.15 | 0.12 |
| A warier AI that builds walls | 0.13 | 0.12 |
| **A bolder AI that expands harder** | **0.22** | **0.20** |

The bolder AI (aggression 1.3, expansion 1.45) stays: the drowned come home
with the tide to take the coasts back, and standing still on a crowded
shore was what lost. In the random sweep afterwards (120 games) the worlds
stood at 0.24 / 0.26 / 0.26 and the nations between 0.18 (Khem) and 0.32
(Mars), the Brine Court at 0.24.

Bolder AIs for Khem and Agartha were tried as well: they rose (to 0.22 and
0.25) but took the difference from the Surface, which fell back to 0.21,
so that was left out. The next pass is for human playtests.

## Third pass: a stronger AI

The AI was taught to besiege and to fight across worlds:

- **Sieges.** A field army too weak to storm a walled town invests it (camps
  beside it, so the walls are battered each season) and storms once the odds
  turn. Blockers hold passes; armies gather before an assault and join up
  rather than trickle in one by one.
- **Rifts.** It no longer shuttles back and forth through a Rift when the
  way home looks cheaper than anything in sight; it crosses when its war is
  in the other world and stays.
- **Regiments, not packets.** Troopships are no longer counted as
  regiments (Undermere used to build nothing else), treasuries are spent,
  and each troopship sails with at most two escorts. Armies too big for
  one ship send parties of four down to the quay.
- **Landings.** A convoy could put troops ashore from a hex it was only
  passing through, leaving two armies on one hex. It now stops there and
  joins the fleet (or puts back) and lands the next season.

The tables fought far harder for it: towns taken from other Powers rose
from 135 to about 215 per game, those taken in another world from 56 to
about 115.

| | Surface | Hollow Earth | Aether |
|---|---|---|---|
| Before | 0.21 | 0.29 | 0.26 |
| The AI alone | 0.23 | 0.25 | 0.27 |
| After the retune | 0.24 | 0.24 | 0.27 |

Shares now swing more from sweep to sweep: nations nobody touched moved by
up to 0.09 between two runs of 120 games, against about 0.03 before. Only
nations that stood out in every run were acted on:

| Nation | Before | The AI alone | After the retune | Change |
|---|---|---|---|---|
| The Sidereal Company | 0.28 | 0.34 | 0.30 | Its AI expands less (1.25 → 0.95) and is less aggressive (1 → 0.9) |
| Undermere | 0.27 | 0.34 | 0.19 | Its AI expands less (1.1 → 1); the Brass Embassy saves 15% on buildings, not 20% |
| The Brine Court | 0.19 | 0.14 | 0.24 | The Tithe of the Sea pays 5 gold per coastal town, not 4 |
| The Dragon Throne | 0.22 | 0.17 | 0.18 | Its AI is more aggressive (0.9 → 1.05) and raises barracks before walls |

The spread across the thirteen widened from 0.19–0.31 to 0.18–0.35. The
Company led the first two runs after the AI change. Every one of its
armies moves one hex further, and that pays most to an AI that now marches
on distant capitals and through Rifts. Its trait stays; its AI grasps less
and fights less, and it fell back into the pack. The top of the last run
is the Electorate at 0.35. Nobody touched it, and it has run between 0.28
and 0.35 in the four sweeps since the AI change: it is the one to watch. The Dragon Throne, Albion and Agartha
trail at 0.18: the Surface is again where the other worlds come to fight,
and the Throne loses its towns in a third of games.
That is for the next pass, with people at the table.

## The campaigns

`tools/balance/campaigns.sweep.ts` plays every campaign chapter with the AI
in the player's seat, a few runs each (the same field, different dice), and
says how often and how soon it wins:

```
npx vitest run --config tools/balance/vitest.config.ts campaigns
SWEEP_RUNS=6 SWEEP_CAMPAIGN=deep_engine npx vitest run --config tools/balance/vitest.config.ts campaigns
```

The AI plays its usual game, pointed at the rivals the orders name: their
towns count for more, so do the Rifts that lead to their world, and it knows
where their towns are (the objectives show them on the map). It stands in
for a fair but unsubtle player. A chapter it never wins may be too hard or
too tight for its deadline; one it wins in a handful of seasons may be too
easy. Without the pointing it wins almost nothing, growing fat on
independent towns while the orders wait.

The stand-in also plays its diplomacy like a player: it keeps the treaties
a chapter opens with and accepts peace from Powers its orders don't name.
Left to the AI's own diplomacy it broke its opening peace in every
four-Power chapter, fought everyone at once, and was wiped out.

### What it found

Three runs of every chapter (56 chapters, about five minutes). The stand-in
now also knows which towns its orders name (a capital to take, or a rival's
towns): they count for more, they decide which world it seeks through the
Rifts, and it makes war on whoever holds them.

| | Chapters | Won at least once | Mean win rate (was) |
|---|---|---|---|
| First chapters | 13 | 13 | 0.90 (0.95) |
| Second chapters | 13 | 10 | 0.62 (0.69) |
| Third chapters (and the fourth and fifth of the six-chapter campaigns) | 17 | 16 | 0.84 (0.24) |
| Finales | 13 | 12 | 0.67 (0.67) |

- **The middle chapters**, a walled capital in another world by turn 95,
  are now won most of the time. Taking them was what the AI did worst; it
  now invests, batters and storms them.
- **By sea.** Beiyang and Oil on the Black Water, never won while the AI
  sailed fleets of seven ships with no room aboard, are won a third and two
  thirds of the time.
- **Never won in this sweep:** the Lamp-Oil Wars (still for people to judge),
  the Company's Line from either side, the Pyramid of Stars, and the Great
  Work at the end of the Iron Century. With three runs a chapter, one run
  more or less moves a chapter by a third, so these are leads, not verdicts.

### Changes

| Chapter | Was | Change | Now |
|---|---|---|---|
| The Polar Gate (Agartha's side) | 0/3, the seat fell once; the Tsardom's side 3/3 by turn 13 | Two towns and three regiments | 3/3 by turn 11 |
| The Bells of Ys | 3/3 by turn 5 | Take three of the Republic's towns (it has three) | 3/3 by turn 35 |
| The Company's Line (Khem's side) | 0/3, Khem fell once | Three towns and 200 gold | 0–1 in 4, no falls |
| The Weighing of the Heart | 0/3, one town left every time | Peace with the Tsardom, 400 gold | 1/3, five towns |
| The Entente | 0/3, Albion fell twice | Two towns and 200 gold | 1/3, no falls |
| La Dame de Fer (the Republic's side) | 1/3, the Republic fell twice | A walled capital and 400 gold | 2/3, no falls |

### Changes after the stronger AI

| Chapter | Change |
|---|---|
| Leased Territory | The Throne starts with two towns (was one) and a third regiment in its opening army |
| Beiyang | Two towns (was one), 300 gold (was 200), an army of two first-rank regiments and one second-rank, and rivals at the easiest difficulty |
| Oil on the Black Water | Three towns (was two), 300 gold (was 200), the same army, and rivals at the easiest difficulty |
| La Dame de Fer (the Republic's side) | Four towns (was three) and three second-rank regiments besides its walls and 400 gold: the besieging AI took it apart |
| The Polar Gate (Agartha's side) | 150 gold to start |
| The Way Home (the Brine Court's side) | Undermere's capital starts without walls |
| Das Große Werk | The Electorate starts with three towns and 300 gold |
