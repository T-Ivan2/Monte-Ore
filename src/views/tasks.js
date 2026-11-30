// Vista Task: task aperte e terminate, e gestione di progetti e uffici.
import { COLORS, colorVar, fmt, slugify, validateProject, validateTaskDetails, estimateProgress, TITLE_MAX, officeShort, validateOffice } from '../logic.js';
import { store, isNetworkError } from '../store.js';
import * as sync from '../sync.js';
import { S, who, freshDraft, refreshTasks, refreshProjects, knownFunctionals } from '../state.js';
import { esc, keepFocus, toast, ICON, initials } from '../ui.js';
import { render } from '../render.js';

// I dettagli si modificano dentro la riga della task, senza aprire altre schermate.
function detailsFormHtml(t) {
  const f = S.taskEdit, e = f.errors || {};
  const desc = id => e[id] ? `aria-invalid="true" aria-describedby="e-t-${id}"` : '';
  const err = id => e[id] ? `<p class="err" id="e-t-${id}">${e[id]}</p>` : '';
  return `<form id="title-form" class="inlineform" novalidate>
    <h3>Dettagli di <span class="code">${esc(t.code)}</span></h3>
    <div class="field">
      <label class="lbl" for="t-title">Titolo</label>
      <input class="input" id="t-title" value="${esc(f.title)}" maxlength="${TITLE_MAX}" autocomplete="off" placeholder="Es. Analisi requisiti" ${desc('title')}>
      ${err('title')}
    </div>
    <div class="field">
      <label class="lbl" for="t-func">Funzionale di riferimento</label>
      <input class="input" id="t-func" value="${esc(f.functional)}" maxlength="${TITLE_MAX}" autocomplete="off" list="functionals" placeholder="Es. Mario Rossi" ${desc('functional')}>
      <datalist id="functionals">${knownFunctionals().map(n => `<option value="${esc(n)}"></option>`).join('')}</datalist>
      ${err('functional')}
    </div>
    <div class="field">
      <label class="lbl" for="t-est">Ore stimate</label>
      <input class="input short" id="t-est" value="${esc(f.estimate)}" inputmode="decimal" autocomplete="off" placeholder="Es. 40" ${desc('estimate')}>
      ${err('estimate')}
    </div>
    <p class="empty small">Valgono per tutte le ore registrate su questa task. Lascia vuoto un campo per toglierlo.</p>
    <div class="row">
      <button class="btn primary" type="submit" id="t-save">Salva dettagli</button>
      <button class="btn" type="button" data-act="canceltitle" id="t-cancel">Annulla</button>
    </div>
  </form>`;
}

// Avanzamento rispetto alla stima: barra e "13 di 40 h", ambra quando si supera.
function progressHtml(t) {
  const pr = estimateProgress(t.hours, t.estimate);
  if (!pr) return '';
  const text = pr.over ? `${fmt(t.hours)} di ${fmt(t.estimate)} h · ${fmt(t.hours - t.estimate)} h oltre la stima` : `${fmt(t.hours)} di ${fmt(t.estimate)} h · ne restano ${fmt(pr.left)}`;
  return `<div class="est ${pr.over ? 'over' : ''}"><span class="estbar" aria-hidden="true"><i style="width:${pr.pct}%"></i></span><span class="esttext">${text}</span></div>`;
}

// Consultando le task conta il codice: in primo piano, con titolo, funzionale e progetto piccoli sotto.
function taskRow(t) {
  const w = who(t.who);
  const k = `data-who="${esc(t.who)}" data-code="${esc(t.code)}"`;
  const editing = S.taskEdit && S.taskEdit.who === t.who && S.taskEdit.code === t.code;
  const hasDetails = t.title || t.functional || t.estimate;
  return `<div class="entry" style="--client:${w.color}">
    <div class="etext">
      <div class="code strong">${esc(t.code)}</div>
      ${t.title && !editing ? `<div class="tsub ttl">${esc(t.title)}</div>` : ''}
      <div class="who sub">${esc(w.name)}${t.functional && !editing ? ` · <span class="func">Funzionale: ${esc(t.functional)}</span>` : ''}</div>
      ${editing ? '' : progressHtml(t)}
    </div>
    <div class="hrs tile">${fmt(t.hours)} <small>h</small></div>
    ${editing ? detailsFormHtml(t) : `<div class="ops">
      <button class="mini" data-act="edittitle" ${k}>${hasDetails ? 'Modifica dettagli' : 'Aggiungi dettagli'}</button>
      ${t.done_at
        ? `<button class="mini" data-act="reopentask" ${k}>Riapri</button>`
        : `<button class="mini" data-act="donetask" ${k}>Termina</button>${t.hours === 0 ? `<button class="mini" data-act="deltask" ${k}>Elimina</button>` : ''}`}
    </div>`}
  </div>`;
}

