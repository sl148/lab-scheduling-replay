"""Check a plan against the lab rules (independent of any planner) and print its makespan.
python3 check_plan.py SPEC.json PLAN   (a PDDL temporal plan, one 't: (action args) [duration]' per line)"""
import json, re, sys
spec = json.load(open(sys.argv[1])); path = sys.argv[2]; EPS = 1e-6
acts = []
if path.endswith('.json'):
    for a in json.load(open(path))['plan']:
        acts.append((float(a['start']), a['action'].lower(), [x.lower() for x in a['arguments']], float(a['duration'])))
else:
    for line in open(path):
        m = re.match(r'\s*([\d.]+):\s*\(([^)]*)\)\s*\[([\d.]+)\]', line)
        if m:
            w = m.group(2).lower().split(); acts.append((float(m.group(1)), w[0], w[1:], float(m.group(3))))
steps = {s['step']: (j, s) for j in spec['jobs'] for s in j['steps']}
prev = {}
for j in spec['jobs']:
    p = 's0'
    for s in j['steps']:
        prev[s['step']] = p; p = s['step']
lots = {l['lot']: l for l in spec['lots']}
errs, busy, run_t, handle_t, made, temps = [], {}, {}, {}, {}, {}
for t, a, g, d in acts:
    busy.setdefault(g[0], []).append((t, t + d, a))
    if a == 'handle':
        handle_t.setdefault(g[1], []).append((t, t + d))
    elif a.startswith('prep'):
        lot = g[1]
        if abs(d - lots[lot]['dur']) > EPS: errs.append(f'prep {lot} wrong duration')
        made[lot] = min(made.get(lot, 1e18), t + d)
    elif a == 'set-temp':
        temps.setdefault(g[0], []).append((t, t + d, g[1], g[2]))
    elif a.startswith('run2-'):
        for s in (g[1], g[4]):
            if steps[s][1]['extra'] != 'pair': errs.append(f'{s} not a paired step')
            run_t.setdefault(s, []).append((t, t + d, g[0], a))
    else:
        run_t.setdefault(g[1], []).append((t, t + d, g[0], a))
        if a.startswith('run-') and steps[g[1]][1]['extra'] in ('mix', 'ab'):
            lot = steps[g[1]][1]['lot']
            if g[4] != lot: errs.append(f'{g[1]} uses lot {g[4]} not {lot}')
for ag, iv in busy.items():
    iv.sort()
    for x, y in zip(iv, iv[1:]):
        if y[0] < x[1] - EPS: errs.append(f'{ag} overlaps at {y[0]}')
def temp_at(m, t0, t1):  # temperature held by incubator m over [t0, t1]
    cur, ok = spec['start_temp'], True
    for a0, a1, f, to in sorted(temps.get(m, [])):
        if a1 <= t0 + EPS: cur = to
        elif a0 < t1 - EPS: return None
    return cur
for s, (j, st) in steps.items():
    if len(run_t.get(s, [])) != 1: errs.append(f'{s} run {len(run_t.get(s, []))} times'); continue
    t0, t1, m, a = run_t[s][0]
    if abs((t1 - t0) - st['dur']) > EPS or not m.startswith(st['kind']): errs.append(f'{s} wrong machine/duration')
    pv = prev[s]; pend = 0.0 if pv == 's0' else run_t[pv][0][1]
    if pend > t0 + EPS: errs.append(f'{s} before {pv}')
    if not any(h0 >= pend - EPS and h1 <= t0 + EPS for h0, h1 in handle_t.get(s, [])): errs.append(f'{s} no handle')
    if st['extra'] in ('mix', 'ab') and made.get(st['lot'], 1e18) > t0 + EPS: errs.append(f'{s} before lot {st["lot"]}')
    if st['extra'] in ('t37', 't25') and temp_at(m, t0, t1) != st['extra']: errs.append(f'{s} wrong temperature on {m}')
mk = max(t + d for t, a, g, d in acts)
print(json.dumps(dict(valid=not errs, makespan=round(mk, 3), actions=len(acts), errors=errs[:5])))
