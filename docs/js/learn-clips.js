// Chapter 2's clips: MuJoCo simulation runs of a two-arm cell with lab objects (simulator poses). Times in clip
// seconds; the whole job's steps in simulated seconds.
export default {
 "fail": {
  "src": "media/ch2/fail.mp4",
  "poster": "media/ch2/fail.jpg",
  "dur": 4.06,
  "event": 3.38,
  "speed": 3.2,
  "seed": 63003,
  "exit": "failed"
 },
 "ok": {
  "src": "media/ch2/ok.mp4",
  "poster": "media/ch2/ok.jpg",
  "dur": 3.05,
  "event": 2.49,
  "speed": 3.2,
  "seed": 63004,
  "exit": "hung"
 },
 "grid": {
  "src": "media/ch2/grid.mp4",
  "poster": "media/ch2/grid.jpg",
  "dur": 3.23,
  "speed": 4.0,
  "tiles": [
   {
    "ok": false,
    "at": 2.28,
    "dur": 2.53,
    "seed": 63000,
    "exit": "hung"
   },
   {
    "ok": true,
    "at": 2.38,
    "dur": 2.63,
    "seed": 63012,
    "exit": "hung"
   },
   {
    "ok": false,
    "at": 2.35,
    "dur": 2.6,
    "seed": 63002,
    "exit": "hung"
   },
   {
    "ok": true,
    "at": 2.37,
    "dur": 2.62,
    "seed": 63007,
    "exit": "hung"
   },
   {
    "ok": false,
    "at": 2.14,
    "dur": 2.39,
    "seed": 63005,
    "exit": "hung"
   },
   {
    "ok": true,
    "at": 2.34,
    "dur": 2.59,
    "seed": 63014,
    "exit": "hung"
   },
   {
    "ok": true,
    "at": 2.76,
    "dur": 3.01,
    "seed": 63010,
    "exit": "hung"
   },
   {
    "ok": false,
    "at": 2.98,
    "dur": 3.23,
    "seed": 63008,
    "exit": "hung"
   },
   {
    "ok": true,
    "at": 2.45,
    "dur": 2.7,
    "seed": 63009,
    "exit": "hung"
   }
  ]
 },
 "whole": {
  "src": "media/ch2/whole.mp4",
  "poster": "media/ch2/whole.jpg",
  "dur": 4.37,
  "speed": 12.0,
  "span": 52.4,
  "placed": 6,
  "total": 6,
  "seed": 63012,
  "steps": [
   {
    "arm": 1,
    "kind": "pick",
    "name": "pick_pose",
    "t0": 0.5,
    "t1": 4.92,
    "ok": true
   },
   {
    "arm": 0,
    "kind": "pick",
    "name": "pick_pose",
    "t0": 0.5,
    "t1": 6.36,
    "ok": true
   },
   {
    "arm": 0,
    "kind": "place",
    "name": "place_in",
    "t0": 6.36,
    "t1": 10.16,
    "ok": true
   },
   {
    "arm": 0,
    "kind": "pick",
    "name": "pick_pose",
    "t0": 10.16,
    "t1": 16.0,
    "ok": true
   },
   {
    "arm": 1,
    "kind": "place",
    "name": "insert",
    "t0": 4.92,
    "t1": 20.2,
    "ok": true
   },
   {
    "arm": 1,
    "kind": "pick",
    "name": "pick_pose",
    "t0": 20.2,
    "t1": 24.52,
    "ok": true
   },
   {
    "arm": 1,
    "kind": "hang",
    "name": "hang",
    "t0": 24.52,
    "t1": 29.44,
    "ok": true
   },
   {
    "arm": 0,
    "kind": "place",
    "name": "place_in",
    "t0": 16.04,
    "t1": 29.68,
    "ok": false
   },
   {
    "arm": 0,
    "kind": "pick",
    "name": "pick_pose",
    "t0": 29.68,
    "t1": 33.6,
    "ok": true
   },
   {
    "arm": 1,
    "kind": "pick",
    "name": "pick_pose",
    "t0": 29.44,
    "t1": 36.84,
    "ok": true
   },
   {
    "arm": 0,
    "kind": "place",
    "name": "place_in",
    "t0": 33.6,
    "t1": 37.15,
    "ok": true
   },
   {
    "arm": 0,
    "kind": "pick",
    "name": "pick_pose",
    "t0": 37.16,
    "t1": 40.6,
    "ok": true
   },
   {
    "arm": 0,
    "kind": "place",
    "name": "place_in",
    "t0": 40.64,
    "t1": 45.2,
    "ok": true
   },
   {
    "arm": 1,
    "kind": "place",
    "name": "insert",
    "t0": 36.84,
    "t1": 51.42,
    "ok": true
   }
  ]
 }
};
