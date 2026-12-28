# Volleyball Shuffle Tournament: Spec

Status: format decisions confirmed · 2026-12-23

A mobile-friendly website for running one-day volleyball tournaments in which individuals, not fixed teams, compete. Each player has a private page showing their next match and record. Admins configure and run the event from a separate area.

Section 11 records the choices confirmed after the first draft.

## 1. Decisions

| Topic | Decision |
|---|---|
| Size | 17-36 players, typically 2-4 nets |
| Default event | 36 players, 4 nets, 3v3, with 5 / 4 / 3 rounds (about 5 hours 20 minutes) |
| Teams | Reshuffled after every match |
| Ranking | Elo-style rating; everyone starts equal at each tournament |
| Session 1 | Random teams, all courts in sync |
| Session 2 | Rating-balanced teams across all players, all courts in sync |
| Ladder | One skill pool per court, each court running independently |
| Champion | Best ladder record in the top pool, then point differential, then Elo |
| Match | One set to a target score, with a time cap |
| Uneven numbers | Rotating byes |
| Check-in | Players must check in to play; anyone not checked in is kept off court where possible |
| Missing players | If a player is missing when their match is due, they forfeit the spot to a checked-in player |
| Roster changes | Admin can add or remove players between rounds |
| Duration | Admin enters available time; the app suggests match counts |
| Player access | Personal link or QR code, no account |
| Scores | Entered by players in the match; admin can correct |
| Visibility | Players see only their own stats until the tournament ends |
| Admins | Owner plus invited helpers |
| Hosting | Vercel + Supabase |

**Changed from the original idea:** courts were going to run independently throughout. When one court finishes early, though, its only available players are those who just played there and anyone on a bye, so players hardly mix. Sessions 1 and 2 need mixing across courts, so they run in sync. Only the ladder is independent.

### Not in the first version

- Other tournament formats
- Ratings or player profiles that carry over between events
- Native apps, push notifications, SMS
- Payments and public registration
- Organizers other than you and your invited helpers

## 2. Tournament format

### 2.1 Terms

- **Round**: one match on each court in use.
- **Bye**: a player sitting out a round.
- **P**: players available for the round, normally those checked in (section 3.3). **C**: nets. **T**: players per team.

### 2.2 Courts and byes

- Courts used = `min(C, floor(P / 2T))`
- Byes per round = `P - 2T × courts used`

| Players | Nets | Team size | Playing | Byes per round |
|---|---|---|---|---|
| 26 | 3 | 4 | 24 | 2 |
| 36 | 4 | 4 | 32 | 4 |
| 17 | 2 | 4 | 16 | 1 |
| 36 | 2 | 4 | 16 | 20 |

Setup shows this calculation live and warns when more than a third of players would sit out each round, as in the last row. It suggests a larger team size or more nets.

Bye rules for sessions 1 and 2:

1. Players with the fewest byes sit first.
2. Among those, whoever has just waited longest plays first. This works like a queue, so nobody waits more rounds in a row than the numbers force.
3. Remaining choices are random.

Rounds missed before check-in don't count as byes. On check-in, a player is credited with the group's median bye count, so they neither sit out immediately nor get extra playing time.

### 2.3 Match rules

All values are set per tournament. Defaults:

| Setting | Default |
|---|---|
| Target score | 21, win by 2, hard cap 25 |
| Time cap | 20 minutes |
| Changeover | 5 minutes |

When time expires, finish the current rally and the leader wins. If the score is tied, play one more rally. There are no draws.

### 2.4 Session 1: random mix

- Round 1 is random.
- Later rounds minimize repeat teammates first, then repeat opponents. A past opponent can become a teammate straight away.
- Ratings are not used to form teams.
- The whole session is drafted in advance. Check-ins and roster changes update later rounds, as described in section 3.3.

### 2.5 Session 2: balanced mix

- Each round is generated after every score from the previous round is in.
- All checked-in players still mix across all courts.
- Teams in each match have average ratings as close as possible, while still avoiding repeat teammates.

### 2.6 Ladder

**Forming pools.** Checked-in players are ranked by Elo after session 2 and split into one pool per court in use.

