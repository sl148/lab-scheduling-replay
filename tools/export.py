"""Build the site's data files from the recorded plans.

    python3 tools/export.py            (from the repository root)

For every recorded/lab-N/ it checks each plan with tools/check_plan.py (and stops if one fails), then writes
docs/data/lab-N.json: the lab (machines, plates, recipes, reagent lots), each planner's run (recorded/lab-N/runs.json:
when it found each schedule and why it stopped) and, per planner with a schedule, the makespan and every
busy interval of every machine and robot arm (a 'carrier' in the PDDL model). A move records where the plate comes from (the machine of
its previous step, or the plate store) and where it goes (the machine of its next step).
"""
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LABEL = {'lh': 'Liquid handler', 'cf': 'Centrifuge', 'se': 'Plate sealer', 'tc': 'Thermocycler', 'inc': 'Incubator',
         'wash': 'Plate washer', 'rd': 'Plate reader', 'c': 'Robot arm'}
PLANNERS = {'ours': 'Our planner', 'optic': 'OPTIC', 'tfd': 'TFD', 'cp4tp': 'CP4TP'}
NO_PLAN = {'aries': 'Aries', 'schedulestream': 'ScheduleStream'}
TEMP = {'t37': 37, 't25': 25}


def load(path):
    acts = []
    for line in path.read_text().splitlines():
        m = re.match(r'\s*([\d.]+):\s*\(([^)]*)\)\s*\[([\d.]+)\]', line)
        if m:
            w = m.group(2).lower().split()
            acts.append((float(m.group(1)), w[0], w[1:], float(m.group(3))))
    return acts


def label(m):
    k = re.match(r'[a-z]+', m).group(0)
    return f'{LABEL[k]} {m[len(k):]}'


def export(lab):
    spec = json.loads((lab / 'spec.json').read_text())
    step = {s['step']: (j['plate'], s) for j in spec['jobs'] for s in j['steps']}
    prev = {}
    for j in spec['jobs']:
        p = 's0'
        for s in j['steps']:
            prev[s['step']] = p
            p = s['step']
    machines = [dict(id=f'{k}{i + 1}', kind=k, label=f'{LABEL[k]} {i + 1}') for k, n in spec['machines'].items() for i in range(n)]
    carriers = [dict(id=f'c{i + 1}', kind='c', label=f'Robot arm {i + 1}') for i in range(spec['carriers'])]
    runs = json.loads((lab / 'runs.json').read_text())
    assert set(runs) == set(PLANNERS) | set(NO_PLAN), sorted(runs)
    plans = {}
    for key, name in PLANNERS.items():
        path = lab / f'{key}.plan'
        res = json.loads(subprocess.run([sys.executable, str(ROOT / 'tools' / 'check_plan.py'), str(lab / 'spec.json'), str(path)],
                                        capture_output=True, text=True, check=True).stdout)
        if not res['valid']:
            raise SystemExit(f'{path}: fails the lab rules: {res["errors"]}')
        acts = load(path)
        where = {}                                   # step -> machine that ran it
        for t, a, g, d in acts:
            if a.startswith('run2-'):
                where[g[1]] = where[g[4]] = g[0]
            elif a.startswith('run-'):
                where[g[1]] = g[0]
        out = []
        for t, a, g, d in sorted(acts, key=lambda x: (x[0], x[1])):
            iv = dict(agent=g[0], start=round(t, 3), end=round(t + d, 3))
            if a == 'handle':
                s = g[1]
                iv.update(kind='move', plate=g[3], step=s, what='carry to ' + step[s][1]['name'],
                          src='store' if prev[s] == 's0' else where[prev[s]], dst=where[s])
            elif a.startswith('run2-'):
                iv.update(kind='step', plates=[g[3], g[6]], steps=[g[1], g[4]], what='balanced spin (2 plates)')
            elif a.startswith('run-'):
                iv.update(kind='step', plate=g[3], step=g[1], what=step[g[1]][1]['name'])
            elif a.startswith('prep'):
                lot = next(l for l in spec['lots'] if l['lot'] == g[1])
                iv.update(kind='prep', lot=g[1], what=f'prepare {lot["name"]} ({g[1]})')
            elif a == 'set-temp':
                iv.update(kind='temp', temp_from=TEMP[g[1]], temp_to=TEMP[g[2]], what=f'change to {TEMP[g[2]]} °C')
            else:
                raise SystemExit(f'{path}: unknown action {a}')
            out.append(iv)
        if abs(runs[key]['plans'][-1][1] - res['makespan']) > 1e-3:
            raise SystemExit(f'{path}: makespan {res["makespan"]} differs from runs.json {runs[key]["plans"][-1][1]}')
        plans[key] = dict(label=name, makespan=round(res['makespan'], 3), checked=True, intervals=out)
    data = dict(plates=len(spec['jobs']), steps=sum(len(j['steps']) for j in spec['jobs']), machines=machines,
                carriers=carriers, start_temp=TEMP[spec['start_temp']], move_minutes=spec['handle'],
                switch_minutes=spec['switch'],
                jobs=[dict(plate=j['plate'], type=j['type'],
                           steps=[dict(step=s['step'], name=s['name'], kind=s['kind'], minutes=s['dur'], lot=s.get('lot'),
                                       temp=TEMP.get(s['extra']), paired=s['extra'] == 'pair') for s in j['steps']])
                      for j in spec['jobs']],
                lots=[dict(lot=l['lot'], name=l['name'], minutes=l['dur']) for l in spec['lots']], plans=plans,
                runs={k: dict(label={**PLANNERS, **NO_PLAN}[k], **runs[k]) for k in [*PLANNERS, *NO_PLAN]})
    return data


def main():
    out = ROOT / 'docs' / 'data'
    out.mkdir(parents=True, exist_ok=True)
    index = []
    for lab in sorted((ROOT / 'recorded').glob('lab-*'), key=lambda p: int(p.name.split('-')[1])):
        data = export(lab)
        (out / f'{lab.name}.json').write_text(json.dumps(data, separators=(',', ':')) + '\n')
        index.append(dict(id=lab.name, plates=data['plates'], steps=data['steps'],
                          makespan={k: v['makespan'] for k, v in data['plans'].items()}, runs=data['runs']))
        print(lab.name, {k: v['makespan'] for k, v in data['plans'].items()})
    (out / 'index.json').write_text(json.dumps(index, indent=1) + '\n')


if __name__ == '__main__':
    main()
