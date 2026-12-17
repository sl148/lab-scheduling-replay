"""Wet-lab scenario as durative PDDL: machines are agents (one job at a time); a carrier "handle" action (3 min) brings a plate to each step. Three
cross-plate dependencies :
  1. shared preparation: a master-mix lot (liquid handler, 20 min) serves up to 4 PCR plates; their 'setup' step needs
     it done. An antibody lot (liquid handler, 15 min) serves up to 4 ELISA plates' 'add antibody' step. Lots are fixed
     per group of plates (plates 1-4 lot 1, ...). No expiry.
  2. balanced spin: the centrifuge spins two PCR plates together (10 min); any two PCR plates can pair.
  3. incubator temperature: each incubator holds one temperature at a time (37 C for cell plates, 25 C for ELISA);
     switching takes 15 min. All incubators start at 37 C.
python3 lab_gen.py OUTDIR n_pcr n_elisa n_cell   (n_pcr even)"""
import json, sys
from pathlib import Path

MACHINES = {'lh': (2, 'liquid handler'), 'cf': (1, 'centrifuge'), 'se': (1, 'plate sealer'), 'tc': (2, 'thermocycler'),
            'inc': (3, 'incubator'), 'wash': (1, 'plate washer'), 'rd': (1, 'plate reader')}
NCARRIER, HANDLE, SWITCH, LOT = 2, 3, 15, 4
# (step, machine kind, minutes, extra) extra: 'mix' / 'ab' = needs that lot; 'pair' = balanced spin; 't37'/'t25' = temperature
RECIPES = {
    'PCR': [('extract', 'lh', 20, None), ('spin', 'cf', 10, 'pair'), ('setup', 'lh', 15, 'mix'), ('seal', 'se', 2, None),
            ('cycle', 'tc', 90, None), ('read', 'rd', 5, None)],
    'ELISA': [('add sample', 'lh', 10, None), ('incubate 1', 'inc', 60, 't25'), ('wash 1', 'wash', 8, None),
              ('add antibody', 'lh', 10, 'ab'), ('incubate 2', 'inc', 45, 't25'), ('wash 2', 'wash', 8, None),
              ('add substrate', 'lh', 10, None), ('develop', 'inc', 20, 't25'), ('read', 'rd', 5, None)],
    'CELL': [('seed cells', 'lh', 15, None), ('incubate overnight', 'inc', 240, 't37'), ('add compound', 'lh', 12, None),
             ('incubate drug', 'inc', 120, 't37'), ('read', 'rd', 5, None)],
}
PREP = {'mix': ('master mix', 20, 'PCR'), 'ab': ('antibody', 15, 'ELISA')}
BASE = ('(at start (prev ?a ?s)) (over all (prev ?a ?s)) (at start (done ?a)) (over all (done ?a)) '
        '(at start (needs ?s ?p)) (over all (needs ?s ?p)) (at start (loaded ?s)) (over all (loaded ?s))')


