'use strict';

const API = 'api.php';
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let students = [], specs = [], criteria = [];

/* ---------- Appel de l'API ---------- */
async function api(action, table = '', body = null, extra = '') {
  const url = `${API}?action=${action}${table ? `&table=${table}` : ''}${extra}`;
  const opts = body
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
    : {};
  const res = await fetch(url, opts);
  let data;
  try { data = await res.json(); }
  catch { throw new Error('Réponse invalide : vérifiez que api.php et MySQL fonctionnent.'); }
  if (!data.ok) throw new Error(data.error || 'Erreur inconnue');
  return data;
}

/* ---------- Message (toast) ---------- */
let toastTimer;
function toast(msg, ok = true) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; document.body.append(t); }
  t.textContent = msg;
  t.className = 'toast show' + (ok ? '' : ' error');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.className = 'toast'), 3000);
}

/* ---------- Chargement des données ---------- */
async function refresh() {
  const [s, p, c] = await Promise.all([
    api('list', 'students'), api('list', 'specializations'), api('list', 'criteria'),
  ]);
  students = s.data; specs = p.data; criteria = c.data;
  renderStudents(); renderSpecs(); renderCriteria(); fillSelects();
  await buildGrid();
}

const actions = (id) =>
  `<button type="button" class="btn ghost" data-act="edit" data-id="${id}">Modifier</button>
   <button type="button" class="btn danger" data-act="del" data-id="${id}">Supprimer</button>`;

function renderStudents() {
  $('#studentsBody').innerHTML = students.map((s) =>
    `<tr><td>${esc(s.first_name)} ${esc(s.last_name)}</td><td>${esc(s.email)}</td>
     <td>${esc(s.general_average)}</td><td>${actions(s.id)}</td></tr>`).join('')
    || '<tr><td colspan="4">Aucun étudiant.</td></tr>';
}

function renderSpecs() {
  $('#specsBody').innerHTML = specs.map((s) =>
    `<tr><td>${esc(s.code)}</td><td>${esc(s.name)}</td><td>${actions(s.id)}</td></tr>`).join('')
    || '<tr><td colspan="3">Aucune spécialisation.</td></tr>';
}

function renderCriteria() {
  $('#criteriaBody').innerHTML = criteria.map((c) =>
    `<tr><td>${esc(c.name)}</td><td>${c.type === 'minimize' ? 'Minimiser' : 'Maximiser'}</td>
     <td>${esc(c.weight)}</td><td>${actions(c.id)}</td></tr>`).join('')
    || '<tr><td colspan="4">Aucun critère.</td></tr>';
  const sum = criteria.reduce((a, c) => a + parseFloat(c.weight), 0);
  const ok = Math.abs(sum - 1) < 0.001;
  $('#weightSum').textContent = `Somme des poids : ${sum.toFixed(2)} ${ok ? '✓' : '— doit être égale à 1'}`;
  $('#weightSum').style.color = ok ? 'var(--cyan)' : 'var(--danger)';
}

function fillSelects() {
  const opts = students.map((s) =>
    `<option value="${s.id}">${esc(s.first_name)} ${esc(s.last_name)}</option>`).join('')
    || '<option value="">— aucun étudiant —</option>';
  for (const id of ['#studentEval', '#studentCalc']) {
    const el = $(id), old = el.value;
    el.innerHTML = opts;
    if (old) el.value = old;
  }
}

/* ---------- Modifier / Supprimer (délégation d'événements) ---------- */
function bind(tbody, table, getList, fields) {
  $(tbody).addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    const id = +b.dataset.id;
    const row = getList().find((r) => +r.id === id);
    try {
      if (b.dataset.act === 'del') {
        if (!confirm('Supprimer cet élément ?')) return;
        await api('delete', table, { id });
        toast('Supprimé');
      } else {
        const upd = { id };
        for (const [f, label] of fields) {
          const v = prompt(label, row[f]);
          if (v === null) return;
          upd[f] = v.trim();
        }
        await api('update', table, upd);
        toast('Modifié');
      }
      await refresh();
    } catch (err) { toast(err.message, false); }
  });
}
bind('#studentsBody', 'students', () => students,
  [['first_name', 'Prénom'], ['last_name', 'Nom'], ['email', 'Email'], ['general_average', 'Moyenne (0 à 20)']]);
bind('#specsBody', 'specializations', () => specs,
  [['code', 'Code'], ['name', 'Spécialisation']]);
bind('#criteriaBody', 'criteria', () => criteria,
  [['name', 'Critère'], ['weight', 'Poids (0 à 1)'], ['type', 'Type (maximize ou minimize)']]);

/* ---------- Formulaires d'ajout ---------- */
function onAdd(form, table, getBody, msg) {
  $(form).addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('add', table, getBody());
      e.target.reset();
      toast(msg);
      await refresh();
    } catch (err) { toast(err.message, false); }
  });
}
onAdd('#first', 'students', () => ({
  first_name: $('#firstName').value.trim(), last_name: $('#lastName').value.trim(),
  email: $('#email').value.trim(), general_average: $('#avg').value,
}), 'Étudiant ajouté');

