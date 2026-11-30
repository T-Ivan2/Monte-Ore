import { describe, it, expect } from 'vitest';
import { buildBackup, parseBackup, planRestore } from '../src/backup.js';

const projects = [{ id: 'inpeco', name: 'Inpeco', color: 'c2', archived_at: null, created_at: '2026-01-01' }, { id: 'acme', name: 'Acme', color: 'c4', archived_at: '2026-10-01', created_at: '2026-02-01' }];
const tasks = [{ who: 'inpeco', code: 'T1', done_at: null, created_at: 'x', hours: 8, title: 'Analisi requisiti', functional: 'Mario Rossi', estimate: 40 }, { who: 'acme', code: 'A1', done_at: '2026-10-01', created_at: 'y', hours: 2, title: null }];
const places = [{ day: '2026-11-05', kind: 'trasferta', place: 'Bologna', client: 'Inpeco' }, { day: '2026-11-04', kind: 'torino' }];
const offices = [{ id: 'torino', name: 'Ufficio Torino', short: 'TO', archived_at: null, created_at: '2026-01-01' }, { id: 'ivrea', name: 'Sede Ivrea', short: 'IV', archived_at: '2026-10-01', created_at: '2026-02-01' }];
const e = (id, day, who, hours, code = null) => ({ id, day, who, hours, code, description: '', created_at: 'z', user_id: 'u' });
const entries = [e('2', '2026-11-04', 'inpeco', 8, 'T1'), e('1', '2026-10-01', 'acme', 2, 'A1'), e('3', '2026-11-05', 'ferie', 8)];
const settings = { times: ['13:00'], dayHours: [8, 8, 8, 8, 4] };
const file = () => JSON.stringify(buildBackup({ entries, projects, tasks, settings, places, offices }, new Date('2026-11-05T10:00:00Z')));

describe('backup', () => {
  it('contiene tutto, in ordine e senza dati interni', () => {
    const b = JSON.parse(file());
    expect(b).toMatchObject({ app: 'monte-ore', version: 1, exported_at: '2026-11-05T10:00:00.000Z', settings: { times: ['13:00'], day_hours: [8, 8, 8, 8, 4] } });
    expect(b.entries.map(x => x.id)).toEqual(['1', '2', '3']);
    expect(b.entries[0]).toEqual({ id: '1', day: '2026-10-01', who: 'acme', hours: 2, code: 'A1', description: '', created_at: 'z' });
    expect(b.tasks[0]).toEqual({ who: 'inpeco', code: 'T1', title: 'Analisi requisiti', functional: 'Mario Rossi', estimate: 40, done_at: null, created_at: 'x' });
    expect(b.tasks[1]).toMatchObject({ functional: null, estimate: null });
    expect(b.places).toEqual([{ day: '2026-11-04', kind: 'torino', place: null, client: null }, { day: '2026-11-05', kind: 'trasferta', place: 'Bologna', client: 'Inpeco' }]);
    expect(b.offices.map(o => [o.id, o.short, o.archived_at])).toEqual([['torino', 'TO', null], ['ivrea', 'IV', '2026-10-01']]);
  });
  it('rifiuta file che non sono backup', () => {
    expect(() => parseBackup('ciao')).toThrow(/JSON valido/);
    expect(() => parseBackup('{"entries": []}')).toThrow(/non è un backup/);
    expect(() => parseBackup(JSON.stringify({ ...JSON.parse(file()), version: 99 }))).toThrow(/più recente/);
  });
  it('una sede non valida si scarta, quelle già presenti non si toccano', () => {
    const b = JSON.parse(file());
    b.places.push({ day: '2026-11-06', kind: 'trasferta', place: '' }, { day: 'ieri', kind: 'torino' }, { day: '2026-11-07', kind: 'Luna!' }, { day: '2026-11-08', kind: 'luna' });
    const parsed = parseBackup(JSON.stringify(b));
    expect(parsed.places).toHaveLength(3);
    // "luna" non è un ufficio né nel backup né nell'account: la sede non si ripristina.
    const plan = planRestore(parsed, { entries: [], projects: [], tasks: [], places: [{ day: '2026-11-04', kind: 'milano' }] });
    expect(plan.places.map(p => p.day)).toEqual(['2026-11-05']);
    // Un backup di prima delle sedi si legge senza errori.
    delete b.places;
    expect(parseBackup(JSON.stringify(b)).places).toEqual([]);
  });
  it('un titolo non valido si perde senza scartare la task', () => {
    const b = JSON.parse(file());
    b.tasks[0].title = 'x'.repeat(81);
    b.tasks[1].title = '  Piano   di  test ';
    const parsed = parseBackup(JSON.stringify(b));
    expect(parsed.tasks.map(t => t.title)).toEqual([null, 'Piano di test']);
  });
  it('salta le voci e i progetti non validi', () => {
    const b = JSON.parse(file());
    b.entries.push(
      { id: 'x1', day: '2026-11-06', who: 'inpeco', hours: 7.3, code: 'T1' },
      { id: 'x2', day: '6/11/2026', who: 'inpeco', hours: 1, code: 'T1' },
      { id: 'x3', day: '2026-11-06', who: 'ferie', hours: 8, code: 'T1' },
      { id: 'x4', day: '2026-11-06', who: 'inpeco', hours: 1, code: 'minuscolo' },
      { day: '2026-11-06', who: 'ferie', hours: 8 }
    );
    b.projects.push({ id: 'ferie', name: 'Ferie', color: 'c1' }, { id: 'ok', name: 'Ok', color: 'rosso' });
    const parsed = parseBackup(JSON.stringify(b));
    expect(parsed.entries).toHaveLength(3);
    expect(parsed.invalid).toBe(5);
    expect(parsed.projects.map(p => p.id)).toEqual(['inpeco', 'acme']);
  });
});

