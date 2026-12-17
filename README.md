# Lab scheduling replay

A simulated wet lab where an automated planner decides which machine does what, and when, replayed in 3D from
recorded schedules. Site: https://sl148.github.io/lab-scheduling-replay/

Plates for three kinds of assay (PCR, ELISA, cell-based) share 11 machines and 2 robot arms on rails. Plates are
linked by shared reagent lots, balanced centrifuge spins (two PCR plates at a time) and incubators that hold one
temperature at a time. Two planners scheduled batches of 6, 12 and 24 plates from the same PDDL description:
our planner (not public) and CP4TP.

| Plates | Steps | Our planner (h) | CP4TP (h) |
|---:|---:|---:|---:|
| 6 | 40 | 6.9 | 25.0 |
| 12 | 80 | 12.4 | 49.4 |
| 24 | 160 | 24.1 | 98.6 |

Hours until every plate is finished. Each planner ran once per batch with 300 s and 16 GiB on the same shared
server. The site replays these recordings; it never runs a planner.

## What is here

- `docs/`: the site (GitHub Pages). `index.html` (the lab), `replay.html` (both schedules in 3D on one clock),
  `schedules.html` (Gantt charts, data, how the plans were checked). three.js and d3 are vendored in
  `docs/vendor/` with their licenses.
- `recorded/lab-N/`: for each batch, the PDDL domain and problem, the lab specification (`spec.json`) and both
  planners' plans (`ours.plan`, `cp4tp.plan`) as PDDL temporal plans.
- `tools/lab_gen.py`: writes the PDDL and `spec.json` for a batch (`python3 tools/lab_gen.py OUT 4 4 4` gives the
  12-plate batch). `tools/check_plan.py`: checks a plan against the lab rules, independent of any planner.
  `tools/export.py`: checks every recorded plan and builds `docs/data/`.

## Checking

`python3 tools/export.py` checks every recorded plan (it stops on any plan that fails) and rebuilds the site data.
The GitHub Action runs it on every push and fails if the committed data differs from the recordings.

The checker's rules: no machine or robot arm does two jobs at once; each plate's steps run once, in recipe order, on
the right kind of machine for the right time; an arm brings the plate to each step after the previous step ends; a
reagent lot is made before a plate uses it; a spin holds two PCR plates; an incubator holds the temperature its
step needs (changing it takes 15 min).

## Limits

- The lab is illustrative: machine counts and step durations are plausible, not taken from a real lab.
- The 3D layout is for looks only. In the model every arm move takes 3 minutes wherever the machines stand, an
  arm's empty ride to its next pick-up takes no time, and nothing keeps the two arms apart (the replay gives each
  arm its own rail).
- One run per planner and batch. CP4TP (aig-upf/temporal-planning, commit 772fbe13; TPSHE iterated with
  LAMA-2011, as `plan.py she --iterated`) found one plan per batch and did not improve it before its memory limit
  (6 plates) or the 300 s limit (12 and 24 plates).

## Run locally

```
cd docs && python3 -m http.server 8000
```

then open http://localhost:8000.