async function saveDetails() {
  const f = S.taskEdit;
  if (!f || S.busy) return;
  const { errors, value } = validateTaskDetails(f);
  f.errors = errors;
  if (Object.keys(errors).length) {
    render();
    document.getElementById(errors.title ? 't-title' : errors.functional ? 't-func' : 't-est')?.focus();
    return;
  }
  S.busy = true;
  try {
    const { queued } = await sync.setTaskDetails(f.who, f.code, value);
    S.taskEdit = null;
    await refreshTasks();
    render();
    toast(`Dettagli di ${f.code} salvati.${queued ? ' Li invio appena torna la connessione.' : ''}`);
  } catch { toast('Non sono riuscito a salvare i dettagli. Riprova.'); }
  S.busy = false;
}

function projectRow(p) {
  const own = S.tasks.filter(t => t.who === p.id);
  const hours = own.reduce((n, t) => n + t.hours, 0);
  const k = `data-id="${esc(p.id)}"`;
  return `<div class="entry ${p.archived_at ? 'archived' : ''}" style="--client:${colorVar(p.color)}">
    <div class="tile swatch" aria-hidden="true">${esc(initials(p.name))}</div>
    <div class="etext">
      <div class="who">${esc(p.name)}${p.archived_at ? '<span class="tag">Archiviato</span>' : ''}</div>
      <div class="who sub">${own.length === 1 ? '1 task' : own.length + ' task'} · <span class="hrs">${fmt(hours)} h</span></div>
    </div>
    <div class="ops">
      <button class="mini" data-act="editproject" ${k} id="edit-project-${esc(p.id)}">Modifica</button>
      ${p.archived_at
        ? `<button class="mini" data-act="restoreproject" ${k} id="restore-project-${esc(p.id)}">Ripristina</button>`
        : `<button class="mini" data-act="archiveproject" ${k} id="archive-project-${esc(p.id)}">Archivia</button>`}
      ${own.length ? '' : `<button class="mini" data-act="delproject" ${k} id="del-project-${esc(p.id)}">Elimina</button>`}
    </div>
  </div>`;
}

function projectFormHtml() {
  const f = S.projectForm;
  return `<form id="project-form" novalidate>
    <h3>${f.id ? 'Modifica progetto' : 'Nuovo progetto'}</h3>
    <div class="field">
      <label class="lbl" for="p-name">Nome</label>
      <input class="input" id="p-name" value="${esc(f.name)}" maxlength="40" autocomplete="off" ${f.errors.name ? 'aria-invalid="true" aria-describedby="e-p-name"' : ''}>
      ${f.errors.name ? `<p class="err" id="e-p-name">${f.errors.name}</p>` : ''}
    </div>
    <fieldset>
      <legend>Colore</legend>
      <div class="chips">${COLORS.map(c => `<label style="--client:${colorVar(c.id)}"><input type="radio" name="pcolor" id="pcolor-${c.id}" value="${c.id}" ${f.color === c.id ? 'checked' : ''}><span class="dot"></span>${c.name}${ICON.tick}</label>`).join('')}</div>
      ${f.errors.color ? `<p class="err">${f.errors.color}</p>` : ''}
    </fieldset>
    <div class="row">
      <button class="btn primary" type="submit" id="p-save" ${S.busy ? 'disabled' : ''}>${f.id ? 'Salva modifiche' : 'Aggiungi progetto'}</button>
      <button class="btn" type="button" data-act="cancelproject" id="p-cancel">Annulla</button>
    </div>
  </form>`;
}

