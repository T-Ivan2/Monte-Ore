// Vista Giorno: settimana, voci del giorno e modulo per registrare le ore.
import { ABSENCES, DOW, fmt, parse, addDays, weekDays, isAbsence, validateEntry, parseHours, normalizeCode, TITLE_MAX, placeChoices, placeInfo, validatePlace, estimateProgress } from '../logic.js';
import * as sync from '../sync.js';
import {
  S, today, dayEntries, dayTotal, target, rest, offLabel, activeProjects, who, openTasks, taskChoice, freshDraft,
  copySource, startDay, around, pickDay, refreshTasks, ensure, taskOf, placeOf, knownClients
} from '../state.js';
import { esc, dayLabel, shortLabel, weekLabel, keepFocus, toast, loadFail, ICON, hoursText, dayState } from '../ui.js';
import { render } from '../render.js';

// Aggiunta ai messaggi quando la modifica resta in coda sul dispositivo.
const later = queued => queued ? ' La invio appena torna la connessione.' : '';

export function renderDay() {
  const app = document.getElementById('app');
  const t0 = today();
  const items = dayEntries(S.selected);
  const total = dayTotal(S.selected), tg = target(S.selected), r = rest(S.selected);
  const open = S.editing !== null || S.forceOpen || r > 0;
  // Ore in grande e stato in un'etichetta. Il separatore resta per chi legge il testo, ma non si vede.
  const fig = (n, unit) => `<span class="fig"><b>${fmt(n)}</b><span class="of"> ${unit}</span></span>`;
  const pill = (cls, text) => `<span class="sr"> · </span><span class="pill ${cls}">${text}</span>`;
  const of = `di ${fmt(tg)} h`;
  const statusText = tg === 0 ? (total ? fig(total, 'h') + pill('', offLabel(S.selected)) : `<span class="pill">${offLabel(S.selected)}</span>`)
    : total > tg ? fig(total, of) + pill('warn', `${fmt(total - tg)} h in più`)
    : r === 0 ? fig(total, of) + pill('ok', 'Completo')
    : S.selected <= t0 ? fig(total, of) + pill('warn', `Mancano ${fmt(r)} h`)
    : fig(total, of);
  const copy = !items.length && S.editing === null && tg > 0 ? copySource(S.selected) : null;
  // Barra del giorno: un tratto per voce nel colore del progetto, su una base pari alle ore previste.
  const scale = Math.max(tg, total, 1);
  const bar = tg > 0 || total > 0 ? `<div class="bar daybar" aria-hidden="true">${items.map(e => `<i style="width:${(e.hours / scale) * 100}%;background:${who(e.who).color}"></i>`).join('')}</div>` : '';
  // Primo avvio: nessuna ora caricata e nessuna task. Le task restano finché hanno ore (il database
  // impedisce di eliminarle), quindi chi ha già usato l'app per i progetti non rivede il suggerimento.
  const firstRun = !S.entries.length && !S.tasks.length && S.editing === null;
  keepFocus(() => {
    app.innerHTML = `
      <section class="week" aria-label="Settimana">
        <div class="weekbar">
          <button class="icon" data-act="week" data-delta="-7" id="prev-week" aria-label="Settimana precedente">${ICON.prev}</button>
          <strong>${weekLabel(S.week)}</strong>
          <button class="icon" data-act="week" data-delta="7" id="next-week" aria-label="Settimana successiva">${ICON.next}</button>
          <span class="spacer"></span>
          ${S.selected === startDay() ? '' : '<button class="link" data-act="today" id="go-today">Vai a oggi</button>'}
        </div>
        <div class="strip">${weekDays(S.week).map((d, i) => {
          const t = dayTotal(d), g = target(d);
          const done = g > 0 && t === g, lack = g > 0 && ((d <= t0 && t < g) || t > g), free = g === 0 && !t;
          const cls = [d === S.selected ? 'sel' : '', d === t0 ? 'today' : '', g === 0 ? 'off' : '', done ? 'done' : '', lack ? 'lack' : '', t > 0 ? 'has' : ''].join(' ');
          // Il giorno si riempie dal basso in proporzione alle ore registrate.
          const fill = g > 0 ? Math.min(100, Math.round((t / g) * 100)) : t > 0 ? 100 : 0;
          // Il nome letto dai lettori vocali parte dal testo visibile ("Lun 2") e aggiunge il contesto.
          const extra = [free ? offLabel(d) : hoursText(t), dayState(t, g, d <= t0), d === t0 ? 'oggi' : ''].filter(Boolean).join(', ');
          // Il numero visibile è nascosto ai lettori vocali perché il testo nascosto lo dice già con l'unità.
          return `<button class="${cls}" style="--fill:${fill}%" data-act="select" data-day="${d}" id="strip-${d}" aria-pressed="${d === S.selected}"><span class="dn">${DOW[i].slice(0, 3)} ${parse(d).getDate()}</span><b aria-hidden="true">${free ? '–' : fmt(t)}</b><span class="sr">, ${extra}</span></button>`;
        }).join('')}</div>
      </section>
      <section class="day">
        <div class="hero dayhead"><h2>${dayLabel(S.selected)}</h2><div class="state">${statusText}</div>${bar}</div>
        ${placeHtml()}
        ${items.length ? `<div class="list">${items.map(entryHtml).join('')}</div>` : ''}
        ${copy ? `<div class="row"><button class="btn" data-act="copyday" id="copy-day">${ICON.copy}Copia da ${shortLabel(copy.day)} · ${fmt(copy.rows.reduce((n, e) => n + e.hours, 0))} h</button></div>` : ''}
        ${firstRun ? '<p class="hint"><b>Si parte da qui.</b> Scegli il progetto, scrivi il codice della task ServiceNow e le ore, poi salva. Dalla campanella in alto scegli quando ricevere i promemoria.</p>' : ''}
        ${open ? formHtml() : `<div><button class="btn wide" data-act="openform" id="open-form">${ICON.plus}${items.length ? 'Aggiungi altre ore' : 'Aggiungi ore'}</button></div>`}
      </section>`;
  });
}

