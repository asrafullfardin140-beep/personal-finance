const SUPABASE_URL = 'https://bhmrawvthetzcajnsgmo.supabase.co';
const SUPABASE_KEY = 'sb_publishable_kIavz3iqbiWm5ULa_S-zOA_I6q08NzU';
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const S = { types: [], opts: [], txs: [], view: 'add', month: 'all', q: '', fType: '', signup: false };
const $ = (s, r = document) => r.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => '৳' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthLabel = d => { const s = String(d).slice(0, 7); return MON[+s.slice(5, 7) - 1] + ' ' + s.slice(0, 4); };
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const fmtDate = d => { const [y, m, dd] = d.split('-'); return `${+dd} ${MON[+m - 1]} ${y}`; };
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 2200); }
const list = k => S.opts.filter(o => o.kind === k);
const active = k => list(k).filter(o => o.active);
const optionsHtml = (arr, sel, blank) => (blank ? `<option value="">${blank}</option>` : '') + arr.map(n => `<option ${n === sel ? 'selected' : ''}>${esc(n)}</option>`).join('');
const typeOf = n => S.types.find(t => t.name === n);

/* ---------- auth ---------- */
$('#authToggle').onclick = () => {
  S.signup = !S.signup;
  $('#authBtn').textContent = S.signup ? 'Create account' : 'Sign in';
  $('#authToggle').textContent = S.signup ? 'Have an account? Sign in' : 'First time? Create account';
};
$('#authForm').onsubmit = async e => {
  e.preventDefault();
  const email = $('#email').value.trim(), password = $('#password').value;
  $('#authMsg').textContent = '';
  const r = S.signup ? await sb.auth.signUp({ email, password }) : await sb.auth.signInWithPassword({ email, password });
  if (r.error) { $('#authMsg').textContent = r.error.message; return; }
  if (S.signup && !r.data.session) { $('#authMsg').textContent = 'Check your email to confirm, then sign in.'; return; }
  boot();
};

/* two-step: password + authenticator-app code, asked once per device (session is remembered) */
function showAuth(html) { $('#auth').classList.remove('hidden'); $('#app').classList.add('hidden'); $('#authForm').classList.toggle('hidden', !!html); $('#mfa').innerHTML = html || ''; }
async function mfaStep() {
  const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal.currentLevel === 'aal2') return true;
  const { data: f } = await sb.auth.mfa.listFactors();
  const factor = (f?.totp || []).find(x => x.status === 'verified');
  let factorId, setup = '';
  if (factor) { factorId = factor.id; }
  else {
    for (const u of (f?.all || []).filter(x => x.status !== 'verified')) await sb.auth.mfa.unenroll({ factorId: u.id });
    const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Finance ' + Date.now() });
    if (error) { $('#authMsg').textContent = error.message; return false; }
    factorId = data.id;
    setup = `<p>Scan this QR with Google Authenticator (or any authenticator app), then enter the 6-digit code.</p><img src="${data.totp.qr_code}" alt="QR" style="width:200px;align-self:center"><small style="word-break:break-all">Or enter key: <b>${esc(data.totp.secret)}</b></small>`;
  }
  return new Promise(resolve => {
    showAuth(`<h1>Verify it's you</h1>${setup || '<p>Enter the 6-digit code from your authenticator app.</p>'}
      <input id="mfaCode" inputmode="numeric" maxlength="6" placeholder="123456" autocomplete="one-time-code">
      <button class="primary" id="mfaBtn">Verify</button><button type="button" class="link" id="mfaOut">Sign out</button><p id="mfaMsg" class="msg"></p>`);
    $('#mfaOut').onclick = async () => { await sb.auth.signOut(); location.reload(); };
    $('#mfaBtn').onclick = async () => {
      const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: $('#mfaCode').value.trim() });
      if (error) { $('#mfaMsg').textContent = error.message; return; }
      showAuth(''); $('#auth').classList.add('hidden'); resolve(true);
    };
  });
}

async function boot() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { showAuth(''); return; }
  if (!(await mfaStep())) return;
  const { data: ok, error } = await sb.rpc('claim_ownership');
  if (error || !ok) {
    $('#auth').classList.remove('hidden'); $('#app').classList.add('hidden');
    $('#authMsg').textContent = 'This account is not the owner of this app.';
    await sb.auth.signOut(); return;
  }
  $('#auth').classList.add('hidden'); $('#app').classList.remove('hidden');
  await loadAll();
  render();
}

