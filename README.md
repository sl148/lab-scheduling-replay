# Lab scheduling replay

A simulated wet lab where an automated planner decides which machine does what, and when, replayed in 3D from
recorded schedules. Site: https://sl148.github.io/lab-scheduling-replay/

Plates for three kinds of assay (PCR, ELISA, cell-based) share 11 machines and 2 robot arms on rails. Plates are
linked by shared reagent lots, balanced centrifuge spins (two PCR plates at a time) and incubators that hold one
temperature at a time. Six planners scheduled batches of 6, 12 and 24 plates from the same PDDL description: our
planner (not public), OPTIC, TFD, CP4TP, Aries and ScheduleStream.

| Plates | Steps | Our planner (h) | OPTIC (h) | TFD (h) | CP4TP (h) |
|---:|---:|---:|---:|---:|---:|
| 6 | 40 | 6.9 | 7.2 | 12.7 | 25.0 |
| 12 | 80 | 12.4 | 13.3 | 24.7 | 49.4 |
| 24 | 160 | 24.1 | 24.4 | 48.7 | 98.6 |

Hours until every plate is finished. Each planner ran once per batch with 300 s and 16 GiB on the same shared
server. Aries and ScheduleStream found no schedule for any batch. The site replays these recordings; it never runs
a planner.

## What is here

- `docs/`: the site (GitHub Pages). `index.html` (results, the front page: planning time, both schedules
  in 3D on one clock, and their Gantt charts; `replay.html` forwards there), `lab.html` (the lab), `schedules.html` (method, all batch sizes, how the plans were
  checked). three.js and d3 are vendored in `docs/vendor/` with their licenses.
- `docs/media/ch2/`: chapter 2's clips, MuJoCo simulation runs of a two-arm cell with lab objects (a failed and a
  successful pipette hang, nine varied scenes, one whole job); `docs/js/learn-clips.js` gives their lengths, outcomes
  and the whole job's steps. The skill rewrite between the clips is drawn, not recorded.
- `recorded/lab-N/`: for each batch, the PDDL domain and problem, the lab specification (`spec.json`), each
  planner's best plan (`ours.plan`, `optic.plan`, `tfd.plan`, `cp4tp.plan`) as a PDDL temporal plan, and
  `runs.json`: when each planner found each schedule (seconds since its start, makespan in minutes) and when and why
  it stopped.
- `tools/lab_gen.py`: writes the PDDL and `spec.json` for a batch (`python3 tools/lab_gen.py OUT 4 4 4` gives the
  12-plate batch). `tools/check_plan.py`: checks a plan against the lab rules, independent of any planner.
  `tools/export.py`: checks every recorded plan and builds `docs/data/`.

## Checking

`python3 tools/export.py` checks every recorded plan (it stops on any plan that fails, or whose makespan differs
from `runs.json`) and rebuilds the site data. The GitHub Action runs it on every push and fails if the committed
data differs from the recordings.

The checker's rules: no machine or robot arm does two jobs at once; each plate's steps run once, in recipe order, on
the right kind of machine for the right time; an arm brings the plate to each step after the previous step ends; a
reagent lot is made before a plate uses it; a spin holds two PCR plates; an incubator holds the temperature its
step needs (changing it takes 15 min).

## Limits

- The lab is illustrative: machine counts and step durations are plausible, not taken from a real lab. Its three
  incubators hold one plate each and do most of the work, so no schedule can be much shorter than about
  6.8 / 10.8 / 21.6 hours (6 / 12 / 24 plates). Our planner's schedules are within 2-15% of
  that and OPTIC's within 7-23%.
- The 3D layout is for looks only. In the model every arm move takes 3 minutes wherever the machines stand, an
  arm's empty ride to its next pick-up takes no time, and nothing keeps the two arms apart (the replay gives each
  arm its own rail).
- One run per planner and batch, each with its standard settings: OPTIC (64-bit build), TFD (search options
  `ayYen G t`), CP4TP (aig-upf/temporal-planning, commit 772fbe13; TPSHE iterated with LAMA-2011), Aries
  (up-aries 0.5.0), ScheduleStream (commit 1694fc42, library-default search). Times are wall-clock seconds since
  each planner's start; TFD's and CP4TP's are when their plan files appeared, about 0.01 s accurate.
- Our planner's intermediate schedules are not recorded, only its best; `runs.json` gives the makespans it reported
  for them.

## Run locally

```
cd docs && python3 -m http.server 8000
```

then open http://localhost:8000.