// Uffici: sono le sedi proposte nella scheda Giorno insieme a Smart working e Trasferta.
function officeRow(o) {
  const k = `data-id="${esc(o.id)}"`;
  return `<div class="entry ${o.archived_at ? 'archived' : ''}">
    <div class="tile swatch office" aria-hidden="true">${esc(o.short)}</div>
    <div class="etext">
      <div class="who">${esc(o.name)}${o.archived_at ? '<span class="tag">Archiviato</span>' : ''}</div>
      <div class="who sub">Sigla ${esc(o.short)}</div>
    </div>
    ${S.officesReady ? `<div class="ops">
      <button class="mini" data-act="editoffice" ${k} id="edit-office-${esc(o.id)}">Modifica</button>
      ${o.archived_at
        ? `<button class="mini" data-act="restoreoffice" ${k} id="restore-office-${esc(o.id)}">Ripristina</button>`
        : `<button class="mini" data-act="archiveoffice" ${k} id="archive-office-${esc(o.id)}">Archivia</button>`}
      <button class="mini" data-act="deloffice" ${k} id="del-office-${esc(o.id)}">Elimina</button>
    </div>` : ''}
  </div>`;
}

function officeFormHtml() {
  const f = S.officeForm, e = f.errors;
  return `<form id="office-form" novalidate>
    <h3>${f.id ? 'Modifica ufficio' : 'Nuovo ufficio'}</h3>
    <div class="field">
      <label class="lbl" for="o-name">Nome</label>
      <input class="input" id="o-name" value="${esc(f.name)}" maxlength="40" autocomplete="off" placeholder="Es. Ufficio Torino" ${e.name ? 'aria-invalid="true" aria-describedby="e-o-name"' : ''}>
      ${e.name ? `<p class="err" id="e-o-name">${e.name}</p>` : ''}
    </div>
    <div class="field">
      <label class="lbl" for="o-short">Sigla <span>(nel calendario del mese)</span></label>
      <input class="input short" id="o-short" value="${esc(f.short)}" maxlength="3" autocomplete="off" autocapitalize="characters" placeholder="Es. TO" ${e.short ? 'aria-invalid="true" aria-describedby="e-o-short"' : ''}>
      ${e.short ? `<p class="err" id="e-o-short">${e.short}</p>` : ''}
    </div>
    <div class="row">
      <button class="btn primary" type="submit" id="o-save" ${S.busy ? 'disabled' : ''}>${f.id ? 'Salva modifiche' : 'Aggiungi ufficio'}</button>
      <button class="btn" type="button" data-act="canceloffice" id="o-cancel">Annulla</button>
    </div>
  </form>`;
}

function officesHtml() {
  const offices = [...S.offices].sort((a, b) => Boolean(a.archived_at) - Boolean(b.archived_at));
  return `<section class="day" id="offices">
    <h2 class="mhead">Uffici</h2>
    ${offices.length ? `<div class="list">${offices.map(officeRow).join('')}</div>` : '<p class="empty">Nessun ufficio. Aggiungi le sedi dove lavori, se ti servono.</p>'}
    ${!S.officesReady ? '' : S.officeForm ? officeFormHtml() : `<div><button class="btn wide" data-act="addoffice" id="add-office">${ICON.plus}Aggiungi ufficio</button></div>`}
    <p class="empty small">${S.officesReady
      ? "Gli uffici si scelgono in \"Dove lavori\" insieme a Smart working e Trasferta, che ci sono sempre. Un ufficio archiviato non si propone più ma resta nei giorni già segnati. Si può eliminare solo un ufficio mai usato."
      : 'Per aggiungere o modificare gli uffici va aggiornato il database (migrazione 0005).'}</p>
  </section>`;
}

export function renderTasks() {
  const app = document.getElementById('app');
  const open = S.tasks.filter(t => !t.done_at);
  const done = S.tasks.filter(t => t.done_at).sort((a, b) => b.done_at.localeCompare(a.done_at));
  const projects = [...S.projects].sort((a, b) => Boolean(a.archived_at) - Boolean(b.archived_at));
  keepFocus(() => {
    app.innerHTML = `
      <section class="day">
        <h2 class="mhead">Task aperte${open.length ? ` <span class="count">${open.length}</span>` : ''}</h2>
        ${open.length ? `<div class="list">${open.map(taskRow).join('')}</div>` : '<p class="empty">Nessuna task aperta. Si aggiungono quando registri le ore.</p>'}
      </section>
      ${done.length ? `<section class="day"><h2 class="mhead">Terminate</h2><div class="list">${done.map(taskRow).join('')}</div></section>` : ''}
      <section class="day" id="projects">
        <h2 class="mhead">Progetti</h2>
        ${projects.length ? `<div class="list">${projects.map(projectRow).join('')}</div>` : '<p class="empty">Nessun progetto. Aggiungine uno per registrare le ore.</p>'}
        ${S.projectForm ? projectFormHtml() : `<div><button class="btn wide" data-act="addproject" id="add-project">${ICON.plus}Aggiungi progetto</button></div>`}
        <p class="empty small">Un progetto archiviato non si propone più quando registri le ore, ma resta nei totali e nell'export. Si può eliminare solo un progetto senza task.</p>
      </section>
      ${officesHtml()}`;
  });
}