- The top pool has exactly `2T` players, so everyone in it plays every match and records compare directly.
- The remaining players are split as evenly as possible across the other pools, with byes rotating inside each pool. Byes from sessions 1 and 2 carry over, so whoever has sat out least sits first.
- With only one court in use, all checked-in players form a single pool.
- Elo ties at a pool boundary are broken by win percentage, then average point differential, then a random draw.
- To qualify for the top pool, a player must have played at least half of the session 1 and 2 rounds. Otherwise a late arrival, still near the starting rating of 1000, could be placed on very little evidence. If too few players qualify, the next highest-rated fill the pool.
- The admin reviews the pools and can move players before starting.

Example: 26 players on 3 nets at 4v4 gives pools of 8, 9 and 9.

**Playing.** Teams reshuffle within the pool after each match. The full set of matches is fixed when the ladder starts, and does not react to ladder results. When a court's score is submitted, its next match appears immediately.

**Minimum length.** The ladder needs at least `ceil(log2(2T))` matches. With fewer, some players in the top pool would be on the same team every time and could not be separated.

| Team size | Minimum ladder matches |
|---|---|
| 2v2 | 2 |
| 3v3 | 3 |
| 4v4 | 3 |
| 6v6 | 4 |

At 4v4 with exactly three matches, teams can be drawn so every player has a different combination of teammates. Exactly one player then goes 3-0. The scheduler must use such a draw.

**Winning.** Everyone starts the ladder at 0-0. Each pool is ranked by:

1. Ladder win percentage, with a forfeited ladder match counting as a loss (in the top pool this is the same as most wins)
2. Average point differential per ladder match
3. Final Elo, including ladder matches
4. Shared placing

Anyone who left for the day is placed after the players who stayed.

The top pool's winner is the champion. Other pools name their own winners. Overall placings list everyone in pool 1, then pool 2, and so on.

### 2.7 Elo rating

Everyone starts at 1000. For a match between teams A and B:

```
teamRating = average rating of the players on the team
expectedA  = 1 / (1 + 10 ^ ((ratingB - ratingA) / 400))
resultA    = 1 for a win, 0 for a loss
margin     = 1 + 0.5 × min(point difference, 10) / 10
change     = K × margin × (resultA - expectedA)
```

Every player on A gains `change`, and every player on B loses the same amount. `K = 32`. The margin factor (1.0 to 1.5) means a decisive win counts for more, but blowouts are capped.

- All matches in a synced round are calculated from the ratings at the start of that round, so score-entry order doesn't matter.
- Players on a bye keep their rating.
- Ratings are always recalculated by replaying all valid matches, so a corrected score is applied consistently.

**Limitation:** a handful of matches gives only a rough individual rating, because teammates affect every result. Section 9 includes a simulation to measure this and tune `K` before the first event.

### 2.8 Planning the day

**Default event:** 36 players, 4 nets, 3v3, with 5 / 4 / 3 rounds. 12 players sit out each round, so everyone plays exactly 6 games before the ladder. Ladder pools are 6, 10, 10 and 10. Over the day, players get 7-9 games and share a court with about 26 different people.

For other setups, the app suggests a plan from the time available.

The admin enters a start time, total time and break time. The default is two 10-minute breaks: half the break time goes before session 2 and half before the ladder. Before play, each round's time is counted from the start time. Once a round has started, expected times follow the actual pace, and each ladder court follows its own. The start time is a time on the venue's clock and can't change after play starts.

```
rounds = floor((total time - breaks) / (time cap + changeover))
ladder = max(minimum ladder matches, floor(rounds / 3))
sessions 1 and 2 share the rest, with any extra round going to session 1
```

At 4v4 with default settings:

| Available time | Rounds | Session 1 / Session 2 / Ladder |
|---|---|---|
| 3 hours | 6 | Too short: at least 7 needed |
| 3 hours, 15-minute cap | 8 | 3 / 2 / 3 |
| 5 hours | 11 | 4 / 4 / 3 |
| 7 hours | 16 | 6 / 5 / 5 |

Each session needs at least two rounds. If the plan doesn't fit, the app suggests a shorter time cap. The admin can override all counts, but not below the ladder minimum. During the event, the admin can drop unplayed session rounds if things run late.

## 3. Running the event

### 3.1 Stages

`Setup → Check-in → Session 1 → Session 2 → Pool review → Ladder → Complete`

