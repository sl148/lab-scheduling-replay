// Chapter 2's clips: MuJoCo simulation runs of a two-arm cell with lab objects (simulator poses). Times in clip
// seconds; the whole job's steps in simulated seconds.
export default {
 "fail": {
  "src": "media/ch2/fail.mp4",
  "poster": "media/ch2/fail.jpg",
  "dur": 5.42,
  "event": 4.5,
  "speed": 2.4,
  "seed": 63003,
  "exit": "failed"
 },
 "ok": {
  "src": "media/ch2/ok.mp4",
  "poster": "media/ch2/ok.jpg",
  "dur": 4.07,
  "event": 3.32,
  "speed": 2.4,
  "seed": 63004,
  "exit": "hung"
 },
 "grid": {
  "src": "media/ch2/grid.mp4",
  "poster": "media/ch2/grid.jpg",
  "dur": 4.31,
  "speed": 3.0,
  "tiles": [
   {
    "ok": false,
    "at": 3.04,
    "dur": 3.37,
    "seed": 63000,
    "exit": "hung"
   },
   {
    "ok": true,
    "at": 3.17,
    "dur": 3.51,
    "seed": 63012,
    "exit": "hung"
   },
   {
    "ok": false,
    "at": 3.13,
    "dur": 3.47,
    "seed": 63002,
    "exit": "hung"
   },
   {
    "ok": true,
    "at": 3.16,
    "dur": 3.49,
    "seed": 63007,
    "exit": "hung"
   },
   {
    "ok": false,
    "at": 2.85,
    "dur": 3.19,
    "seed": 63005,
    "exit": "hung"
   },
   {
    "ok": true,
    "at": 3.12,
    "dur": 3.45,
    "seed": 63014,
    "exit": "hung"
   },
   {
    "ok": true,
    "at": 3.68,
    "dur": 4.01,
    "seed": 63010,
    "exit": "hung"
   },
   {
    "ok": false,
    "at": 3.97,
    "dur": 4.31,
    "seed": 63008,
    "exit": "hung"
   },
   {
    "ok": true,
    "at": 3.27,
    "dur": 3.6,
    "seed": 63009,
    "exit": "hung"
   }
  ]
 },
 "whole": {
  "src": "media/ch2/whole.mp4",
  "poster": "media/ch2/whole.jpg",
  "dur": 8.73,
  "speed": 6.0,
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