async function changeTask(action, w, code) {
  try {
    if (action === 'done') await store.setTaskDone(w, code, true);
    if (action === 'reopen') await store.setTaskDone(w, code, false);
    if (action === 'remove') await store.removeTask(w, code);
    await refreshTasks();
    S.draft = freshDraft();
    render();
    if (action === 'done') toast(`${code} terminata.`, async () => { await store.setTaskDone(w, code, false); await refreshTasks(); S.draft = freshDraft(); });
    if (action === 'reopen') toast(`${code} riaperta.`);
    if (action === 'remove') toast(`${code} eliminata.`);
  } catch { toast('Operazione non riuscita. Controlla la connessione e riprova.'); }
}

// Dopo ogni modifica ai progetti ricarica l'elenco e riprepara il modulo del giorno.
async function afterProjects() {
  await refreshProjects();
  if (S.editing === null) S.draft = freshDraft();
  render();
}

async function saveProject() {
  if (S.busy) return;
  const f = S.projectForm;
  const { errors, value } = validateProject(f, S.projects, f.id);
  f.errors = errors;
  if (Object.keys(errors).length) { render(); document.getElementById('p-name')?.focus(); return; }
  S.busy = true; render();
  try {
    if (f.id) await store.updateProject(f.id, value);
    else {
      const row = await store.addProject({ id: slugify(value.name, S.projects.map(p => p.id)), ...value });
      S.lastProject = row.id;
    }
    S.projectForm = null;
    S.busy = false;
    await afterProjects();
    toast(f.id ? `Progetto ${value.name} aggiornato.` : `Progetto ${value.name} aggiunto.`);
  } catch {
    S.busy = false; render();
    toast('Non sono riuscito a salvare il progetto. Controlla la connessione e riprova.');
  }
}

async function setArchived(id, archived) {
  const p = S.projects.find(x => x.id === id);
  try {
    await store.updateProject(id, { archived_at: archived ? new Date().toISOString() : null });
    await afterProjects();
    if (archived) toast(`${p.name} archiviato.`, async () => { await store.updateProject(id, { archived_at: null }); await afterProjects(); });
    else toast(`${p.name} ripristinato.`);
  } catch { toast('Operazione non riuscita. Controlla la connessione e riprova.'); }
}

async function removeProject(id) {
  const p = S.projects.find(x => x.id === id);
  try {
    await store.removeProject(id);
    if (S.lastProject === id) S.lastProject = null;
    await afterProjects();
    toast(`${p.name} eliminato.`);
  } catch { toast('Non posso eliminare un progetto con delle task: archivialo.'); }
}

async function saveOffice() {
  if (S.busy) return;
  const f = S.officeForm;
  const { errors, value } = validateOffice(f, S.offices, f.id);
  f.errors = errors;
  if (Object.keys(errors).length) { render(); document.getElementById(errors.name ? 'o-name' : 'o-short')?.focus(); return; }
  S.busy = true; render();
  try {
    if (f.id) await store.updateOffice(f.id, value);
    else await store.addOffice({ id: slugify(value.name, S.offices.map(o => o.id), 'ufficio'), ...value });
    S.officeForm = null;
    S.busy = false;
    await afterProjects();
    toast(f.id ? `Ufficio aggiornato: ${value.name}.` : `Ufficio aggiunto: ${value.name}.`);
  } catch {
    S.busy = false; render();
    toast("Non sono riuscito a salvare l'ufficio. Controlla la connessione e riprova.");
  }
}