Check-in opens before session 1 and stays open for the rest of the event. Session 1 can start once `2T` players have checked in. The app then recalculates courts and byes from who is actually there.

In sessions 1 and 2:

1. The app drafts the round: courts, teams and byes.
2. The admin reviews it, optionally swaps players, and taps **Start round**.
3. If anyone due to play is missing, the app proposes substitutes before starting (section 3.3).
4. Player pages update and the round timer starts.
5. Players submit scores.
6. When all scores are in, ratings update and the next round is drafted.

In the ladder, courts advance on their own. The admin can pause a court or the whole event.

### 3.2 Scores

- Any player in a match can submit its score. They choose the score for "Your team" and "Other team", then confirm.
- The server rejects ties and impossible scores. A result below the target must be marked "time ran out".
- If a second player submits the same score, nothing changes. If the score differs, the first stands and the admin is alerted.
- Players in the match can correct it until the next round starts, or the next match on that court in the ladder. After that, only an admin can.
- An admin can enter, correct or void any score. Voided matches don't count.
- Corrections recalculate ratings, but never change a round already started or pools once the ladder has begun. The admin is told when a correction would have changed the pools.

### 3.3 Check-in and missing players

**Player status**

| Status | Meaning | Scheduled? |
|---|---|---|
| Expected | On the roster, not checked in | Kept off court; given a spot only if there aren't enough checked-in players |
| Checked in | At the venue and ready | Yes |
| Away | Missed a match, or stepped out | No, until they check in again |
| Withdrawn | Done for the day | No |

**Checking in.** Once the admin opens check-in, a player taps **I'm here** on their page. An admin can also check anyone in or undo a check-in, which covers people without a phone or who tapped it from home.

**Drafting a round**

1. Expected players sit out first. Any remaining byes rotate among checked-in players.
2. If checked-in players can't fill the courts, expected players are given the leftover spots, marked "Waiting for Sam".
3. If a waiting player checks in before the round starts, they keep the spot.
4. Other check-ins join the following round, so the teams players have already seen don't keep changing. The admin can redraw the next round to include them sooner.

**When a match is due.** When the admin taps **Start round**, the app lists anyone still not checked in. The admin can also mark a checked-in player as missing. For each one:

1. The missing player forfeits the spot and becomes Away.
2. A checked-in player who is sitting out takes the spot, starting with whoever has the most byes. In session 2, rating balance breaks ties.
3. The admin confirms all substitutions together, or waits longer. Nobody is forfeited automatically.

**If nobody is available to substitute.** This will be common when many people are late: expected players use up the byes first, so the bench may hold nobody who is checked in. The admin can wait, or redraw with fewer courts. For example, with 26 on the roster, 3 nets, 4v4 and 21 checked in, two courts run and 5 checked-in players sit out. The third court returns once 24 have checked in. If fewer than `2T` are checked in, the round waits.

**Effect on results**

- In sessions 1 and 2, a forfeited spot has no effect on the missing player's record or Elo. The match counts normally for the substitute and everyone else.
- In the ladder, a forfeited match counts as a loss in the pool ranking with zero point differential, but doesn't change Elo. Otherwise, a player could protect a perfect record by skipping a match.

**In the ladder.** Only checked-in players are placed in pools. Courts run independently, so missing players are handled per match: the admin or any player in the match reports someone missing, and the admin confirms the substitute.

- Lower pool: a pool member who is sitting out steps in.
- Top pool: nobody is sitting out, so the admin picks a substitute from a lower pool. The substitute can't win the top pool.
- A player who returns resumes at their next scheduled match in the same pool.

**Other roster changes**

| Situation | Behavior |
|---|---|
| Late arrival in sessions 1 or 2 | Starts with a rating of 1000 |
| Late arrival after the ladder starts | Can join a lower pool only |
| Leaves for the day | Marked Withdrawn; results are kept; unstarted rounds are redrafted |
| Leaves a lower pool | That pool's remaining matches are regenerated |
| Leaves the top pool | A substitute plays their remaining matches |
| Injury mid-match | Admin records the current score or voids the match |

A pool with fewer than `2T` available players needs the admin to move someone in or end that pool early.

## 4. Player page

Address: `/p/{token}`. There is nothing to install and no login.