onAdd('#second', 'specializations', () => ({
  code: $('#specCode').value.trim() || `P${specs.length + 1}`,
  name: $('#newSpec').value.trim(),
}), 'Spécialisation ajoutée');

onAdd('#third', 'criteria', () => ({
  name: $('#course').value.trim(), weight: $('#weight').value, type: $('#type').value,
}), 'Critère ajouté');

/* ---------- Étape 4 : grille d'évaluation ---------- */
async function buildGrid() {
  const sid = $('#studentEval').value, box = $('#evalGrid');
  if (!sid || !specs.length || !criteria.length) {
    box.innerHTML = '<p class="hint">Ajoutez d\'abord un étudiant, des spécialisations et des critères.</p>';
    return;
  }
  const { data } = await api('get_evaluations', '', null, `&student_id=${sid}`);
  const saved = {};
  data.forEach((e) => (saved[`${e.specialization_id}-${e.criterion_id}`] = e.score));

  const head = criteria.map((c) =>
    `<th>${esc(c.name)}<br><small>${c.type === 'minimize' ? '↓ min' : '↑ max'}</small></th>`).join('');
  const body = specs.map((s) => {
    const cells = criteria.map((c) =>
      `<td><input class="score" type="number" min="1" max="10" required
        data-s="${s.id}" data-c="${c.id}" value="${saved[`${s.id}-${c.id}`] ?? ''}"></td>`).join('');
    return `<tr><td>${esc(s.code)} · ${esc(s.name)}</td>${cells}</tr>`;
  }).join('');
  box.innerHTML = `<div class="table-wrap"><table>
    <thead><tr><th>Spécialisation</th>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}
$('#studentEval').addEventListener('change', () => buildGrid().catch((e) => toast(e.message, false)));

$('#fourth').addEventListener('submit', async (e) => {
  e.preventDefault();
  const sid = +$('#studentEval').value;
  if (!sid) return toast('Choisissez un étudiant.', false);
  const scores = [...document.querySelectorAll('#evalGrid input.score')].map((i) => ({
    specialization_id: +i.dataset.s, criterion_id: +i.dataset.c, score: +i.value,
  }));
  if (!scores.length) return toast('Rien à enregistrer.', false);
  try {
    await api('save_evaluations', '', { student_id: sid, scores });
    toast('Évaluations enregistrées');
  } catch (err) { toast(err.message, false); }
});

$('#delEval').addEventListener('click', async () => {
  const sid = +$('#studentEval').value;
  if (!sid) return toast('Choisissez un étudiant.', false);
  if (!confirm('Supprimer toutes les évaluations de cet étudiant ?')) return;
  try {
    await api('delete_evaluations', '', { student_id: sid });
    toast('Évaluations supprimées');
    await buildGrid();
  } catch (err) { toast(err.message, false); }
});

/* ---------- Étape 5 : calcul et classement ---------- */
$('#calcBtn').addEventListener('click', async () => {
  const sid = $('#studentCalc').value;
  if (!sid) return toast('Choisissez un étudiant.', false);
  try {
    renderResult(await api('calculate', '', null, `&student_id=${sid}`));
  } catch (err) {
    $('#result').innerHTML = '';
    toast(err.message, false);
  }
});

function renderResult(r) {
  const top = r.recommendation.map((x) => esc(x.name)).join(' & ');
  const banner = r.tie_at_top
    ? `⚖️ Égalité en tête : ${top}`
    : `🏆 Spécialisation recommandée : ${top}`;
  const rows = r.ranking.map((x) => `
    <tr>
      <td>${x.rank}${x.is_tie ? ' <span class="chip">égalité</span>' : ''}</td>
      <td>${esc(x.code)} · ${esc(x.name)}</td>
      <td><div class="score-cell"><div class="bar"><span style="width:${(x.total_score * 100).toFixed(1)}%"></span></div>
        ${x.total_score.toFixed(4)}</div></td>
    </tr>`).join('');
  $('#result').innerHTML = `
    <div class="banner ${r.tie_at_top ? 'tie' : ''}">${banner}</div>
    ${r.warning ? `<p class="hint">⚠️ ${esc(r.warning)}</p>` : ''}
    <div class="table-wrap"><table>
      <thead><tr><th>Rang</th><th>Specializations</th><th>Score</th></tr></thead>
      <tbody>${rows}</tbody></table></div>`;
}

/* ---------- Navigation latérale : lien actif ---------- */
const links = document.querySelectorAll('.side-nav a');
const io = new IntersectionObserver((entries) => {
  entries.forEach((e) => {
    if (e.isIntersecting) {
      links.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#' + e.target.id));
    }
  });
}, { rootMargin: '-40% 0px -50% 0px' });
document.querySelectorAll('section.card').forEach((s) => io.observe(s));

/* ---------- Démarrage ---------- */
refresh().catch((err) => toast(err.message, false));