async function loadAll() {
  const [t, o] = await Promise.all([
    sb.from('tx_types').select('*').order('sort').order('name'),
    sb.from('options').select('*').order('sort').order('name')
  ]);
  S.types = t.data || []; S.opts = o.data || [];
  await loadTx();
}
async function loadTx() {
  let all = [], from = 0;
  for (;;) {
    const { data, error } = await sb.from('transactions_v').select('*').order('tx_date', { ascending: false }).order('created_at', { ascending: false }).range(from, from + 999);
    if (error) { toast(error.message); break; }
    all = all.concat(data); if (data.length < 1000) break; from += 1000;
  }
  S.txs = all;
}

/* ---------- navigation ---------- */
document.querySelectorAll('#nav button').forEach(b => b.onclick = () => { S.view = b.dataset.view; render(); window.scrollTo(0, 0); });
function render() {
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('active', b.dataset.view === S.view));
  ({ add: viewAdd, list: viewList, dash: viewDash, settings: viewSettings })[S.view]();
}

/* ---------- transaction form (add + edit) ---------- */
function formHtml(t) {
  t = t || { tx_type: 'Expense', tx_date: today(), amount: '', budget: 'Wants', area: 'Personal', expense_name: '', description: '', person: '', month_override: null };
  const types = S.types.filter(x => x.active || x.name === t.tx_type).map(x => x.name);
  const mo = t.month_override ? String(t.month_override).slice(0, 7) : '';
  return `
  <label>Amount (BDT)</label>
  <input id="f_amount" class="amount" inputmode="decimal" placeholder="0" value="${esc(t.amount)}">
  <label>Type</label>
  <div class="seg" id="f_types">${types.map(n => `<button type="button" data-v="${esc(n)}" class="${n === t.tx_type ? 'on' : ''}">${esc(n)}</button>`).join('')}</div>
  <div class="grid2">
    <div><label>Date</label><input id="f_date" type="date" value="${esc(t.tx_date)}"></div>
    <div><label>Person</label><select id="f_person">${optionsHtml(active('person').map(o => o.name), t.person, '—')}</select></div>
  </div>
  <label>Expense name (category)</label>
  <select id="f_exp">${optionsHtml(active('expense').map(o => o.name), t.expense_name, '—')}</select>
  <div class="grid2">
    <div><label>Budget category</label><select id="f_budget">${optionsHtml(active('budget').map(o => o.name), t.budget, '—')}</select></div>
    <div><label>Area</label><select id="f_area">${optionsHtml(active('area').map(o => o.name), t.area, '—')}</select></div>
  </div>
  <label>Description</label>
  <input id="f_desc" value="${esc(t.description)}" placeholder="optional">
  <label>Month override (optional)</label>
  <input id="f_mo" type="month" value="${mo}">`;
}
function wireForm(root) {
  let type = $('#f_types .on', root)?.dataset.v || 'Expense';
  root.querySelectorAll('#f_types button').forEach(b => b.onclick = () => {
    root.querySelectorAll('#f_types button').forEach(x => x.classList.remove('on')); b.classList.add('on'); type = b.dataset.v;
    if (type !== 'Expense') {
      const setv = (id, v) => { const el = $(id, root); if ([...el.options].some(o => o.value === v)) el.value = v; };
      if (type === 'Savings/investment') { setv('#f_budget', 'Saving'); setv('#f_area', 'Saving'); }
      else if (type === 'I repaid someone' || type === 'I lent money to someone') { setv('#f_budget', type === 'I repaid someone' ? 'Needs' : 'Not applicable'); setv('#f_area', 'Loans & repayments'); }
      else { setv('#f_budget', 'Not applicable'); setv('#f_area', 'Not applicable'); }
    }
  });
  $('#f_exp', root).onchange = e => {
    const o = list('expense').find(x => x.name === e.target.value);
    if (type === 'Expense' && o) {
      if (o.default_budget) $('#f_budget', root).value = o.default_budget;
      if (o.default_area) $('#f_area', root).value = o.default_area;
    }
  };
  return () => {
    const amount = parseFloat(String($('#f_amount', root).value).replace(/[,৳\s]/g, ''));
    if (!(amount > 0)) { toast('Enter an amount'); return null; }
    const date = $('#f_date', root).value; if (!date) { toast('Pick a date'); return null; }
    const v = id => $(id, root).value || null;
    const mo = $('#f_mo', root).value;
    return { amount, tx_type: type, tx_date: date, person: v('#f_person'), expense_name: v('#f_exp'), budget: v('#f_budget'), area: v('#f_area'), description: v('#f_desc'), month_override: mo ? mo + '-01' : null };
  };
}