// Consultando il giorno conta il codice: in primo piano, con titolo e progetto piccoli sotto.
// Tutta la riga è un pulsante che apre la modifica; le ore stanno in un riquadro nel colore del progetto.
function entryHtml(e) {
  const w = who(e.who);
  const title = e.code ? taskOf(e.who, e.code)?.title : null;
  const head = e.code
    ? `<span class="who"><span class="code strong">${esc(e.code)}</span></span>`
    : `<span class="who">${esc(w.name)}</span>`;
  return `<button class="entry ${S.editing === e.id ? 'editing' : ''}" style="--client:${w.color}" data-act="edit" data-id="${e.id}" id="edit-${e.id}">
    <span class="sr">Modifica: </span>
    <span class="etext">
      ${head}
      ${e.code ? `<span class="tsub">${title ? `<span class="ttl">${esc(title)}</span> · ` : ''}${esc(w.name)}</span>` : ''}
      ${e.description ? `<span class="desc">${esc(e.description)}</span>` : ''}
    </span>
    <span class="hrs tile">${fmt(e.hours)} <small>h</small></span>
    ${ICON.chevron}
  </button>`;
}

// I progetti archiviati non si propongono, tranne quello della voce che si sta modificando.
function projectOptions() {
  const list = activeProjects();
  const current = S.projects.find(p => p.id === S.draft.who);
  if (current?.archived_at) list.push(current);
  return list.map(p => who(p.id));
}