describe('ripristino', () => {
  const backup = () => parseBackup(file());
  it('su un account vuoto ricrea tutto, con le task terminate', () => {
    const plan = planRestore(backup(), { entries: [], projects: [], tasks: [] });
    expect(plan.projects).toEqual([{ id: 'inpeco', name: 'Inpeco', color: 'c2', archived_at: null }, { id: 'acme', name: 'Acme', color: 'c4', archived_at: '2026-10-01' }]);
    expect(plan.entries.map(x => x.id)).toEqual(['1', '2', '3']);
    expect(plan.entries[0]).toEqual({ id: '1', day: '2026-10-01', who: 'acme', hours: 2, code: 'A1', description: '' });
    expect(plan.doneTasks).toEqual([{ who: 'acme', code: 'A1' }]);
    expect(plan.details).toEqual([{ who: 'inpeco', code: 'T1', patch: { title: 'Analisi requisiti', functional: 'Mario Rossi', estimate: 40 } }]);
    expect(plan.places.map(p => p.day)).toEqual(['2026-11-04', '2026-11-05']);
    expect(plan.offices).toEqual([{ id: 'torino', name: 'Ufficio Torino', short: 'TO', archived_at: null }, { id: 'ivrea', name: 'Sede Ivrea', short: 'IV', archived_at: '2026-10-01' }]);
    expect(plan).toMatchObject({ present: 0, skipped: 0 });
  });
  it('ripristinare due volte non aggiunge nulla', () => {
    const plan = planRestore(backup(), { entries, projects, tasks, places, offices });
    expect(plan).toEqual({ projects: [], offices: [], entries: [], doneTasks: [], details: [], places: [], present: 3, skipped: 0 });
  });
  it('non cambia i dati esistenti e rinomina i progetti con lo stesso nome', () => {
    const current = { entries: [e('9', '2026-11-04', 'mio', 1, 'M1')], projects: [{ id: 'mio', name: 'inpeco', color: 'c1' }], tasks: [{ who: 'acme', code: 'A1', done_at: null }] };
    const plan = planRestore(backup(), current);
    expect(plan.projects.map(p => [p.id, p.name])).toEqual([['inpeco', 'Inpeco (backup)'], ['acme', 'Acme']]);
    // La task A1 esiste già aperta: il ripristino non la chiude e non le cambia i dettagli.
    expect(plan.doneTasks).toEqual([]);
    expect(plan.details.map(d => d.code)).toEqual(['T1']);
  });
  it('rinomina gli uffici con lo stesso nome e porta Torino e Milano dai backup di prima', () => {
    const plan = planRestore(backup(), { entries: [], projects: [], tasks: [], offices: [{ id: 'to', name: 'ufficio torino', short: 'TO' }] });
    expect(plan.offices.map(o => [o.id, o.name])).toEqual([['torino', 'Ufficio Torino (backup)'], ['ivrea', 'Sede Ivrea']]);
    const old = JSON.parse(file());
    delete old.offices;
    const legacy = parseBackup(JSON.stringify(old));
    expect(legacy.offices.map(o => o.id)).toEqual(['torino']);
    expect(planRestore(legacy, { entries: [], projects: [], tasks: [], offices: [] }).places.map(p => p.day)).toEqual(['2026-11-04', '2026-11-05']);
  });
  it('salta le voci di progetti che non esistono da nessuna parte', () => {
    const b = JSON.parse(file());
    b.entries.push({ id: '4', day: '2026-11-06', who: 'sparito', hours: 2, code: 'S1', description: '' });
    const plan = planRestore(parseBackup(JSON.stringify(b)), { entries: [], projects: [], tasks: [] });
    expect(plan.entries.map(x => x.id)).toEqual(['1', '2', '3']);
    expect(plan.skipped).toBe(1);
  });
});