**Before check-in**, the page shows an **I'm here** button and explains that the player is kept off court where possible until they tap it. If a spot is waiting for them, it shows the court and estimated time.

**During the tournament**, in this order:

1. **What to do now**: "Court 2 · playing now", "Court 2 · about 11:20" or "Sitting out this round".
2. **Teammates and opponents** for that match.
3. **Enter score**, only when they are in an active match.
4. **My record**: wins, losses, point differential and current rank.
5. **My matches**: past results and upcoming matches known so far.

In session 2 the next teams can't be known until the current round ends. Until then, the page shows an estimated start time and "Court and team announced when this round finishes". Estimated times adjust to the actual pace.

**After completion**, the page shows full standings, all results, pool winners and the champion.

Until then, players do not see other players' records, the overall standings or any Elo numbers, including their own. This is enforced by the server, not just hidden on the page. Pool assignments will reveal roughly where players stand, which is unavoidable.

## 5. Admin area

Address: `/admin`. Sign-in required.

| Screen | Purpose |
|---|---|
| Tournaments | List, create, duplicate settings from a past event |
| Setup | Players, nets, team size, match rules, time; live preview of byes and rounds |
| Roster | Add players one at a time or paste a list; see and change check-in status; copy or replace a personal link |
| QR sheet | Printable page of names and personal QR codes |
| Live | Main event screen: courts, timer, check-in count, missing players and substitutes, missing scores, alerts, next draft, start round |
| Standings | Live ratings and records; pool review before the ladder |
| Matches | All results, corrections and voids, with change history |
| Helpers | Invite by email address or remove; owner only |

The Live screen must work well on a phone. Helpers can do everything except delete the tournament or manage other helpers.

If an admin is also playing, they can see standings that other players can't. This is accepted.

## 6. Architecture

```
Player phone ─┐
              ├─ HTTPS ─> Next.js on Vercel ─> Supabase Postgres
Admin phone ──┘                │
      ▲                        └─ "something changed" signal
      └──────── Supabase Realtime ◄──┘
```

- **Next.js + TypeScript** for pages and server logic.
- **Supabase Postgres** for data, **Supabase Auth** for admin login, **Supabase Realtime** for live updates.
- **Tournament engine**: a separate TypeScript module with no database or web code. It takes the tournament state and returns the next round, pools or ratings. This makes it easy to test and simulate.

### 6.1 Why this hosting works

Vercel suits the website, but it doesn't provide the long-lived connections live updates need, so Supabase handles those. At this size, there are no background workers or separate servers to run.

### 6.2 Live updates

The Realtime message contains no tournament data, only a signal that something changed. Pages then ask the server for whatever that viewer may see. This prevents standings leaking through the live channel. Pages also refresh by themselves and when reopened, in case a signal is missed.

For now, admin and player pages refresh every 10 seconds while they are on screen, without Realtime. Add Realtime if that proves too slow at an event.

### 6.3 Generating rounds

Schedules are found by trying many random arrangements, improving each with player swaps, and keeping the lowest-penalty result. Repeat teammates carry the largest penalty, then repeat opponents. A past opponent becoming a teammate, or the reverse, is fine. In session 2, uneven team ratings are also penalized. The random seed is saved so any draw can be reproduced.

### 6.4 Adding formats later

Each tournament stores a `format` name and its settings. The engine exposes a small interface: validate settings, draft the next matches, calculate standings, and check whether a stage is complete. Only the shuffle format is built now. The interface should be revisited when a real second format exists.

## 7. Data model

| Table | Main fields |
|---|---|
| `tournaments` | name, date, format, state, version |
| `tournament_admins` | tournament, email, role (owner or helper) |
| `activity` | tournament, time, who, summary, command |

`state` is one JSON document holding the settings, roster with each player's link token, rounds, scores, forfeits and pools. A tournament is small and every rule needs most of it at once, so one document is simpler than a dozen tables and can't end up half-updated. Records and ratings are always calculated from the scores, never stored.

Every action is a named command, such as `startRound` or `score`, applied by one tested module. A save only succeeds if `version` hasn't moved on; otherwise the command is applied again to the newer state. The saved change and its line in `activity` are written together.

## 8. Security, privacy and reliability

**Access**