function formHtml() {
  const { draft, errors } = S;
  const isProj = draft.kind === 'project';
  const opts = isProj ? projectOptions() : ABSENCES;
  const chips = opts.length
    ? `<div class="chips">${opts.map(o => `<label style="--client:${o.color}"><input type="radio" name="who" id="who-${esc(o.id)}" value="${esc(o.id)}" ${draft.who === o.id ? 'checked' : ''}>${isProj ? '<span class="dot"></span>' : ''}${o.id === 'altro' ? 'Altro' : esc(o.name)}${ICON.tick}</label>`).join('')}</div>`
    : '<p class="empty">Non ci sono progetti attivi. <button type="button" class="link" data-act="view" data-view="tasks" id="go-projects">Aggiungine uno</button></p>';
  return `<form id="entry-form" novalidate>
    <h3>${S.editing !== null ? 'Modifica voce' : 'Registra ore'}</h3>
    <div class="seg" role="radiogroup" aria-label="Tipo di ore">
      <label><input type="radio" name="kind" id="kind-project" value="project" ${isProj ? 'checked' : ''}><span>Progetto</span></label>
      <label><input type="radio" name="kind" id="kind-absence" value="absence" ${!isProj ? 'checked' : ''}><span>Assenza</span></label>
    </div>
    <fieldset>
      <legend>${isProj ? 'Progetto' : 'Tipo di assenza'}</legend>
      ${chips}
      ${errors.who && opts.length ? `<p class="err" id="e-who">${errors.who}</p>` : ''}
    </fieldset>
    ${isProj && draft.who ? taskFieldHtml() : ''}
    <div class="fields solo">
      <div class="field">
        <label class="lbl" for="f-hours">Ore</label>
        <div class="stepper">
          <button type="button" class="step" data-act="step" data-delta="-0.5" id="h-minus" aria-label="Togli mezz'ora">${ICON.minus}</button>
          <input class="input" id="f-hours" inputmode="decimal" value="${esc(draft.hours)}" autocomplete="off" ${errors.hours ? 'aria-invalid="true" aria-describedby="e-hours"' : ''}>
          <button type="button" class="step" data-act="step" data-delta="0.5" id="h-plus" aria-label="Aggiungi mezz'ora">${ICON.plus}</button>
        </div>
      </div>
    </div>
    ${errors.hours ? `<p class="err" id="e-hours">${errors.hours}</p>` : ''}
    ${draft.desc || draft.descOpen
      ? `<div class="field">
      <label class="lbl" for="f-desc">Descrizione <span>(facoltativa)</span></label>
      <textarea id="f-desc">${esc(draft.desc)}</textarea>
    </div>`
      : `<button type="button" class="link adddesc" data-act="adddesc" id="add-desc">${ICON.plus}Aggiungi una descrizione</button>`}
    <div class="row actions">
      <button class="btn primary" type="submit" id="save" ${S.busy ? 'disabled' : ''}>${S.editing !== null ? 'Salva modifiche' : 'Salva ore'}</button>
      ${S.editing !== null || (S.forceOpen && rest(S.selected) === 0) ? '<button class="btn" type="button" data-act="cancel" id="cancel">Annulla</button>' : ''}
      ${S.editing !== null ? `<span class="spacer"></span><button class="btn danger" type="button" data-act="remove" data-id="${S.editing}" id="remove-${S.editing}">${ICON.trash}Elimina</button>` : ''}
    </div>
  </form>`;
}

function taskFieldHtml() {
  const { draft, errors } = S;
  const open = openTasks(draft.who);
  const err = errors.code ? `<p class="err" id="e-code">${errors.code}</p>` : '';
  if (draft.newTask) {
    const errTitle = errors.title ? `<p class="err" id="e-title">${errors.title}</p>` : '';
    return `<div class="field">
      <label class="lbl" for="f-code">Codice task ServiceNow</label>
      <input class="input mono" id="f-code" value="${esc(draft.code)}" autocomplete="off" autocapitalize="characters" spellcheck="false" required ${errors.code ? 'aria-invalid="true" aria-describedby="e-code"' : ''}>
      ${err}
    </div>
    <div class="field">
      <label class="lbl" for="f-title">Titolo della task <span>(facoltativo, uguale in tutte le ore della task)</span></label>
      <input class="input" id="f-title" value="${esc(draft.title ?? '')}" maxlength="${TITLE_MAX}" autocomplete="off" placeholder="Es. Analisi requisiti" ${errors.title ? 'aria-invalid="true" aria-describedby="e-title"' : ''}>
      ${errTitle}
      ${open.length ? '<div><button type="button" class="link" data-act="picktask" id="pick-task">Scegli tra le task aperte</button></div>' : ''}
    </div>`;
  }
  return `<fieldset ${errors.code ? 'aria-describedby="e-code"' : ''}>
    <legend>Task</legend>
    <div class="chips tasks">
      ${open.map((t, i) => `<label class="taskopt"><input type="radio" name="task" id="task-${i}" value="${esc(t.code)}" ${draft.code === t.code ? 'checked' : ''}><span class="topt">${t.title
        ? `<span class="tt">${esc(t.title)}</span><span class="tc">${esc(t.code)}${estText(t)}</span>`
        : `<span class="tt tcode">${esc(t.code)}</span>${estText(t) ? `<span class="tc">${estText(t).slice(3)}</span>` : ''}`}</span>${ICON.tick}</label>`).join('')}
      <button type="button" class="chipbtn" data-act="newtask" id="new-task">${ICON.plus}Nuova task</button>
    </div>
    ${err}
  </fieldset>`;
}