function viewAdd() {
  $('#main').innerHTML = `<h2>Add transaction</h2><div class="card" id="addCard">${formHtml()}<button class="primary" id="saveBtn" style="width:100%;margin-top:16px">Save</button></div>
  <h3>Recent</h3><div class="card" id="recent"></div>`;
  const get = wireForm($('#addCard'));
  $('#saveBtn').onclick = async () => {
    const row = get(); if (!row) return;
    const { error } = await sb.from('transactions').insert(row);
    if (error) return toast(error.message);
    toast('Saved'); await loadTx(); viewAdd();
  };
  $('#recent').innerHTML = S.txs.slice(0, 8).map(txRow).join('') || '<div class="t2">No transactions yet</div>';
  bindRows($('#recent'));
}

function txRow(t) {
  const c = Number(t.cash_effect);
  return `<div class="tx" data-id="${t.id}" style="cursor:pointer"><div><div class="t1">${esc(t.expense_name || t.tx_type)}${t.person ? ' · ' + esc(t.person) : ''}</div>
  <div class="t2">${fmtDate(t.tx_date)} · ${esc(t.tx_type)}${t.budget && t.budget !== 'Not applicable' ? ' · ' + esc(t.budget) : ''}${t.area && t.area !== 'Not applicable' ? ' · ' + esc(t.area) : ''}${t.description ? ' · ' + esc(t.description) : ''}</div></div>
  <div class="amt ${c < 0 ? 'neg' : c > 0 ? 'pos' : 'zero'}">${c === 0 ? money(t.amount) : (c < 0 ? '−' : '+') + money(Math.abs(c))}</div></div>`;
}
function bindRows(root) { root.querySelectorAll('.tx').forEach(r => r.onclick = () => editTx(r.dataset.id)); }

function openSheet(html) { $('#sheetBody').innerHTML = html; $('#sheet').classList.remove('hidden'); }
function closeSheet() { $('#sheet').classList.add('hidden'); }
$('#sheet').onclick = e => { if (e.target.id === 'sheet') closeSheet(); };

function editTx(id) {
  const t = S.txs.find(x => x.id === id); if (!t) return;
  openSheet(`<h3>Edit transaction</h3>${formHtml(t)}
  <div class="row" style="margin-top:16px"><button class="danger" id="delBtn">Delete</button><span class="grow"></span><button id="cancelBtn">Cancel</button><button class="primary" id="updBtn">Save</button></div>
  ${t.review_note ? `<p class="t2" style="margin-top:12px;font-size:12px;color:var(--mut)">Note: ${esc(t.review_note.slice(0, 300))}</p>` : ''}`);
  const root = $('#sheetBody'); const get = wireForm(root);
  $('#cancelBtn').onclick = closeSheet;
  $('#updBtn').onclick = async () => {
    const row = get(); if (!row) return;
    const { error } = await sb.from('transactions').update(row).eq('id', id);
    if (error) return toast(error.message);
    closeSheet(); toast('Updated'); await loadTx(); render();
  };
  $('#delBtn').onclick = async () => {
    if (!confirm('Delete this transaction permanently?')) return;
    const { error } = await sb.from('transactions').delete().eq('id', id);
    if (error) return toast(error.message);
    closeSheet(); toast('Deleted'); await loadTx(); render();
  };
}

