import { readFileSync, readdirSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { holidayName, monthDays, monday, validateEntry, romeNow, dueTimes, fmt, targetFor, validDayHours, dayLength, slugify, validateProject, colorVar, normalizeTitle, taskLabel,
  validateTaskDetails, estimateProgress, validatePlace, placeText, placeChoices, placeInfo, officeShort, validateOffice, DEFAULT_OFFICES } from '../src/logic.js';
import { buildSheets } from '../src/export.js';
import { runReminders } from '../netlify/lib/reminders.mjs';

describe('calendario', () => {
  it('riconosce le festività', () => {
    expect(holidayName('2026-12-08')).toBe('Immacolata');
    expect(holidayName('2027-03-29')).toBe('Pasquetta');
    expect(holidayName('2026-04-06')).toBe('Pasquetta');
    expect(holidayName('2027-10-04')).toBe('San Francesco');
    expect(holidayName('2025-10-04')).toBeNull();
    expect(holidayName('2026-11-04')).toBeNull();
  });
  it('conta i giorni e le ore previste del mese', () => {
    const due = (ym, h) => monthDays(ym).reduce((s, d) => s + targetFor(d, h), 0);
    expect(monthDays('2026-11')).toHaveLength(30);
    expect(due('2026-11')).toBe(168);
    expect(due('2026-10')).toBe(176);
    expect(due('2026-11', [8, 8, 8, 8, 4])).toBe(152);
    expect(monday('2026-11-08')).toBe('2026-11-02');
  });
  it('non prevede ore nel weekend, nei festivi e nei giorni a zero', () => {
    expect(targetFor('2026-11-04')).toBe(8);
    expect(targetFor('2026-11-07')).toBe(0);
    expect(targetFor('2026-12-08')).toBe(0);
    expect(targetFor('2026-11-06', [8, 8, 8, 8, 0])).toBe(0);
    expect(targetFor('2026-11-06', [8, 8, 8, 8, 6.5])).toBe(6.5);
  });
  it('controlla le ore previste e calcola la giornata media', () => {
    expect(validDayHours([8, 8, 8, 8, 4])).toBe(true);
    expect(validDayHours([8, 8, 8, 8])).toBe(false);
    expect(validDayHours([8, 8, 8, 8, 7.3])).toBe(false);
    expect(validDayHours([8, 8, 8, 8, 25])).toBe(false);
    expect(dayLength([6, 6, 6, 6, 0])).toBe(6);
    expect(dayLength([0, 0, 0, 0, 0])).toBe(8);
  });
});

describe('progetti', () => {
  const list = [{ id: 'shueco', name: 'Shüco' }, { id: 'inpeco', name: 'Inpeco' }];
  it('ricava un identificativo stabile dal nome', () => {
    expect(slugify('Poltrona Frau')).toBe('poltrona-frau');
    expect(slugify('Shüco', ['shuco'])).toBe('shuco-2');
    expect(slugify('Ferie')).toBe('ferie-2');
    expect(slugify('!!!')).toBe('progetto');
    expect(slugify('x'.repeat(60))).toHaveLength(30);
  });
  it('controlla nome e colore', () => {
    expect(validateProject({ name: '  Acme   srl ', color: 'c4' }, list)).toEqual({ errors: {}, value: { name: 'Acme srl', color: 'c4' } });
    expect(validateProject({ name: ' ', color: 'c4' }, list).errors.name).toMatch(/Inserisci/);
    expect(validateProject({ name: 'SHÜCO', color: 'c4' }, list).errors.name).toMatch(/Esiste già/);
    expect(validateProject({ name: 'Shüco', color: 'c4' }, list, 'shueco').errors).toEqual({});
    expect(validateProject({ name: 'Permesso', color: 'c4' }, list).errors.name).toMatch(/assenza/);
    expect(validateProject({ name: 'A'.repeat(41), color: 'c4' }, list).errors.name).toMatch(/40/);
    expect(validateProject({ name: 'Acme', color: 'rosso' }, list).errors.color).toBeTruthy();
    expect(colorVar('c3')).toBe('var(--c-3)');
    expect(colorVar('altro')).toBe('var(--c-off)');
  });
  it('chiede un progetto per le ore di progetto', () => {
    expect(validateEntry({ kind: 'project', who: null, code: 'T1', hours: '1', desc: '' }).errors.who).toBeTruthy();
  });
});

describe('dettagli delle task e sede', () => {
  it('controlla titolo, funzionale e ore stimate', () => {
    expect(validateTaskDetails({ title: ' Analisi ', functional: '  Mario   Rossi ', estimate: '37,5' }))
      .toEqual({ errors: {}, value: { title: 'Analisi', functional: 'Mario Rossi', estimate: 37.5 } });
    expect(validateTaskDetails({ title: '', functional: ' ', estimate: '' }).value).toEqual({ title: null, functional: null, estimate: null });
    expect(validateTaskDetails({ estimate: '0' }).errors.estimate).toMatch(/maggiore di zero/);
    expect(validateTaskDetails({ estimate: '7,3' }).errors.estimate).toMatch(/mezz/);
    expect(validateTaskDetails({ estimate: '10000' }).errors.estimate).toMatch(/9999/);
    expect(validateTaskDetails({ estimate: 'tanto' }).errors.estimate).toBeTruthy();
    expect(validateTaskDetails({ functional: 'x'.repeat(81) }).errors.functional).toMatch(/80/);
  });
  it('calcola l\'avanzamento rispetto alla stima', () => {
    expect(estimateProgress(13, null)).toBeNull();
    expect(estimateProgress(13, 40)).toEqual({ pct: 33, over: false, left: 27 });
    expect(estimateProgress(45, 40)).toEqual({ pct: 100, over: true, left: 0 });
  });
  it('chiede il luogo solo in trasferta', () => {
    expect(validatePlace({ kind: 'torino', place: 'x', client: 'y' }, DEFAULT_OFFICES)).toEqual({ errors: {}, value: { kind: 'torino', place: null, client: null } });
    expect(validatePlace({ kind: 'torino' }).errors.kind).toBeTruthy();
    expect(validatePlace({ kind: 'smart' }).errors).toEqual({});
    expect(validatePlace({ kind: 'ufficio-x' }, null).errors).toEqual({});
    expect(validatePlace({ kind: 'Ufficio X' }, null).errors.kind).toBeTruthy();
    expect(validatePlace({ kind: 'trasferta', place: ' ', client: '' }).errors.place).toMatch(/dove/);
    expect(validatePlace({ kind: 'trasferta', place: ' Bologna ', client: ' Inpeco ' }).value).toEqual({ kind: 'trasferta', place: 'Bologna', client: 'Inpeco' });
    expect(validatePlace({ kind: 'trasferta', place: 'Roma', client: '' }).value.client).toBeNull();
    expect(validatePlace({ kind: 'luna' }).errors.kind).toBeTruthy();
    expect(placeText({ kind: 'trasferta', place: 'Roma', client: 'Inpeco' })).toBe('Trasferta · Roma · Inpeco');
    expect(placeText({ kind: 'smart' })).toBe('Smart working');
    expect(placeText({ kind: 'torino' }, DEFAULT_OFFICES)).toBe('Ufficio Torino');
  });
  it('propone uffici attivi e sedi fisse, con sigla e nome unici', () => {
    const offices = [{ id: 'torino', name: 'Ufficio Torino', short: 'TO', archived_at: null }, { id: 'ivrea', name: 'Sede Ivrea', short: 'IV', archived_at: '2026-10-01' }];
    expect(placeChoices(offices).map(p => p.id)).toEqual(['torino', 'smart', 'trasferta']);
    expect(placeChoices(offices, 'ivrea').map(p => p.id)).toEqual(['torino', 'ivrea', 'smart', 'trasferta']);
    expect(placeInfo('ivrea', offices).short).toBe('IV');
    expect(['Ufficio Torino', 'Sede di Ivrea', 'Milano', 'Ufficio', 'Città Studi', ''].map(officeShort)).toEqual(['TO', 'IV', 'MI', 'UF', 'CI', '']);
    expect(validateOffice({ name: '  Sede   Aosta ', short: 'ao ' }, offices)).toEqual({ errors: {}, value: { name: 'Sede Aosta', short: 'AO' } });
    expect(validateOffice({ name: 'ufficio torino', short: 'TO' }, offices).errors.name).toMatch(/già/);
    expect(validateOffice({ name: 'Ufficio Torino', short: 'TO' }, offices, 'torino').errors).toEqual({});
    expect(validateOffice({ name: 'Smart Working', short: 'SW' }, offices).errors.name).toMatch(/sedi/);
    expect(validateOffice({ name: '', short: '' }, offices).errors).toMatchObject({ name: expect.any(String), short: expect.any(String) });
    expect(validateOffice({ name: 'Aosta', short: 'AOST' }, offices).errors.short).toBeTruthy();
    expect(slugify('Ufficio Torino', ['torino'], 'ufficio')).toBe('ufficio-torino');
    expect(slugify('!!!', [], 'ufficio')).toBe('ufficio');
    expect(slugify('Smart', [])).toBe('smart-2');
  });
});

describe('validazione voce', () => {
  const base = { kind: 'project', who: 'inpeco', code: 'task0048231', hours: '7,5', desc: '  nota ' };
  it('accetta e normalizza una voce di progetto', () => {
    const { errors, value } = validateEntry(base);
    expect(errors).toEqual({});
    expect(value).toEqual({ who: 'inpeco', hours: 7.5, code: 'TASK0048231', description: 'nota' });
  });
  it('rende obbligatorio il codice sui progetti', () => {
    expect(validateEntry({ ...base, code: ' ' }).errors.code).toMatch(/Inserisci/);
    expect(validateEntry({ ...base, newTask: false, code: '' }).errors.code).toMatch(/Scegli/);
  });
  it('accetta qualsiasi formato di codice', () => {
    expect(validateEntry({ ...base, code: 'inc 12-a' }).value.code).toBe('INC12-A');
    expect(validateEntry({ ...base, code: 'X' }).errors).toEqual({});
    expect(validateEntry({ ...base, code: 'A'.repeat(41) }).errors.code).toMatch(/40/);
  });
  it('restituisce a parte il titolo di una task nuova', () => {
    const r = validateEntry({ ...base, newTask: true, title: '  Analisi   requisiti ' });
    expect(r.taskTitle).toBe('Analisi requisiti');
    expect(r.value).not.toHaveProperty('title');
    expect(validateEntry({ ...base, newTask: false, title: 'Ignorato' }).taskTitle).toBeNull();
    expect(validateEntry({ ...base, newTask: true, title: '   ' }).taskTitle).toBeNull();
    expect(validateEntry({ ...base, newTask: true, title: 'x'.repeat(81) }).errors.title).toMatch(/80/);
    expect(normalizeTitle(null)).toBe('');
    expect(taskLabel({ code: 'T1', title: 'Analisi dei requisiti funzionali del cliente' })).toBe('Analisi dei requisiti f…');
    expect(taskLabel({ code: 'T1', title: null })).toBe('T1');
  });
  it('non chiede il codice sulle assenze', () => {
    const { errors, value } = validateEntry({ kind: 'absence', who: 'ferie', code: 'X', hours: '8', desc: '' });
    expect(errors).toEqual({});
    expect(value.code).toBeNull();
  });
  it('controlla le ore', () => {
    expect(validateEntry({ ...base, hours: '0' }).errors.hours).toBeTruthy();
    expect(validateEntry({ ...base, hours: '7,3' }).errors.hours).toMatch(/mezz/);
    expect(validateEntry({ ...base, hours: '8' }, 20).errors.hours).toMatch(/24/);
    expect(validateEntry({ ...base, hours: 'abc' }).errors.hours).toBeTruthy();
  });
});

describe('promemoria', () => {
  it('usa l\'ora italiana anche con ora legale e solare', () => {
    expect(romeNow(new Date('2026-11-04T12:00:00Z'))).toEqual({ day: '2026-11-04', time: '13:00' });
    expect(romeNow(new Date('2026-07-01T11:00:00Z'))).toEqual({ day: '2026-07-01', time: '13:00' });
  });
  it('calcola gli orari dovuti', () => {
    expect(dueTimes(['13:00', '17:30'], '13:00')).toEqual(['13:00']);
    expect(dueTimes(['13:00'], '13:09')).toEqual(['13:00']);
    expect(dueTimes(['13:00'], '13:10')).toEqual([]);
    expect(dueTimes(['13:00'], '12:59')).toEqual([]);
    expect(dueTimes(['9', '13:0', '25:00', '13:00'], '13:00')).toEqual(['13:00']);
  });
  it('con esecuzioni ogni 5 minuti, anche in ritardo, non salta nessun orario', () => {
    const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    for (let late = 0; late < 5; late++) {
      const runs = [];
      for (let m = 8 * 60 + late; m < 20 * 60; m += 5) runs.push(hhmm(m));
      for (let t = 9 * 60; t < 19 * 60; t++) {
        expect(runs.some(r => dueTimes([hhmm(t)], r).length), `${hhmm(t)} con ${late} minuti di ritardo`).toBe(true);
      }
    }
  });
  const setup = (hours) => {
    const seen = new Set(), sent = [];
    return { sent, seen, deps: {
      listSettings: async () => [{ user_id: 'u', times: ['13:00', '17:30'] }],
      claim: async (u, d, t) => { const k = u + d + t; if (seen.has(k)) return false; seen.add(k); return true; },
      release: async (u, d, t) => { seen.delete(u + d + t); },
      hoursFor: async () => hours,
      notify: async (u, p) => { sent.push(p.body); }
    } };
  };
  const at13 = new Date('2026-11-04T12:00:00Z');
  it('avvisa una sola volta se mancano ore', async () => {
    const { sent, deps } = setup(3);
    await runReminders(deps, at13);
    await runReminders(deps, new Date('2026-11-04T12:01:00Z'));
    expect(sent).toEqual(['Oggi mancano 5 h da inserire.']);
  });
  it('non avvisa a giornata completa, nel weekend, nei festivi o fuori orario', async () => {
    for (const [hours, date] of [[8, at13], [0, new Date('2026-11-07T12:00:00Z')], [0, new Date('2026-12-08T12:00:00Z')], [0, new Date('2026-11-04T10:00:00Z')]]) {
      const { sent, deps } = setup(hours);
      await runReminders(deps, date);
      expect(sent).toEqual([]);
    }
  });
  it('riprova al minuto dopo se l\'invio fallisce', async () => {
    const { sent, seen, deps } = setup(3);
    let fails = 1;
    const notify = deps.notify;
    deps.notify = async (u, p) => { if (fails-- > 0) throw new Error('rete'); return notify(u, p); };
    expect(await runReminders(deps, at13)).toEqual({ sent: 0, failed: 1 });
    expect(seen.size).toBe(0);
    expect(await runReminders(deps, new Date('2026-11-04T12:01:00Z'))).toEqual({ sent: 1, failed: 0 });
    expect(sent).toEqual(['Oggi mancano 5 h da inserire.']);
  });
  it('un errore su un utente non blocca gli altri', async () => {
    const { sent, deps } = setup(3);
    deps.listSettings = async () => [{ user_id: 'a', times: ['13:00'] }, { user_id: 'b', times: ['13:00'] }];
    const hoursFor = deps.hoursFor;
    deps.hoursFor = async u => { if (u === 'a') throw new Error('db'); return hoursFor(u); };
    expect(await runReminders(deps, at13)).toEqual({ sent: 1, failed: 1 });
    expect(sent).toHaveLength(1);
  });
  it('usa le ore previste dell\'utente', async () => {
    const run = async (day_hours, hours, date) => {
      const { sent, seen, deps } = setup(hours);
      deps.listSettings = async () => [{ user_id: 'u', times: ['13:00'], day_hours }];
      await runReminders(deps, date);
      return { sent, claimed: seen.size };
    };
    const fri = new Date('2026-11-06T12:00:00Z');
    expect(await run(['8', '8', '8', '8', '4'], 4, fri)).toEqual({ sent: [], claimed: 1 });
    expect((await run(['8', '8', '8', '8', '4'], 1, fri)).sent).toEqual(['Oggi mancano 3 h da inserire.']);
    expect(await run([8, 8, 8, 8, 0], 0, fri)).toEqual({ sent: [], claimed: 0 });
  });
  it('formatta le mezz\'ore', () => expect(fmt(2.5)).toBe('2,5'));
});

describe('schema database', () => {
  const MIGRATIONS = readdirSync('supabase/migrations').filter(f => f.endsWith('.sql')).sort();
  const U1 = '00000000-0000-0000-0000-000000000001', U2 = '00000000-0000-0000-0000-000000000002';
  async function dbReady() {
    const db = new PGlite();
    await db.exec(`
      create schema auth; create table auth.users (id uuid primary key);
      create role authenticated; create role service_role;
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
      grant usage on schema auth to authenticated;
      insert into auth.users values ('${U1}'), ('${U2}');
    `);
    for (const f of MIGRATIONS) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
    return db;
  }
  const as = async (db, uid) => { await db.exec(`reset role; set app.uid = '${uid}'; set role authenticated;`); };
  const ok = `insert into entries (day, who, hours, code) values ('2026-11-04', 'inpeco', 7.5, 'TASK0048231')`;

  it('applica le regole su codice e ore', async () => {
    const db = await dbReady();
    await as(db, U1);
    await expect(db.exec(ok)).resolves.toBeTruthy();
    await expect(db.exec(`insert into entries (day, who, hours) values ('2026-11-04', 'inpeco', 8)`)).rejects.toThrow();
    await expect(db.exec(`insert into entries (day, who, hours, code) values ('2026-11-04', 'ferie', 8, 'TASK0048231')`)).rejects.toThrow();
    await expect(db.exec(`insert into entries (day, who, hours) values ('2026-11-04', 'ferie', 8)`)).resolves.toBeTruthy();
    await expect(db.exec(`insert into entries (day, who, hours, code) values ('2026-11-04', 'inpeco', 7.3, 'TASK0048231')`)).rejects.toThrow();
    await expect(db.exec(`insert into entries (day, who, hours, code) values ('2026-11-04', 'inpeco', 1, 'INC-12')`)).resolves.toBeTruthy();
    await expect(db.exec(`insert into entries (day, who, hours, code) values ('2026-11-04', 'inpeco', 1, 'minuscolo')`)).rejects.toThrow();
  });
  it('crea, riapre e somma le task', async () => {
    const db = await dbReady();
    await as(db, U1);
    await db.exec(ok);
    await db.exec(`insert into entries (day, who, hours, code) values ('2026-11-05', 'inpeco', 2, 'TASK0048231')`);
    let t = (await db.query('select * from task_hours')).rows;
    expect(t).toHaveLength(1);
    expect(Number(t[0].hours)).toBe(9.5);
    await db.exec(`update tasks set done_at = now()`);
    await db.exec(`update entries set hours = 3 where hours = 2`);
    t = (await db.query('select * from task_hours')).rows;
    expect(t[0].done_at).not.toBeNull();
    expect(Number(t[0].hours)).toBe(10.5);
    await db.exec(`insert into entries (day, who, hours, code) values ('2026-11-06', 'inpeco', 1, 'TASK0048231')`);
    expect((await db.query('select * from task_hours')).rows[0].done_at).toBeNull();
    await as(db, U2);
    expect((await db.query('select * from task_hours')).rows).toHaveLength(0);
    expect((await db.query('select * from tasks')).rows).toHaveLength(0);
  });
  it('registra le migrazioni e non riapplica quelle già eseguite', async () => {
    const db = await dbReady();
    await as(db, U1);
    await db.exec(ok);
    await db.exec('reset role;');
    expect((await db.query('select version from schema_migrations order by version')).rows.map(r => r.version))
      .toEqual(MIGRATIONS.map(f => f.slice(0, 4)));
    await db.exec(readFileSync('supabase/migrations/0001_init.sql', 'utf8'));
    await expect(db.exec(readFileSync('supabase/migrations/0002_projects.sql', 'utf8'))).rejects.toThrow(/già stata applicata/);
    await as(db, U1);
    expect((await db.query('select * from entries')).rows).toHaveLength(1);
    expect((await db.query('select * from tasks')).rows).toHaveLength(1);
    expect((await db.query('select id from projects order by created_at')).rows.map(r => r.id)).toEqual(['shueco', 'inpeco', 'frau']);
  });
  it('porta i dati esistenti sui progetti in tabella', async () => {
    const db = new PGlite();
    await db.exec(`
      create schema auth; create table auth.users (id uuid primary key);
      create role authenticated; create role service_role;
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
      grant usage on schema auth to authenticated;
      insert into auth.users values ('${U1}');
    `);
    await db.exec(readFileSync('supabase/migrations/0001_init.sql', 'utf8'));
    await db.exec(`insert into entries (user_id, day, who, hours, code) values ('${U1}', '2026-11-04', 'frau', 3, 'T1')`);
    await db.exec(`delete from tasks`);
    await db.exec(readFileSync('supabase/migrations/0002_projects.sql', 'utf8'));
    await as(db, U1);
    expect((await db.query('select who, code from tasks')).rows).toEqual([{ who: 'frau', code: 'T1' }]);
    expect(Number((await db.query('select hours from task_hours')).rows[0].hours)).toBe(3);
  });
  it('salva il titolo delle task e lo mostra nella vista delle ore', async () => {
    const db = await dbReady();
    await as(db, U1);
    await db.exec(ok);
    await db.exec(`update tasks set title = 'Analisi requisiti' where code = 'TASK0048231'`);
    expect((await db.query('select title, hours from task_hours')).rows.map(r => [r.title, Number(r.hours)])).toEqual([['Analisi requisiti', 7.5]]);
    // Una nuova voce sulla stessa task non tocca il titolo.
    await db.exec(`insert into entries (day, who, hours, code) values ('2026-11-05', 'inpeco', 1, 'TASK0048231')`);
    expect((await db.query('select title from tasks')).rows[0].title).toBe('Analisi requisiti');
    for (const bad of [`' spazi '`, `''`, `'${'x'.repeat(81)}'`]) {
      await expect(db.exec(`update tasks set title = ${bad}`)).rejects.toThrow();
    }
    await db.exec(`update tasks set title = null`);
    // Rieseguire la 0001 dopo la 0003 non riporta indietro la vista.
    await db.exec('reset role;');
    await db.exec(readFileSync('supabase/migrations/0001_init.sql', 'utf8'));
    await as(db, U1);
    expect(Object.keys((await db.query('select * from task_hours')).rows[0])).toContain('title');
  });
  it('salva funzionale e ore stimate delle task', async () => {
    const db = await dbReady();
    await as(db, U1);
    await db.exec(ok);
    await db.exec(`update tasks set functional = 'Mario Rossi', estimate = 40`);
    const r = (await db.query('select functional, estimate, title from task_hours')).rows[0];
    expect([r.functional, Number(r.estimate), r.title]).toEqual(['Mario Rossi', 40, null]);
    for (const bad of [`functional = ' x'`, `functional = ''`, `estimate = 0`, `estimate = 7.3`, `estimate = 10000`]) {
      await expect(db.exec(`update tasks set ${bad}`)).rejects.toThrow();
    }
  });
  it('salva una sede al giorno, con luogo solo in trasferta', async () => {
    const db = await dbReady();
    await as(db, U1);
    const put = (day, kind, place = 'null', client = 'null') =>
      db.exec(`insert into day_places (day, kind, place, client) values ('${day}', '${kind}', ${place}, ${client}) on conflict (user_id, day) do update set kind = excluded.kind, place = excluded.place, client = excluded.client`);
    await expect(put('2026-11-04', 'torino')).resolves.toBeTruthy();
    await expect(put('2026-11-04', 'trasferta', `'Bologna'`, `'Inpeco'`)).resolves.toBeTruthy();
    expect((await db.query('select kind, place, client from day_places')).rows).toEqual([{ kind: 'trasferta', place: 'Bologna', client: 'Inpeco' }]);
    await expect(put('2026-11-05', 'trasferta')).rejects.toThrow();
    await expect(put('2026-11-05', 'milano', `'Bologna'`)).rejects.toThrow();
    await expect(put('2026-11-05', 'casa')).rejects.toThrow();
    await as(db, U2);
    expect((await db.query('select * from day_places')).rows).toHaveLength(0);
  });
  it('tiene uffici personali e li lega alle sedi dei giorni', async () => {
    const db = await dbReady();
    await as(db, U1);
    // Gli utenti già presenti ricevono Torino e Milano.
    expect((await db.query('select id, short from offices order by created_at')).rows).toEqual([{ id: 'torino', short: 'TO' }, { id: 'milano', short: 'MI' }]);
    const put = (day, kind) => db.exec(`insert into day_places (day, kind) values ('${day}', '${kind}')`);
    await db.exec(`insert into offices (id, name, short) values ('ivrea', 'Sede Ivrea', 'IV')`);
    await expect(put('2026-11-04', 'ivrea')).resolves.toBeTruthy();
    await expect(put('2026-11-05', 'smart')).resolves.toBeTruthy();
    await expect(put('2026-11-06', 'casa')).rejects.toThrow();
    // Un ufficio usato non si elimina, uno libero sì.
    await expect(db.exec(`delete from offices where id = 'ivrea'`)).rejects.toThrow();
    await expect(db.exec(`delete from offices where id = 'milano'`)).resolves.toBeTruthy();
    for (const bad of [`('smart', 'Casa', 'CA')`, `('aosta', 'Trasferta', 'AO')`, `('aosta', 'Aosta', 'aos')`, `('aosta', 'Aosta', 'AOST')`, `('aosta', 'sede ivrea', 'AO')`]) {
      await expect(db.exec(`insert into offices (id, name, short) values ${bad}`)).rejects.toThrow();
    }
    // Gli uffici di un altro utente non si vedono e non si possono usare.
    await as(db, U2);
    expect((await db.query('select id from offices order by created_at')).rows.map(r => r.id)).toEqual(['torino', 'milano']);
    await expect(put('2026-11-04', 'ivrea')).rejects.toThrow();
    await db.exec(`insert into offices (id, name, short) values ('ivrea', 'Sede Ivrea', 'IV')`);
    await expect(put('2026-11-04', 'ivrea')).resolves.toBeTruthy();
  });
  it('porta le sedi già salvate sugli uffici in tabella', async () => {
    const db = new PGlite();
    await db.exec(`
      create schema auth; create table auth.users (id uuid primary key);
      create role authenticated; create role service_role;
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
      grant usage on schema auth to authenticated;
      insert into auth.users values ('${U1}');
    `);
    for (const f of MIGRATIONS.filter(f => f < '0005')) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
    await db.exec(`insert into day_places (user_id, day, kind) values ('${U1}', '2026-11-04', 'milano'), ('${U1}', '2026-11-05', 'smart')`);
    await db.exec(readFileSync('supabase/migrations/0005_offices.sql', 'utf8'));
    await as(db, U1);
    expect((await db.query('select day::text, kind, office from day_places order by day')).rows)
      .toEqual([{ day: '2026-11-04', kind: 'milano', office: 'milano' }, { day: '2026-11-05', kind: 'smart', office: null }]);
    await expect(db.exec(`delete from offices where id = 'milano'`)).rejects.toThrow();
  });
  it('lega voci, task e progetti', async () => {
    const db = await dbReady();
    await as(db, U1);
    await expect(db.exec(`insert into entries (day, who, hours, code) values ('2026-11-04', 'sconosciuto', 1, 'T1')`)).rejects.toThrow();
    await expect(db.exec(`insert into entries (day, who, hours) values ('2026-11-04', 'sconosciuto', 1)`)).rejects.toThrow();
    await db.exec(`insert into projects (id, name, color) values ('acme', 'Acme', 'c4')`);
    await expect(db.exec(`insert into projects (id, name, color) values ('acme-2', 'ACME', 'c5')`)).rejects.toThrow();
    await expect(db.exec(`insert into projects (id, name, color) values ('ferie', 'Ferie', 'c5')`)).rejects.toThrow();
    await expect(db.exec(`insert into projects (id, name, color) values ('x', 'X', 'rosso')`)).rejects.toThrow();
    await db.exec(`insert into entries (day, who, hours, code) values ('2026-11-04', 'acme', 2, 'A1')`);
    expect((await db.query(`select * from task_hours where who = 'acme'`)).rows).toHaveLength(1);
    await expect(db.exec(`delete from tasks where who = 'acme'`)).rejects.toThrow();
    await expect(db.exec(`delete from projects where id = 'acme'`)).rejects.toThrow();
    await db.exec(`delete from entries where who = 'acme'`);
    await db.exec(`delete from tasks where who = 'acme'`);
    await db.exec(`delete from projects where id = 'acme'`);
    await as(db, U2);
    expect((await db.query('select id from projects')).rows).toHaveLength(3);
    await expect(db.exec(`insert into projects (user_id, id, name, color) values ('${U1}', 'spia', 'Spia', 'c1')`)).rejects.toThrow();
  });
  it('accetta solo orari validi per i promemoria', async () => {
    const db = await dbReady();
    await as(db, U1);
    const set = t => db.exec(`insert into reminder_settings (times) values ('${t}') on conflict (user_id) do update set times = excluded.times`);
    await expect(set('{13:00,17:30}')).resolves.toBeTruthy();
    await expect(set('{}')).resolves.toBeTruthy();
    for (const bad of ['{9:00}', '{13:00:00}', '{25:00}', '{13:60}', '{"13:00,14:00"}', '{NULL}', `{${Array(13).fill('10:00').join(',')}}`]) {
      await expect(set(bad)).rejects.toThrow();
    }
  });
  it('accetta solo ore previste valide', async () => {
    const db = await dbReady();
    await as(db, U1);
    await db.exec(`insert into reminder_settings default values`);
    expect((await db.query('select day_hours from reminder_settings')).rows[0].day_hours.map(Number)).toEqual([8, 8, 8, 8, 8]);
    const set = h => db.exec(`update reminder_settings set day_hours = '${h}'`);
    await expect(set('{8,8,8,8,4.5}')).resolves.toBeTruthy();
    await expect(set('{0,0,0,0,0}')).resolves.toBeTruthy();
    for (const bad of ['{8,8,8,8}', '{8,8,8,8,8,8}', '{8,8,8,8,4.3}', '{8,8,8,8,25}', '{8,8,8,8,-1}', '{8,8,8,8,NULL}']) {
      await expect(set(bad)).rejects.toThrow();
    }
  });
  it('tiene separati i dati di ogni utente', async () => {
    const db = await dbReady();
    await as(db, U1);
    await db.exec(ok);
    await as(db, U2);
    expect((await db.query('select * from entries')).rows).toHaveLength(0);
    expect((await db.query('delete from entries returning id')).rows).toHaveLength(0);
    await as(db, U1);
    expect((await db.query('select * from entries')).rows).toHaveLength(1);
    await expect(db.query('select * from reminder_log')).rejects.toThrow();
    await expect(db.exec(`insert into reminder_log values ('${U1}', '2026-11-04', '13:00')`)).rejects.toThrow();
  });
});

describe('export', () => {
  it('converte le ore in giornate con la giornata dell\'utente', () => {
    const [, summary] = buildSheets([{ day: '2026-11-04', who: 'inpeco', hours: 6, code: 'T1', description: '' }], 120, 6);
    const row = summary.data.find(r => r[0]?.value === 'Inpeco');
    expect(row[2].value).toBe(1);
    expect(summary.data.find(r => r[0]?.value === 'Ore previste')[2].value).toBe(20);
  });
  it('aggiunge il titolo delle task al dettaglio e al riepilogo', () => {
    const [detail, summary] = buildSheets([{ day: '2026-11-04', who: 'inpeco', hours: 2, code: 'T1', description: '' }], 8, 8, undefined, { 'inpeco|T1': 'Analisi requisiti' });
    expect(detail.data[0].map(c => c.value)).toContain('Titolo task');
    expect(detail.data[1][5].value).toBe('Analisi requisiti');
    expect(detail.data[1][6].value).toBe(2);
    expect(summary.data.find(r => r[0]?.value === 'T1')[3].value).toBe('Analisi requisiti');
  });
  it('aggiunge stima e residuo delle task e il foglio Presenze', () => {
    const sheets = buildSheets([{ day: '2026-11-04', who: 'inpeco', hours: 2, code: 'T1', description: '' }], 8, 8, undefined, {},
      [{ day: '2026-11-05', kind: 'trasferta', place: 'Bologna', client: 'Inpeco' }, { day: '2026-11-04', kind: 'torino', place: null, client: null }],
      [{ who: 'inpeco', code: 'T1', hours: 45, functional: 'Mario Rossi', estimate: 40 }]);
    const row = sheets[1].data.find(r => r[0]?.value === 'T1');
    expect(row.slice(4).map(c => c?.value)).toEqual(['Mario Rossi', 40, 45, -5]);
    const presence = sheets.find(x => x.sheet === 'Presenze').data;
    expect(presence[1].slice(2, 6).map(c => c.value)).toEqual(['Ufficio Torino', '', '', 2]);
    expect(presence[2].slice(2, 5).map(c => c.value)).toEqual(['Trasferta', 'Bologna', 'Inpeco']);
    expect(presence.find(r => r[0]?.value === 'Trasferta')[1].value).toBe(1);
  });
  it('nel foglio Presenze usa gli uffici dell\'utente, quelli archiviati solo se usati', () => {
    const defs = [{ id: 'ivrea', name: 'Sede Ivrea', short: 'IV' }, { id: 'aosta', name: 'Sede Aosta', short: 'AO', archived_at: '2026-10-01' },
      { id: 'old', name: 'Vecchio ufficio', short: 'VU', archived_at: '2026-10-01' }, { id: 'smart', name: 'Smart working', short: 'SW' }];
    const presence = buildSheets([], 8, 8, undefined, {}, [{ day: '2026-11-04', kind: 'ivrea' }, { day: '2026-11-05', kind: 'aosta' }], [], defs)
      .find(x => x.sheet === 'Presenze').data;
    expect(presence[1][2].value).toBe('Sede Ivrea');
    const counts = presence.slice(presence.findIndex(r => r[0]?.value === 'Sede') + 1).map(r => [r[0].value, r[1].value]);
    expect(counts).toEqual([['Sede Ivrea', 1], ['Sede Aosta', 1], ['Smart working', 0]]);
  });
  it('usa i nomi dei progetti dell\'utente', () => {
    const [detail, summary] = buildSheets([{ day: '2026-11-04', who: 'acme', hours: 2, code: 'A1', description: '' }], 8, 8, { acme: 'Acme srl' });
    expect(detail.data[1][3].value).toBe('Acme srl');
    expect(summary.data.some(r => r[0]?.value === 'Acme srl')).toBe(true);
  });
});