// Ore registrate rispetto alla stima, in breve, per la scelta della task.
function estText(t) {
  const pr = estimateProgress(t.hours, t.estimate);
  return pr ? ` · <span class="${pr.over ? 'overtext' : ''}">${fmt(t.hours)} di ${fmt(t.estimate)} h</span>` : '';
}

// Dove si lavora nel giorno scelto: un tocco per le sedi fisse, luogo e cliente per la trasferta.
function placeHtml() {
  const cur = placeOf(S.selected), f = S.placeEdit;
  const chosen = f ? 'trasferta' : cur?.kind;
  const chips = placeChoices(S.offices, cur?.kind).map(p => `<label class="${p.id === 'trasferta' ? 'trip' : ''}"><input type="radio" name="place" id="place-${p.id}" value="${p.id}" ${chosen === p.id ? 'checked' : ''}>${p.name}${ICON.tick}</label>`).join('');
  let extra = '';
  if (f) {
    const e = f.errors || {};
    extra = `<form id="place-form" class="inlineform tripform" novalidate>
      <div class="field">
        <label class="lbl" for="pl-place">Dove</label>
        <input class="input" id="pl-place" value="${esc(f.place)}" maxlength="${TITLE_MAX}" autocomplete="off" placeholder="Es. Bologna" ${e.place ? 'aria-invalid="true" aria-describedby="e-pl-place"' : ''}>
        ${e.place ? `<p class="err" id="e-pl-place">${e.place}</p>` : ''}
      </div>
      <div class="field">
        <label class="lbl" for="pl-client">Per quale cliente <span>(facoltativo)</span></label>
        <input class="input" id="pl-client" value="${esc(f.client)}" maxlength="${TITLE_MAX}" autocomplete="off" list="clients" placeholder="Es. Inpeco" ${e.client ? 'aria-invalid="true" aria-describedby="e-pl-client"' : ''}>
        <datalist id="clients">${knownClients().map(n => `<option value="${esc(n)}"></option>`).join('')}</datalist>
        ${e.client ? `<p class="err" id="e-pl-client">${e.client}</p>` : ''}
      </div>
      <div class="row">
        <button class="btn primary" type="submit" id="pl-save">Salva trasferta</button>
        <button class="btn" type="button" data-act="cancelplace" id="pl-cancel">Annulla</button>
      </div>
    </form>`;
  } else if (cur?.kind === 'trasferta') {
    extra = `<p class="tripinfo"><span>${esc(cur.place)}${cur.client ? ` · <b>${esc(cur.client)}</b>` : ''}</span><button type="button" class="mini" data-act="edittrip" id="edit-trip">Modifica</button></p>`;
  }
  return `<section class="placecard" aria-labelledby="place-h">
    <div class="placehead"><h3 id="place-h">Dove lavori</h3>${cur && !f ? '<button type="button" class="link" data-act="clearplace" id="clear-place">Togli</button>' : ''}</div>
    <div class="chips places" role="radiogroup" aria-labelledby="place-h">${chips}</div>
    ${extra}
  </section>`;
}

async function savePlace(value) {
  const day = S.selected, before = placeOf(day);
  try {
    const { queued } = await sync.setPlace(day, value);
    S.places = S.places.filter(p => p.day !== day).concat(value ? [{ day, ...value }] : []);
    S.placeEdit = null;
    render();
    const what = value ? (value.kind === 'trasferta' ? `Trasferta a ${value.place}` : placeInfo(value.kind, S.offices).name) : 'Sede tolta';
    toast(`${what}${value ? ' per ' + shortLabel(day) : ''}.${later(queued)}`, async () => {
      await sync.setPlace(day, before ? { kind: before.kind, place: before.place ?? null, client: before.client ?? null } : null);
      S.places = S.places.filter(p => p.day !== day).concat(before ? [before] : []);
    });
  } catch { toast('Non sono riuscito a salvare la sede. Riprova.'); render(); }
}
async function submitPlace() {
  const f = S.placeEdit;
  if (!f) return;
  const { errors, value } = validatePlace({ kind: 'trasferta', place: f.place, client: f.client }, S.offices);
  f.errors = errors;
  if (Object.keys(errors).length) { render(); document.getElementById(errors.place ? 'pl-place' : 'pl-client')?.focus(); return; }
  await savePlace(value);
}