/* ---------- list ---------- */
function months() { return [...new Set(S.txs.map(t => String(t.month).slice(0, 7)))].sort().reverse(); }
function viewList() {
  const ms = months();
  $('#main').innerHTML = `<h2>Transactions</h2>
  <div class="card"><div class="row">
    <select id="lm" style="width:auto"><option value="all">All months</option>${ms.map(m => `<option value="${m}" ${m === S.month ? 'selected' : ''}>${monthLabel(m)}</option>`).join('')}</select>
    <select id="lt" style="width:auto"><option value="">All types</option>${S.types.map(t => `<option ${t.name === S.fType ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>
    <input id="lq" class="grow" placeholder="Search…" value="${esc(S.q)}">
  </div></div><div class="card" id="rows"></div>`;
  const draw = () => {
    const q = S.q.toLowerCase();
    const rows = S.txs.filter(t => (S.month === 'all' || String(t.month).slice(0, 7) === S.month) && (!S.fType || t.tx_type === S.fType) &&
      (!q || [t.description, t.expense_name, t.person, t.tx_type, t.budget, t.area].some(x => (x || '').toLowerCase().includes(q))));
    const sum = rows.reduce((a, t) => a + Number(t.cash_effect), 0);
    $('#rows').innerHTML = `<div class="t2" style="margin-bottom:6px">${rows.length} entries · net ${money(sum)}</div>` + rows.slice(0, 300).map(txRow).join('') + (rows.length > 300 ? '<div class="t2">Showing first 300 — narrow the filter</div>' : '');
    bindRows($('#rows'));
  };
  $('#lm').onchange = e => { S.month = e.target.value; draw(); };
  $('#lt').onchange = e => { S.fType = e.target.value; draw(); };
  $('#lq').oninput = e => { S.q = e.target.value; draw(); };
  draw();
}

/* ---------- dashboard ---------- */
function agg(rows) {
  const r = { income: 0, other: 0, expense: 0, saving: 0, net: 0, byBudget: {}, byName: {} };
  for (const t of rows) {
    const a = Number(t.amount);
    r.net += Number(t.cash_effect);
    if (t.tx_type === 'Income') r.income += a;
    else if (t.tx_type === 'Expense') { r.expense += a; r.byBudget[t.budget || 'Unassigned'] = (r.byBudget[t.budget || 'Unassigned'] || 0) + a; r.byName[t.expense_name || 'Unspecified'] = (r.byName[t.expense_name || 'Unspecified'] || 0) + a; }
    else if (t.tx_type === 'Savings/investment') r.saving += a;
    else if (t.tx_type === 'Savings withdrawal') r.saving -= a;
    else if (t.treatment === 'Other money received') r.other += a;
  }
  return r;
}
const bars = (obj, color) => { const e = Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, 12); const mx = e[0]?.[1] || 1; return e.map(([k, v]) => `<div class="bar"><span class="n" title="${esc(k)}">${esc(k)}</span><span class="b"><i style="width:${v / mx * 100}%;background:${color}"></i></span><span class="v">${money(v)}</span></div>`).join('') || '<div class="t2">No data</div>'; };
function viewDash() {
  const ms = months();
  if (S.month === 'all' && ms.length) S.month = ms[0];
  const rows = S.txs.filter(t => S.month === 'all' || String(t.month).slice(0, 7) === S.month);
  const a = agg(rows), all = agg(S.txs);
  const last = ms.slice(0, 12).reverse().map(m => [m, agg(S.txs.filter(t => String(t.month).slice(0, 7) === m))]);
  const mx = Math.max(1, ...last.flatMap(([, x]) => [x.income, x.expense]));
  $('#main').innerHTML = `<div class="row" style="margin-bottom:12px"><h2 class="grow" style="margin:0">Dashboard</h2>
  <select id="dm" style="width:auto"><option value="all" ${S.month === 'all' ? 'selected' : ''}>All time</option>${ms.map(m => `<option value="${m}" ${m === S.month ? 'selected' : ''}>${monthLabel(m)}</option>`).join('')}</select></div>
  <div class="stats">
    <div class="stat"><small>Earned income</small><b class="pos">${money(a.income)}</b></div>
    <div class="stat"><small>Expenses</small><b class="neg">${money(a.expense)}</b></div>
    <div class="stat"><small>Saved (net)</small><b>${money(a.saving)}</b></div>
    <div class="stat"><small>Other money received</small><b>${money(a.other)}</b></div>
    <div class="stat"><small>Net cash change</small><b class="${a.net < 0 ? 'neg' : 'pos'}">${money(a.net)}</b></div>
    <div class="stat"><small>Cash balance (all entries)</small><b>${money(all.net)}</b></div>
  </div>
  <div class="card"><h3>Income vs expense · last 12 months</h3><div class="trend">${last.map(([m, x]) => `<div class="pair"><i style="height:${x.income / mx * 100}%;background:#16a34a"></i><i style="height:${x.expense / mx * 100}%;background:#dc2626"></i><span>${MON[+m.slice(5) - 1]}</span></div>`).join('')}</div>
  <div class="t2" style="font-size:12px;color:var(--mut)">Green = income · Red = expense</div></div>
  <div class="card"><h3>By budget category</h3>${bars(a.byBudget, '#2563eb')}</div>
  <div class="card"><h3>Top expense names</h3>${bars(a.byName, '#7c3aed')}</div>`;
  $('#dm').onchange = e => { S.month = e.target.value; viewDash(); };
}

/* ---------- settings ---------- */
const KINDS = [['budget', 'Budget categories'], ['area', 'Areas'], ['expense', 'Expense names'], ['person', 'People']];
function viewSettings() {
  $('#main').innerHTML = `<h2>Settings</h2>
  ${KINDS.map(([k, label]) => `<div class="card" data-kind="${k}"><h3>${label}</h3><div class="optlist">${list(k).map(o => optRow(o, k)).join('')}</div>
    <div class="row" style="margin-top:10px"><input class="newName grow" placeholder="Add new…"><button class="primary addOpt">Add</button></div></div>`).join('')}
  <div class="card"><h3>Transaction types</h3>${S.types.map(t => `<div class="opt ${t.active ? '' : 'off'}"><span class="nm">${esc(t.name)} <small style="color:var(--mut)">(${t.cash_sign > 0 ? 'cash in' : t.cash_sign < 0 ? 'cash out' : 'no cash effect'}${t.earned_income ? ', earned income' : ''})</small></span>
    <button class="sm tgType" data-n="${esc(t.name)}">${t.active ? 'Hide' : 'Show'}</button></div>`).join('')}
    <div class="row" style="margin-top:10px"><input id="ntName" class="grow" placeholder="New type name"><select id="ntSign" style="width:auto"><option value="-1">Cash out</option><option value="1">Cash in</option><option value="0">No cash effect</option></select><button class="primary" id="ntAdd">Add</button></div></div>
  <div class="card"><h3>Data</h3><div class="row"><button id="exportBtn">Export CSV</button><label class="row" style="margin:0"><input id="importFile" type="file" accept=".csv" style="display:none"><span class="sm" style="border:1px solid var(--line);padding:8px 12px;border-radius:10px;cursor:pointer">Import CSV…</span></label></div>
    <p class="t2" style="color:var(--mut);font-size:12px">${S.txs.length} transactions stored.</p></div>
  <div class="card"><button id="outBtn" class="danger">Sign out</button></div>`;
  document.querySelectorAll('.card[data-kind]').forEach(card => {
    const kind = card.dataset.kind;
    $('.addOpt', card).onclick = async () => {
      const name = $('.newName', card).value.trim(); if (!name) return;
      const { error } = await sb.from('options').insert({ kind, name, sort: list(kind).length + 1 });
      if (error) return toast(error.message.includes('duplicate') ? 'Already exists' : error.message);
      await loadAll(); viewSettings();
    };
    card.querySelectorAll('.opt').forEach(row => {
      const id = +row.dataset.id, o = S.opts.find(x => x.id === id);
      $('.ren', row).onclick = async () => {
        const nn = prompt('Rename to:', o.name); if (!nn || nn.trim() === o.name) return;
        const col = { budget: 'budget', area: 'area', expense: 'expense_name', person: 'person' }[kind];
        const { error } = await sb.from('options').update({ name: nn.trim() }).eq('id', id);
        if (error) return toast(error.message);
        await sb.from('transactions').update({ [col]: nn.trim() }).eq(col, o.name);
        await loadAll(); viewSettings(); toast('Renamed');
      };
      $('.del', row).onclick = async () => {
        const col = { budget: 'budget', area: 'area', expense: 'expense_name', person: 'person' }[kind];
        const { count } = await sb.from('transactions').select('id', { count: 'exact', head: true }).eq(col, o.name);
        if (count > 0) {
          if (!confirm(`"${o.name}" is used by ${count} transactions. Hide it from dropdowns? (history is kept)`)) return;
          await sb.from('options').update({ active: !o.active }).eq('id', id);
        } else {
          if (!confirm(`Delete "${o.name}"?`)) return;
          await sb.from('options').delete().eq('id', id);
        }
        await loadAll(); viewSettings();
      };
      const db = $('.dB', row), da = $('.dA', row);
      if (db) db.onchange = async () => { await sb.from('options').update({ default_budget: db.value || null }).eq('id', id); await loadAll(); toast('Saved'); };
      if (da) da.onchange = async () => { await sb.from('options').update({ default_area: da.value || null }).eq('id', id); await loadAll(); toast('Saved'); };
    });
  });
  document.querySelectorAll('.tgType').forEach(b => b.onclick = async () => { const t = typeOf(b.dataset.n); await sb.from('tx_types').update({ active: !t.active }).eq('name', t.name); await loadAll(); viewSettings(); });
  $('#ntAdd').onclick = async () => {
    const name = $('#ntName').value.trim(); if (!name) return;
    const sign = +$('#ntSign').value;
    const { error } = await sb.from('tx_types').insert({ name, cash_sign: sign, treatment: name, sort: S.types.length + 1 });
    if (error) return toast(error.message);
    await loadAll(); viewSettings();
  };
  $('#exportBtn').onclick = exportCsv;
  $('#importFile').onchange = e => importCsv(e.target.files[0]);
  $('#outBtn').onclick = async () => { await sb.auth.signOut(); location.reload(); };
}
function optRow(o, kind) {
  const defs = kind === 'expense' ? `<select class="dB" title="Default budget">${optionsHtml(active('budget').map(x => x.name), o.default_budget, 'budget?')}</select><select class="dA" title="Default area">${optionsHtml(active('area').map(x => x.name), o.default_area, 'area?')}</select>` : '';
  return `<div class="opt ${o.active ? '' : 'off'}" data-id="${o.id}"><span class="nm">${esc(o.name)}</span>${defs}<button class="sm ren">Rename</button><button class="sm danger del">${o.active ? 'Remove' : 'Restore'}</button></div>`;
}

/* ---------- CSV export / import ---------- */
function csvCell(v) { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
function exportCsv() {
  const cols = ['tx_date', 'amount', 'tx_type', 'budget', 'area', 'expense_name', 'description', 'person', 'month', 'cash_effect', 'source', 'review_note'];
  const out = [cols.join(',')].concat(S.txs.map(t => cols.map(c => csvCell(t[c])).join(','))).join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([out], { type: 'text/csv' })); a.download = 'finance-export.csv'; a.click();
}
function parseCsv(text) {
  const rows = []; let r = [], c = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { r.push(c); c = ''; }
    else if (ch === '\n') { r.push(c); rows.push(r); r = []; c = ''; }
    else if (ch !== '\r') c += ch;
  }
  if (c || r.length) { r.push(c); rows.push(r); }
  return rows;
}
async function importCsv(file) {
  if (!file) return;
  if (S.txs.length && !confirm(`You already have ${S.txs.length} transactions. Importing adds more and may create duplicates. Continue?`)) return;
  const rows = parseCsv((await file.text()).replace(/^\uFEFF/, ''));
  const hi = rows.findIndex(r => r[0] === 'Date' && r[1] === 'Amount');
  if (hi < 0) return toast('Header row (Date, Amount…) not found');
  const mIdx = Object.fromEntries(MON.map((m, i) => [m, i + 1]));
  const out = [];
  for (const r of rows.slice(hi + 1)) {
    const m = /^(\d+)-([A-Za-z]{3})-(\d{4})$/.exec((r[0] || '').trim()); if (!m) continue;
    const amount = parseFloat((r[1] || '').replace(/[৳,\s]/g, '')); if (!(amount > 0)) continue;
    const mo = /^([A-Za-z]{3}) (\d{4})$/.exec((r[8] || '').trim());
    out.push({
      tx_date: `${m[3]}-${String(mIdx[m[2]]).padStart(2, '0')}-${m[1].padStart(2, '0')}`, amount,
      tx_type: r[2].trim(), budget: r[3] || null, area: r[4] || null, expense_name: r[5] || null,
      description: r[6] || null, person: r[7] || null,
      month_override: mo ? `${mo[2]}-${String(mIdx[mo[1]]).padStart(2, '0')}-01` : null,
      source: r[9] || null, review_note: (r[10] || '').slice(0, 600) || null
    });
  }
  if (!out.length) return toast('No transactions found');
  // make sure every type / option exists
  const known = new Set(S.types.map(t => t.name));
  const missing = [...new Set(out.map(o => o.tx_type))].filter(n => !known.has(n));
  if (missing.length) { toast('Unknown types: ' + missing.join(', ')); return; }
  const need = [];
  const chk = (kind, col) => [...new Set(out.map(o => o[col]).filter(Boolean))].forEach(n => { if (!list(kind).some(x => x.name === n)) need.push({ kind, name: n }); });
  chk('budget', 'budget'); chk('area', 'area'); chk('expense', 'expense_name'); chk('person', 'person');
  if (need.length) await sb.from('options').insert(need);
  for (let i = 0; i < out.length; i += 200) {
    const { error } = await sb.from('transactions').insert(out.slice(i, i + 200));
    if (error) { toast('Import failed: ' + error.message); return; }
  }
  await loadAll(); toast(`Imported ${out.length} transactions`); S.month = 'all'; S.view = 'list'; render();
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT') { $('#app').classList.add('hidden'); $('#auth').classList.remove('hidden'); } });
boot();