- Player tokens are random and at least 128 bits. An admin can replace a leaked link.
- Player pages are excluded from search engines and don't send their address to other sites.
- A link permits viewing that player's page, checking in and scoring their matches, nothing else. Reporting a missing player from the player page isn't built yet; an admin does it on the Live screen.
- Browsers never query the database directly. Row-level security denies all direct access as a second safeguard.
- Link tokens are too long to guess. Score and link endpoints are not rate limited yet.
- Admins sign in with Google and must be on the tournament's invite list. Only the addresses in the `ADMIN_EMAILS` setting can create tournaments. Email sign-in would need a separate mail service, because Supabase's built-in one sends only to project team members, at 2 messages per hour.

**Privacy.** Only a display name is stored for players. No phone numbers or email addresses are collected. Suggest first name and last initial.

**Weak venue signal.** Score submissions are retried and are safe to repeat. The page keeps showing the last known match with the time it is from. The admin can export the roster, schedule and results as CSV at any time, and print the current round for running on paper.

**Hosting plans** (checked 2026-12-23)

| | Free | Supabase Pro, from $25/month |
|---|---|---|
| Pauses after a week without activity | Yes | No |
| Backups | None | Daily, kept 7 days |
| Live connections | 200 | 500 |

The free connection limit is enough for 36 players and admins. Develop on the free plan, then use Supabase Pro for the month of a real event so that it isn't paused beforehand. Daily backups won't cover mistakes made during the day, so CSV exports still matter.

Vercel's free Hobby plan has ample capacity. If you charge entry fees, check whether its terms allow that; I couldn't confirm the current rule.

## 9. Testing

**Engine tests** across all sizes from 17 to 36 players, 2-4 nets and 2v2 to 6v6:

- No player is in two matches at once.
- Team sizes are always equal.
- With everyone checked in and no roster changes, games played differ by at most one across sessions 1 and 2, and nobody waits longer than `ceil(P / players on court) - 1` rounds in a row.
- No round starts with a player who isn't checked in.
- An expected player is never drafted into a spot while a checked-in player sits out.
- A substitute is always checked in and not already playing.
- The same seed always produces the same round.
- No two top-pool players share a team in every ladder match.
- A three-match 4v4 top pool always produces exactly one 3-0 player.
- Correcting a score gives the same ratings as entering it correctly at first.

**Simulation.** Give simulated players hidden skill levels, run thousands of tournaments, and measure how often the strongest players reach the top pool. The first run (2,000 events per setup) found no meaningful difference between `K` values from 16 to 128, or between Elo and win percentage. Decision: keep Elo with `K = 32`.

**App tests**

- A full tournament, including late check-ins, a no-show, a substitution with and without a bench, a dropout, score conflict and correction.
- A check that no player response contains other players' standings before completion.
- A rehearsal with several real phones on mobile data before the first event.

## 10. Build order

1. **Engine and simulation**: scheduling, check-in status, substitutions, byes, ratings, pools. Settles the riskiest format questions before any screens exist.
2. **Admin basics**: sign-in, setup, roster, check-in, substitutions, starting rounds, entering scores. You could run an event alone from this point.
3. **Player pages**: personal links, QR sheet, self check-in, score entry, live updates.
4. **Ladder and results**: pool review, independent courts, final standings.
5. **Event readiness**: roster edge cases, exports, printing, weak-signal handling, rehearsal.

**Ready for a real event when** a rehearsal finishes all three stages without direct database edits, every player can find their next match from their link, and a no-show, a dropout and a score correction are all handled from the admin's phone.

**Possible later additions:** a courtside display of assignments, push alerts, ratings across events, more formats.

## 11. Confirmed choices

| Question | Decision |
|---|---|
| Gender or position rules | None; anyone can be on any team |
| Top pool size | Exactly two teams, so nobody sits out and records are comparable |
| Forfeits | No effect on record or Elo in sessions 1 and 2; a loss in the ladder |
| Late arrivals and the top pool | Must have played at least half of the session 1 and 2 rounds |
| Players' own Elo | Hidden until the end; they see rank and record |
| Match defaults | To 21, win by 2, cap at 25, 20-minute limit |
| Admin sign-in | Google |
| Check-in | Players tap **I'm here** on their own page; admins can undo it |