async function setOfficeArchived(id, archived) {
  const o = S.offices.find(x => x.id === id);
  try {
    await store.updateOffice(id, { archived_at: archived ? new Date().toISOString() : null });
    await afterProjects();
    if (archived) toast(`Ufficio archiviato: ${o.name}.`, async () => { await store.updateOffice(id, { archived_at: null }); await afterProjects(); });
    else toast(`Ufficio ripristinato: ${o.name}.`);
  } catch { toast('Operazione non riuscita. Controlla la connessione e riprova.'); }
}

async function removeOffice(id) {
  const o = S.offices.find(x => x.id === id);
  try {
    await store.removeOffice(id);
    await afterProjects();
    toast(`Ufficio eliminato: ${o.name}.`);
  } catch (err) {
    toast(isNetworkError(err) ? 'Operazione non riuscita. Controlla la connessione e riprova.' : `${o.name} è già segnato in alcuni giorni: archivialo invece di eliminarlo.`);
  }
}

export const actions = {
  addoffice: () => {
    S.officeForm = { id: null, name: '', short: '', shortTouched: false, errors: {} };
    render();
    document.getElementById('o-name')?.focus();
  },
  editoffice: b => {
    const o = S.offices.find(x => x.id === b.dataset.id);
    S.officeForm = { id: o.id, name: o.name, short: o.short, shortTouched: true, errors: {} };
    render();
    document.getElementById('o-name')?.focus();
  },
  canceloffice: () => { S.officeForm = null; render(); },
  archiveoffice: b => setOfficeArchived(b.dataset.id, true),
  restoreoffice: b => setOfficeArchived(b.dataset.id, false),
  deloffice: b => removeOffice(b.dataset.id),
  edittitle: b => {
    const t = S.tasks.find(x => x.who === b.dataset.who && x.code === b.dataset.code);
    S.taskEdit = { who: t.who, code: t.code, title: t.title || '', functional: t.functional || '', estimate: t.estimate ? fmt(t.estimate) : '', errors: {} };
    render();
    document.getElementById('t-title')?.focus();
  },
  canceltitle: () => { S.taskEdit = null; render(); },
  donetask: b => changeTask('done', b.dataset.who, b.dataset.code),
  reopentask: b => changeTask('reopen', b.dataset.who, b.dataset.code),
  deltask: b => changeTask('remove', b.dataset.who, b.dataset.code),
  addproject: () => {
    const used = new Set(S.projects.filter(p => !p.archived_at).map(p => p.color));
    S.projectForm = { id: null, name: '', color: (COLORS.find(c => !used.has(c.id)) || COLORS[0]).id, errors: {} };
    render();
    document.getElementById('p-name')?.focus();
  },
  editproject: b => {
    const p = S.projects.find(x => x.id === b.dataset.id);
    S.projectForm = { id: p.id, name: p.name, color: p.color, errors: {} };
    render();
    document.getElementById('p-name')?.focus();
  },
  cancelproject: () => { S.projectForm = null; render(); },
  archiveproject: b => setArchived(b.dataset.id, true),
  restoreproject: b => setArchived(b.dataset.id, false),
  delproject: b => removeProject(b.dataset.id)
};

export function onInput(t) {
  if (t.id === 'p-name' && S.projectForm) S.projectForm.name = t.value;
  // La sigla segue il nome finché non la si scrive a mano.
  if (t.id === 'o-name' && S.officeForm) {
    S.officeForm.name = t.value;
    if (!S.officeForm.shortTouched) {
      S.officeForm.short = officeShort(t.value);
      const el = document.getElementById('o-short');
      if (el) el.value = S.officeForm.short;
    }
  }
  if (t.id === 'o-short' && S.officeForm) { S.officeForm.short = t.value.toUpperCase(); S.officeForm.shortTouched = true; }
  if (t.id === 't-title' && S.taskEdit) S.taskEdit.title = t.value;
  if (t.id === 't-func' && S.taskEdit) S.taskEdit.functional = t.value;
  if (t.id === 't-est' && S.taskEdit) S.taskEdit.estimate = t.value;
}
export function onChange(t) {
  if (t.name === 'pcolor' && S.projectForm) S.projectForm.color = t.value;
}
export const onSubmit = { 'project-form': saveProject, 'title-form': saveDetails, 'office-form': saveOffice };