export async function go(d) {
  try { await ensure(around(d)); } catch { loadFail(); }
  pickDay(d);
  render();
}

async function saveEntry() {
  if (S.busy) return;
  const others = dayEntries(S.selected).filter(e => e.id !== S.editing).reduce((s, e) => s + e.hours, 0);
  const { errors, value, taskTitle } = validateEntry(S.draft, others);
  S.errors = errors;
  if (Object.keys(errors).length) {
    render();
    const field = errors.who ? 'go-projects' : errors.code ? (S.draft.newTask ? 'f-code' : 'task-0') : errors.title ? 'f-title' : 'f-hours';
    document.getElementById(field)?.focus();
    return;
  }
  S.busy = true; render();
  try {
    if (S.editing !== null) {
      const prev = S.entries.find(e => e.id === S.editing);
      const { row, queued } = await sync.updateEntry(prev, value);
      S.entries = S.entries.map(e => e.id === row.id ? row : e);
      if (taskTitle) await sync.setTaskTitle(value.who, value.code, taskTitle);
      await refreshTasks();
      const { who: w, hours, code, description } = prev;
      toast(`Voce aggiornata.${later(queued)}`, async () => {
        const { row: back } = await sync.updateEntry(row, { who: w, hours, code, description });
        S.entries = S.entries.map(e => e.id === back.id ? back : e);
        await refreshTasks();
        S.draft = freshDraft();
      });
    } else {
      const { row, queued } = await sync.addEntry({ day: S.selected, ...value });
      S.entries = [...S.entries, row];
      if (taskTitle) await sync.setTaskTitle(value.who, value.code, taskTitle);
      await refreshTasks();
      toast(`Salvate ${fmt(row.hours)} h su ${who(row.who).name}.${later(queued)}`, async () => {
        await sync.removeEntry(row.id);
        S.entries = S.entries.filter(e => e.id !== row.id);
        await refreshTasks();
        S.draft = freshDraft();
      });
    }
    if (S.draft.kind === 'project') S.lastProject = value.who;
    S.editing = null; S.forceOpen = false; S.errors = {}; S.draft = freshDraft();
  } catch {
    toast('Non sono riuscito a salvare. Riprova.');
  }
  S.busy = false; render();
}

async function removeEntry(id) {
  const e = S.entries.find(x => x.id === id);
  try {
    const { queued } = await sync.removeEntry(id);
    S.entries = S.entries.filter(x => x.id !== id);
    await refreshTasks();
    if (S.editing === id) S.editing = null;
    S.forceOpen = false; S.errors = {}; S.draft = freshDraft();
    render();
    const { day, who: w, hours, code, description } = e;
    toast(`Voce eliminata: ${fmt(hours)} h ${who(w).name}.${later(queued)}`, async () => {
      const { row } = await sync.addEntry({ day, who: w, hours, code, description });
      S.entries = [...S.entries, row];
      await refreshTasks();
      S.draft = freshDraft();
    });
  } catch { toast('Non sono riuscito a eliminare la voce. Riprova.'); }
}

async function copyDay() {
  const src = copySource(S.selected);
  if (!src || S.busy) return;
  S.busy = true;
  try {
    const { rows, queued } = await sync.addEntries(src.rows.map(({ who: w, hours, code, description }) => ({ day: S.selected, who: w, hours, code, description })));
    S.entries = [...S.entries, ...rows];
    // Anche la sede, se il giorno non ne ha ancora una: di solito la giornata "come ieri" è nello stesso posto.
    const srcPlace = placeOf(src.day), copiedPlace = srcPlace && !placeOf(S.selected);
    if (copiedPlace) {
      const value = { kind: srcPlace.kind, place: srcPlace.place ?? null, client: srcPlace.client ?? null };
      await sync.setPlace(S.selected, value);
      S.places = [...S.places, { day: S.selected, ...value }];
    }
    const target = S.selected;
    await refreshTasks();
    S.forceOpen = false; S.errors = {}; S.draft = freshDraft();
    render();
    const n = rows.length === 1 ? '1 voce' : `${rows.length} voci`;
    const skip = src.skipped ? ` Escluse ${src.skipped} su task terminate.` : '';
    toast(`Copiate ${n} da ${shortLabel(src.day)}.${skip}${later(queued)}`, async () => {
      await sync.removeEntries(rows.map(r => r.id));
      if (copiedPlace) { await sync.setPlace(target, null); S.places = S.places.filter(p => p.day !== target); }
      const ids = new Set(rows.map(r => r.id));
      S.entries = S.entries.filter(e => !ids.has(e.id));
      await refreshTasks();
      S.draft = freshDraft();
    });
  } catch { toast('Non sono riuscito a copiare le voci. Riprova.'); }
  S.busy = false;
}