def build(counts):
    pools = {t: [(f'{t.lower()}{i + 1}', t, i) for i in range(n)] for t, n in counts.items()}
    order = []
    while any(pools.values()):
        for t in counts:
            if pools[t]:
                order.append(pools[t].pop(0))
    kinds = sorted({(k, d, x) for r in RECIPES.values() for _, k, d, x in r}, key=str)
    preds = ('(idle ?x - object) (needs ?s - step ?p - plate) (prev ?a - step ?s - step) (done ?s - step) '
             '(loaded ?s - step) (todo ?s - step) (lot-of ?s - step ?r - lot) (made ?r - lot) (pair-ok ?s1 - step ?s2 - step) '
             '(temp ?m - inc ?t - temperature) (needs-temp ?s - step ?t - temperature) (diff ?a - temperature ?b - temperature) '
             '(prep-dur ?r - lot ?d - dur)' + ''.join(f' (is-{k}{d}{x or ""} ?s - step)' for k, d, x in kinds) +
             ''.join(f' (d{d} ?d - dur)' for d in sorted({v[1] for v in PREP.values()})))
    dom = ['(define (domain wet-lab-v4) (:requirements :strips :typing :durative-actions)',
           ' (:types ' + ' '.join(MACHINES) + ' carrier plate step lot temperature dur - object)',
           f' (:predicates {preds})',
           f' (:durative-action handle :parameters (?c - carrier ?s - step ?a - step ?p - plate) :duration (= ?duration {HANDLE})'
           ' :condition (and (at start (prev ?a ?s)) (over all (prev ?a ?s)) (at start (done ?a)) (over all (done ?a))'
           ' (at start (needs ?s ?p)) (over all (needs ?s ?p)) (at start (idle ?c)))'
           ' :effect (and (at start (not (idle ?c))) (at end (idle ?c)) (at end (loaded ?s))))',
           f' (:durative-action set-temp :parameters (?m - inc ?f - temperature ?t - temperature) :duration (= ?duration {SWITCH})'
           ' :condition (and (at start (temp ?m ?f)) (at start (diff ?f ?t)) (over all (diff ?f ?t)) (at start (idle ?m)))'
           ' :effect (and (at start (not (temp ?m ?f))) (at start (not (idle ?m))) (at end (idle ?m)) (at end (temp ?m ?t))))']
    for d in sorted({v[1] for v in PREP.values()}):
        dom.append(f' (:durative-action prep{d} :parameters (?m - lh ?r - lot ?d - dur) :duration (= ?duration {d})'
                   ' :condition (and (at start (prep-dur ?r ?d)) (over all (prep-dur ?r ?d)) (at start (d' + str(d) + ' ?d))'
                   ' (over all (d' + str(d) + ' ?d)) (at start (idle ?m)))'
                   ' :effect (and (at start (not (idle ?m))) (at end (idle ?m)) (at end (made ?r))))')
    for k, d, x in kinds:
        n = f'{k}{d}'
        isn = f'is-{k}{d}{x or ""}'
        if x == 'pair':
            b1 = BASE.replace('?a', '?a1').replace('?s', '?s1').replace('?p', '?p1')
            b2 = BASE.replace('?a', '?a2').replace('?s', '?s2').replace('?p', '?p2')
            dom.append(f' (:durative-action run2-{n} :parameters (?m - {k} ?s1 - step ?a1 - step ?p1 - plate ?s2 - step ?a2 - step ?p2 - plate)'
                       f' :duration (= ?duration {d}) :condition (and (at start ({isn} ?s1)) (over all ({isn} ?s1)) (at start ({isn} ?s2))'
                       f' (over all ({isn} ?s2)) (at start (pair-ok ?s1 ?s2)) (over all (pair-ok ?s1 ?s2)) {b1} {b2} (at start (todo ?s1)) (at start (todo ?s2)) (at start (idle ?m)))'
                       ' :effect (and (at start (not (todo ?s1))) (at start (not (todo ?s2))) (at start (not (idle ?m))) (at end (idle ?m)) (at end (done ?s1)) (at end (done ?s2))))')
            continue
        par, cond = f'(?m - {k} ?s - step ?a - step ?p - plate', f'(at start ({isn} ?s)) (over all ({isn} ?s)) {BASE}'
        if x in ('mix', 'ab'):
            par += ' ?r - lot'; cond += ' (at start (lot-of ?s ?r)) (over all (lot-of ?s ?r)) (at start (made ?r)) (over all (made ?r))'
        if x in ('t37', 't25'):
            par += ' ?t - temperature'; cond += ' (at start (needs-temp ?s ?t)) (over all (needs-temp ?s ?t)) (at start (temp ?m ?t)) (over all (temp ?m ?t))'
        dom.append(f' (:durative-action run-{n}{"-" + x if x else ""} :parameters {par}) :duration (= ?duration {d})'
                   f' :condition (and {cond} (at start (todo ?s)) (at start (idle ?m))) :effect (and (at start (not (todo ?s))) (at start (not (idle ?m))) (at end (idle ?m)) (at end (done ?s))))')
    dom.append(')')
    mach = [(f'{k}{i + 1}', k) for k, (n, _) in MACHINES.items() for i in range(n)]
    init = ['(done s0)', '(diff t37 t25)', '(diff t25 t37)', '(d20 dur20)', '(d15 dur15)']
    init += [f'(idle {m})' for m, _ in mach] + [f'(temp {m} t37)' for m, k in mach if k == 'inc']
    init += [f'(idle c{i + 1})' for i in range(NCARRIER)]
    steps, goal, jobs, lots, spins = ['s0'], [], [], [], []
    for x, (lname, ld, typ) in PREP.items():
        for g in range((counts[typ] + LOT - 1) // LOT):
            r = f'{x}{g + 1}'; lots.append(dict(lot=r, name=lname, dur=ld, kind='lh')); init.append(f'(prep-dur {r} dur{ld})')
    for pname, typ, idx in order:
        prev, seq = 's0', []
        for j, (sn, k, d, x) in enumerate(RECIPES[typ]):
            sid = f'{pname}-{j + 1}'; steps.append(sid)
            init += [f'(todo {sid})', f'(prev {prev} {sid})', f'(needs {sid} {pname})', f'(is-{k}{d}{x or ""} {sid})']
            e = dict(step=sid, name=sn, kind=k, dur=d, extra=x)
            if x in ('mix', 'ab'):
                e['lot'] = f'{x}{idx // LOT + 1}'; init.append(f'(lot-of {sid} {e["lot"]})')
            if x in ('t37', 't25'):
                init.append(f'(needs-temp {sid} {x})')
            if x == 'pair':
                spins.append(sid)
            prev = sid; seq.append(e)
        goal.append(f'(done {prev})'); jobs.append(dict(plate=pname, type=typ, steps=seq))
    for i, a in enumerate(spins):
        for b in spins[i + 1:]:
            init.append(f'(pair-ok {a} {b})')
    obj = [' '.join(m for m, kk in mach if kk == k) + f' - {k}' for k in MACHINES]
    obj += [' '.join(f'c{i + 1}' for i in range(NCARRIER)) + ' - carrier', ' '.join(p for p, _, _ in order) + ' - plate',
            ' '.join(steps) + ' - step', ' '.join(l['lot'] for l in lots) + ' - lot', 't37 t25 - temperature', 'dur20 dur15 - dur']
    prob = ['(define (problem lab-v4) (:domain wet-lab-v4)', ' (:objects ' + ' '.join(obj) + ')',
            ' (:init ' + ' '.join(init) + ')', ' (:goal (and ' + ' '.join(goal) + '))', ' (:metric minimize (total-time)))']
    spec = dict(machines={k: n for k, (n, _) in MACHINES.items()}, carriers=NCARRIER, handle=HANDLE, switch=SWITCH,
                start_temp='t37', jobs=jobs, lots=lots, labels={k: l for k, (_, l) in MACHINES.items()})
    return '\n'.join(dom), '\n'.join(prob), spec


if __name__ == '__main__':
    out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
    n = [int(v) for v in sys.argv[2:5]]
    assert n[0] % 2 == 0, 'n_pcr must be even (balanced spins)'
    dom, prob, spec = build(dict(zip(RECIPES, n)))
    (out / 'domain.pddl').write_text(dom); (out / 'problem.pddl').write_text(prob); (out / 'spec.json').write_text(json.dumps(spec, indent=1))
    print('plates', sum(n), 'steps', sum(len(j['steps']) for j in spec['jobs']), 'lots', len(spec['lots']))