export const actions = {
  week: b => go(addDays(S.week, +b.dataset.delta)),
  today: () => go(startDay()),
  select: b => { pickDay(b.dataset.day); render(); },
  openform: () => { S.forceOpen = true; S.draft = freshDraft(); render(); document.getElementById('f-code')?.focus(); },
  cancel: () => { S.editing = null; S.forceOpen = false; S.errors = {}; S.draft = freshDraft(); render(); },
  step: b => {
    const cur = parseHours(S.draft.hours) || 0;
    S.draft.hours = fmt(Math.min(24, Math.max(0.5, cur + +b.dataset.delta)));
    document.getElementById('f-hours').value = S.draft.hours;
  },
  edit: b => {
    const e = S.entries.find(x => x.id === b.dataset.id);
    S.editing = e.id; S.errors = {};
    const absence = isAbsence(e.who);
    S.draft = { kind: absence ? 'absence' : 'project', who: e.who, code: e.code || '', newTask: !absence && !openTasks(e.who).some(t => t.code === e.code), hours: fmt(e.hours), desc: e.description, descOpen: Boolean(e.description) };
    render();
    document.getElementById('f-hours')?.focus();
  },
  remove: b => removeEntry(b.dataset.id),
  newtask: () => { S.draft.newTask = true; S.draft.code = ''; S.draft.title = ''; S.errors = {}; render(); document.getElementById('f-code').focus(); },
  picktask: () => { S.draft.newTask = false; S.draft.code = taskChoice(S.draft.who).code; S.errors = {}; render(); },
  copyday: () => copyDay(),
  edittrip: () => { const c = placeOf(S.selected); S.placeEdit = { place: c?.place || '', client: c?.client || '', errors: {} }; render(); document.getElementById('pl-place')?.focus(); },
  cancelplace: () => { S.placeEdit = null; render(); },
  clearplace: () => savePlace(null),
  adddesc: () => { S.draft.descOpen = true; render(); document.getElementById('f-desc')?.focus(); }
};

export function onInput(t) {
  if (t.id === 'f-code') { const v = normalizeCode(t.value); if (v !== t.value) t.value = v; S.draft.code = v; }
  if (t.id === 'f-hours') S.draft.hours = t.value;
  if (t.id === 'f-desc') S.draft.desc = t.value;
  if (t.id === 'f-title') S.draft.title = t.value;
  if (t.id === 'pl-place' && S.placeEdit) S.placeEdit.place = t.value;
  if (t.id === 'pl-client' && S.placeEdit) S.placeEdit.client = t.value;
}
export function onChange(t) {
  if (t.name === 'kind') {
    const { hours, desc, descOpen } = S.draft;
    S.draft = { ...freshDraft(t.value), hours, desc, descOpen };
    S.errors = {};
    render();
  }
  if (t.name === 'who') {
    S.draft.who = t.value;
    if (S.draft.kind === 'project') { S.lastProject = t.value; Object.assign(S.draft, taskChoice(t.value)); S.errors = {}; }
    render();
  }
  if (t.name === 'place') {
    if (t.value === 'trasferta') {
      const c = placeOf(S.selected);
      S.placeEdit = { place: c?.kind === 'trasferta' ? c.place : '', client: c?.kind === 'trasferta' ? c.client || '' : '', errors: {} };
      render();
      document.getElementById('pl-place')?.focus();
    } else savePlace({ kind: t.value, place: null, client: null });
  }
  if (t.name === 'task') { S.draft.code = t.value; S.draft.newTask = false; S.errors = {}; render(); }
}
export const onSubmit = { 'entry-form': saveEntry, 'place-form': submitPlace };
