const SUPABASE_URL = 'https://bhmrawvthetzcajnsgmo.supabase.co';
const SUPABASE_KEY = 'sb_publishable_kIavz3iqbiWm5ULa_S-zOA_I6q08NzU';
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const S = { types: [], opts: [], txs: [], targets: [], bills: [], settings: {}, view: 'home', addKind: 'spent', listMonth: 'all', dashPeriod: null, q: '', fType: '', signup: false, mixRange: 3 };
const $ = (s, r = document) => r.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => (n < 0 ? '−' : '') + '৳' + Math.abs(Math.round(Number(n || 0))).toLocaleString('en-IN');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthLabel = m => MON[+String(m).slice(5, 7) - 1] + ' ' + String(m).slice(0, 4);
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const ym = d => String(d).slice(0, 7);
const addMonths = (m, n) => { let y = +m.slice(0, 4), mo = +m.slice(5, 7) - 1 + n; y += Math.floor(mo / 12); mo = ((mo % 12) + 12) % 12; return `${y}-${String(mo + 1).padStart(2, '0')}`; };
const daysInMonth = m => new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate();
const fmtDate = d => { const [y, m, dd] = d.split('-'); return `${+dd} ${MON[+m - 1]} ${y}`; };
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 2400); }
const list = k => S.opts.filter(o => o.kind === k);
const active = k => list(k).filter(o => o.active);
const optionsHtml = (arr, sel, blank) => (blank != null ? `<option value="">${blank}</option>` : '') + arr.map(n => `<option ${n === sel ? 'selected' : ''}>${esc(n)}</option>`).join('');
const typeOf = n => S.types.find(t => t.name === n);
const isEarned = name => !!typeOf(name)?.earned_income;
const signOf = name => typeOf(name)?.cash_sign ?? 0;
const SPEND = ['Needs', 'Wants', 'Sadakah'];
const SAVE = ['Saving', 'Investment'];
const COMMON = ['Expense', 'Business income', 'Income', 'Savings/investment', 'Other money received', 'I repaid someone'];

/* ================= budget engine ================= */
const txMonth = t => ym(t.month || t.month_override || t.tx_date);
const fundsMonth = t => t.budget_month ? ym(t.budget_month) : addMonths(txMonth(t), 1);
/* spending paid out of savings is one entry: it is the expense, and it also lowers cash savings */
const fromSavings = t => t.tx_type === 'Expense' && t.paid_from === 'Savings';
const takesFromSavings = t => t.tx_type === 'Savings withdrawal' || fromSavings(t);
/* a loan bill can be recorded as "I repaid someone", or as an Expense in the loans area to the same person */
const isLoanPaid = (t, b) => b.match_type === 'I repaid someone' && !!b.match_person && t.tx_type === 'Expense' && t.area === 'Loans & repayments';
function budget(m) {
  const base = S.txs.filter(t => isEarned(t.tx_type) && fundsMonth(t) === m).reduce((a, t) => a + +t.amount, 0);
  const rows = S.txs.filter(t => txMonth(t) === m);
  const actual = {};
  for (const t of S.targets) actual[t.category] = 0;
  for (const t of rows) {
    if (signOf(t.tx_type) < 0 && t.budget && t.budget in actual) actual[t.budget] += +t.amount;
    if (takesFromSavings(t)) actual.Saving = (actual.Saving || 0) - +t.amount;
  }
  const cats = S.targets.map(t => {
    const goal = base * t.pct / 100, act = actual[t.category] || 0;
    return { cat: t.category, pct: +t.pct, goal, act, left: goal - act, ratio: goal > 0 ? act / goal : (act > 0 ? 9 : 0), save: SAVE.includes(t.category) };
  });
  const bills = S.bills.filter(b => b.active).map(b => {
    const paid = rows.filter(t => (t.tx_type === b.match_type || isLoanPaid(t, b)) && (!b.match_expense || t.expense_name === b.match_expense) && (!b.match_person || (t.person || '').toLowerCase() === b.match_person.toLowerCase())).reduce((a, t) => a + +t.amount, 0);
    return { ...b, paid, due: Math.max(0, +b.expected - paid), status: paid >= +b.expected * 0.95 ? 'paid' : paid > 0 ? 'part' : 'due' };
  });
  const unpaid = bills.reduce((a, b) => a + b.due, 0);
  const spent = cats.filter(c => !c.save).reduce((a, c) => a + c.act, 0);
  // money left this month: income + money taken from savings + other money in − everything that went out
  const left = rows.reduce((a, t) => { const s = signOf(t.tx_type); return a + (isEarned(t.tx_type) || fromSavings(t) ? 0 : s * +t.amount); }, base);
  // saving goals not reached yet, by what was put in (taking money out later does not raise the goal again)
  const putIn = cat => rows.filter(t => t.tx_type === 'Savings/investment' && t.budget === cat).reduce((a, t) => a + +t.amount, 0);
  const saveLeft = cats.filter(c => c.save).reduce((a, c) => a + Math.max(0, c.goal - putIn(c.cat)), 0);
  const safe = left - unpaid - saveLeft;
  const wants = cats.find(c => c.cat === 'Wants');
  const cur = ym(today());
  const daysLeft = m === cur ? daysInMonth(m) - +today().slice(8) + 1 : m > cur ? daysInMonth(m) : 0;
  return { m, base, cats, bills, unpaid, spent, left, safe, wants, daysLeft, rows };
}
/* savings: cash balance + gold holdings (grams, what you paid, where it is) */
const SAVE_TYPES = ['Savings/investment', 'Savings withdrawal', 'Savings correction'];
const GOLD_WHERE = ['In the app', 'Collected', 'At home', 'Other'];
function savingsStatus() {
  let cash = 0;
  const gold = { bought: 0, out: 0, paid: 0, fees: 0, buys: [], where: {}, noGrams: 0 };
  for (const t of S.txs) {
    if (fromSavings(t)) { cash -= +t.amount; continue; }
    if (!SAVE_TYPES.includes(t.tx_type)) continue;
    const put = t.tx_type === 'Savings/investment', a = +t.amount;
    if (t.expense_name !== 'Gold') { cash += put ? a : -a; continue; }
    const g = +t.grams || 0, w = t.kept_at || 'Not set';
    if (put) { gold.bought += g; gold.paid += a; gold.fees += +t.fee || 0; gold.buys.push(t); if (!g) gold.noGrams++; }
    else gold.out += g;
    gold.where[w] = (gold.where[w] || 0) + (put ? g : -g);
  }
  gold.grams = gold.bought - gold.out;
  gold.cost = gold.bought > 0 ? gold.paid * gold.grams / gold.bought : 0; // what you paid for the gold you still have
  gold.perGram = gold.bought > 0 ? (gold.paid - gold.fees) / gold.bought : 0;
  gold.buys.sort((a, b) => a.tx_date < b.tx_date ? -1 : 1);
  return { cash, gold, total: cash + gold.cost };
}
const fmtG = g => (Math.round(g * 10000) / 10000).toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 4 }) + 'g';
function bufferStatus() {
  const months = +(S.settings.buffer_months ?? 3);
  const target = months * S.bills.filter(b => b.active).reduce((a, b) => a + +b.expected, 0);
  const saved = S.txs.reduce((a, t) => a + (t.tx_type === 'Savings/investment' && t.budget === 'Saving' ? +t.amount : takesFromSavings(t) || t.tx_type === 'Savings correction' ? -t.amount : 0), 0);
  const invested = S.txs.reduce((a, t) => a + (t.tx_type === 'Savings/investment' && t.budget === 'Investment' ? +t.amount : 0), 0);
  return { months, target, saved, invested };
}
const barColor = c => c.save ? (c.ratio >= 1 ? '#16a34a' : '#2563eb') : c.ratio >= 1 ? '#dc2626' : c.ratio >= 0.8 ? '#f59e0b' : '#16a34a';
function catBar(c) {
  const w = Math.min(100, c.ratio * 100);
  const note = c.goal <= 0 ? `${money(c.act)} · no income set for this month` :
    c.save ? (c.left > 0 ? `${money(c.act)} of ${money(c.goal)} · ${money(c.left)} to go` : `${money(c.act)} · goal reached ✓`) :
    (c.left >= 0 ? `${money(c.act)} of ${money(c.goal)} · ${money(c.left)} left` : `${money(c.act)} of ${money(c.goal)} · <b class="neg">over by ${money(-c.left)}</b>`);
  return `<div class="bud"><div class="row"><b class="grow">${esc(c.cat)} <small class="mut">${c.pct}%</small></b><small>${note}</small></div>
  <div class="track"><i style="width:${w}%;background:${barColor(c)}"></i></div></div>`;
}

/* ================= auth: email code (password as backup), remembered per device ================= */
const APP_URL = location.origin + location.pathname;
const EMAIL_KEY = 'pf_email';
const A = { step: 'email', email: localStorage.getItem(EMAIL_KEY) || '', msg: '', ok: false, cooldownUntil: 0 };
function friendly(err) {
  const m = (err && err.message) || String(err);
  if (/Signups not allowed|Database error saving new user|Sign-ups are closed|User not found/i.test(m)) return 'This email is not registered for this app. Use your own email.';
  if (/rate limit|too many|security purposes|after \d+ seconds/i.test(m)) return 'Please wait a little before asking for another code (email is limited to a few per hour). You can also use "Sign in with password".';
  if (/Token has expired|invalid|otp_expired/i.test(m)) return 'Wrong or expired code. Check the newest email, or tap "Send a new code".';
  if (/Invalid login credentials/i.test(m)) return 'Wrong email or password.';
  if (/Email not confirmed/i.test(m)) return 'Email not confirmed. Use "Email me a sign-in link" instead — it confirms it automatically.';
  return esc(m);
}
function showAuth() { $('#auth').classList.remove('hidden'); $('#app').classList.add('hidden'); drawAuth(); }
function say(msg, ok) { A.msg = msg; A.ok = !!ok; const el = $('#authMsg'); if (el) { el.innerHTML = msg; el.style.color = ok ? 'var(--pri)' : ''; } }
function drawAuth() {
  const box = $('#authBox');
  const msg = `<p id="authMsg" class="msg" style="${A.ok ? 'color:var(--pri)' : ''}">${A.msg}</p>`;
  if (A.step === 'email') box.innerHTML = `<h1>Personal Finance</h1><p class="mut" style="margin:0">Enter your email. We'll email you a sign-in link — tap it and you're in.</p>
    <input id="aEmail" type="email" placeholder="Your email" required autocomplete="email" value="${esc(A.email)}">
    <button class="primary" id="aGo">Email me a sign-in link</button>${msg}
    <button type="button" class="link" id="aPw">Sign in with password instead</button>`;
  else if (A.step === 'code') box.innerHTML = `<h1>Check your email</h1>
    <p style="margin:0">We sent an email to <b>${esc(A.email)}</b>.</p>
    <p style="margin:0">Open it <b>on this phone / computer</b> and tap <b>Sign in</b>. You'll be logged in automatically. (Check Spam if you don't see it.)</p>
    ${msg}
    <details><summary class="mut">Email has a code instead?</summary>
    <input id="aCode" inputmode="numeric" autocomplete="one-time-code" maxlength="12" placeholder="Code" style="text-align:center;font-size:22px;letter-spacing:6px;margin-top:8px">
    <button class="primary" id="aGo" style="width:100%">Log in with code</button></details>
    <div class="row" style="justify-content:space-between"><button type="button" class="link" id="aResend">Send again</button><button type="button" class="link" id="aBack">Change email</button></div>`;
  else if (A.step === 'password') box.innerHTML = `<h1>Sign in with password</h1>
    <input id="aEmail" type="email" placeholder="Your email" required autocomplete="email" value="${esc(A.email)}">
    <input id="aPass" type="password" placeholder="Password" required autocomplete="current-password">
    <button class="primary" id="aGo">Sign in</button>${msg}
    <button type="button" class="link" id="aBack">Use email code instead</button>`;
  else if (A.step === 'newpass') box.innerHTML = `<h1>Set a new password</h1>
    <input id="np1" type="password" minlength="8" placeholder="New password (min 8)" autocomplete="new-password">
    <input id="np2" type="password" minlength="8" placeholder="Repeat new password" autocomplete="new-password">
    <button class="primary" id="aGo">Save password</button>${msg}`;
  wireAuth();
  const first = box.querySelector('#aEmail:not([value=""]) ~ #aPass, #aEmail, #np1'); if (first && innerWidth > 760) first.focus();
}
async function sendCode() {
  const email = ($('#aEmail')?.value || A.email).trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) return say('Enter a valid email.');
  const wait = Math.ceil((A.cooldownUntil - Date.now()) / 1000);
  if (wait > 0) return say(`Please wait ${wait}s before sending another code.`);
  say('Sending…', true);
  const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: APP_URL } });
  if (error) return say(friendly(error));
  A.email = email; localStorage.setItem(EMAIL_KEY, email); A.cooldownUntil = Date.now() + 60000;
  A.step = 'code'; A.msg = 'Email sent ✓'; A.ok = true; drawAuth();
}
function wireAuth() {
  const box = $('#authBox');
  box.onsubmit = async e => {
    e.preventDefault();
    const btn = $('#aGo'), label = btn.textContent; btn.disabled = true; btn.textContent = 'Please wait…';
    try {
      if (A.step === 'email') await sendCode();
      else if (A.step === 'code') {
        const token = $('#aCode').value.replace(/\D/g, '');
        if (token.length < 6) return say('Enter the code from the email.');
        const { error } = await sb.auth.verifyOtp({ email: A.email, token, type: 'email' });
        if (error) return say(friendly(error));
        A.msg = ''; await boot();
      } else if (A.step === 'password') {
        const email = $('#aEmail').value.trim().toLowerCase();
        const { error } = await sb.auth.signInWithPassword({ email, password: $('#aPass').value });
        if (error) return say(friendly(error));
        A.email = email; localStorage.setItem(EMAIL_KEY, email); A.msg = ''; await boot();
      } else if (A.step === 'newpass') {
        const a = $('#np1').value, b = $('#np2').value;
        if (a.length < 8) return say('Use at least 8 characters.');
        if (a !== b) return say('The two passwords are different.');
        const { error } = await sb.auth.updateUser({ password: a });
        if (error) return say(friendly(error));
        S.recovery = false; toast('Password updated'); await boot();
      }
    } finally { if (document.body.contains(btn)) { btn.disabled = false; btn.textContent = label; } }
  };
  const on = (id, f) => { const el = $(id); if (el) el.onclick = f; };
  on('#aPw', () => { A.email = $('#aEmail').value.trim() || A.email; A.step = 'password'; A.msg = ''; drawAuth(); });
  on('#aBack', () => { A.step = 'email'; A.msg = ''; drawAuth(); });
  on('#aResend', () => sendCode());
}
/* landing here from an email link */
(function readAuthHash() {
  const h = new URLSearchParams(location.hash.slice(1)), q = new URLSearchParams(location.search);
  const err = h.get('error_description') || q.get('error_description'), code = h.get('error_code') || q.get('error_code');
  if (err) { A.msg = code === 'otp_expired' || /invalid or has expired/i.test(err) ? 'That email link was already used or has expired. Ask for a new code below.' : esc(err.replace(/\+/g, ' ')); }
  if (h.get('type') === 'recovery') S.recovery = true;
  S.cleanUrl = !!(err || h.get('type') || h.get('access_token'));
})();

async function boot() {
  if (S.booting) return; S.booting = true;
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (S.cleanUrl) { history.replaceState(null, '', APP_URL); S.cleanUrl = false; }
    if (!session) { showAuth(); return; }
    if (S.recovery) { A.step = 'newpass'; showAuth(); return; }
    const { data: ok, error } = await sb.rpc('claim_ownership');
    if (error && isNetErr(error) && loadCache()) { openApp(true); return; }
    if (error || !ok) {
      A.step = 'email'; A.msg = error ? 'Could not open your data: ' + esc(error.message) : 'This account is not the owner of this app.'; A.ok = false;
      await sb.auth.signOut(); showAuth(); return;
    }
    if (session.user?.email) localStorage.setItem(EMAIL_KEY, session.user.email);
    try { await flushQueue(); await loadAll(); saveCache(); openApp(false); }
    catch (e) { if (loadCache()) openApp(true); else throw e; }
  } catch (e) {
    console.error(e);
    if (isNetErr(e) && loadCache()) { openApp(true); return; }
    A.step = 'email'; A.msg = 'Something went wrong: ' + esc(e.message || e) + '. Refresh and try again.'; A.ok = false; showAuth();
  } finally { S.booting = false; }
}

/* ---------- offline copy of your data (this device only) ---------- */
const CACHE_KEY = 'pf_cache_v1';
const isNetErr = e => !navigator.onLine || /fetch|network|load failed/i.test((e && (e.message || e)) + '');
function saveCache() {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), types: S.types, opts: S.opts, targets: S.targets, bills: S.bills, settings: S.settings, txs: S.txs })); } catch (e) { /* storage full: skip */ }
}
function loadCache() {
  try { const c = JSON.parse(localStorage.getItem(CACHE_KEY)); if (!c) return false; Object.assign(S, { types: c.types, opts: c.opts, targets: c.targets, bills: c.bills, settings: c.settings, txs: c.txs }); mergePending(); return true; } catch (e) { return false; }
}
function openApp(offline) {
  S.offline = offline;
  updateOfflineBar();
  $('#auth').classList.add('hidden'); $('#app').classList.remove('hidden');
  const v = new URLSearchParams(location.search).get('view');
  if (v && ['home', 'add', 'list', 'more', 'dash', 'reports', 'settings'].includes(v)) { S.view = v; history.replaceState(null, '', APP_URL); }
  render();
}
addEventListener('online', async () => {
  if ($('#app').classList.contains('hidden')) return;
  if (S.offline) return boot();
  if (await flushQueue()) { await loadTx(); render(); }
  updateOfflineBar();
});
addEventListener('offline', () => { if (!$('#app').classList.contains('hidden')) { S.offline = true; updateOfflineBar(); } });

async function loadAll() {
  const [t, o, bt, fb, st] = await Promise.all([
    sb.from('tx_types').select('*').order('sort').order('name'),
    sb.from('options').select('*').order('sort').order('name'),
    sb.from('budget_targets').select('*').order('sort'),
    sb.from('fixed_bills').select('*').order('sort').order('id'),
    sb.from('app_settings').select('*')
  ]);
  const bad = [t, o, bt, fb, st].find(r => r.error);
  if (bad && isNetErr(bad.error)) throw bad.error;
  S.types = t.data || []; S.opts = o.data || []; S.targets = bt.data || []; S.bills = fb.data || [];
  S.settings = Object.fromEntries((st.data || []).map(r => [r.key, r.value]));
  await loadTx();
}
async function loadTx() {
  let all = [], from = 0;
  for (;;) {
    const { data, error } = await sb.from('transactions_v').select('*').order('tx_date', { ascending: false }).order('created_at', { ascending: false }).range(from, from + 999);
    if (error) { if (isNetErr(error)) throw error; toast(error.message); break; }
    all = all.concat(data); if (data.length < 1000) break; from += 1000;
  }
  S.txs = all; mergePending(); saveCache();
}

/* ================= install as an app ================= */
let installEvt = null;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (!$('#app').classList.contains('hidden') && ['home', 'more', 'settings'].includes(S.view)) render(); });
addEventListener('appinstalled', () => { installEvt = null; localStorage.setItem('pf_installed', '1'); toast('Installed ✓ — open it from your home screen'); render(); });
function installCard(always) {
  if (isStandalone()) return always ? '<div class="card" id="installBar"><h3 style="margin:0">App</h3><p class="mut" style="margin:0">Installed ✓ You are using the app version.</p></div>' : '';
  if (!always && localStorage.getItem('pf_install_hide')) return '';
  const how = installEvt ? '<button class="primary" id="installBtn">Install app</button>'
    : isIOS ? '<span class="mut" style="font-size:13px">In Safari tap <b>Share ⬆︎</b> → <b>Add to Home Screen</b></span>'
    : '<span class="mut" style="font-size:13px">In Chrome tap <b>⋮</b> → <b>Install app</b> (or Add to Home screen)</span>';
  return `<div class="card" id="installBar"><div><b>Use it as an app</b><div class="mut" style="font-size:13px">Opens full-screen from your home screen, works offline.</div></div>
    <div class="row" style="margin:0;align-items:center">${how}${always ? '' : '<button class="link" id="installHide">Hide</button>'}</div></div>`;
}
function wireInstall() {
  const b = $('#installBtn'); if (b) b.onclick = async () => { installEvt.prompt(); const r = await installEvt.userChoice; installEvt = null; if (r.outcome !== 'accepted') render(); };
  const h = $('#installHide'); if (h) h.onclick = () => { localStorage.setItem('pf_install_hide', '1'); $('#installBar').remove(); };
}

/* ================= navigation & sheets ================= */
const ICON = {
  chev: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
  back: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>',
  chart: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  report: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/></svg>',
  upload: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 16v4h16v-4"/></svg>',
  shield: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/></svg>',
  gear: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/></svg>',
  phone: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/></svg>'
};
const NAV_OF = { home: 'home', add: 'add', list: 'list', more: 'more', dash: 'dash', brk: 'dash', reports: 'more', settings: 'more' };
function go(v) { S.view = v; render(); window.scrollTo(0, 0); }
document.querySelectorAll('#nav button').forEach(b => b.onclick = () => go(b.dataset.view));
function render() {
  document.querySelectorAll('#nav button').forEach(b => { const on = b.dataset.view === NAV_OF[S.view]; b.classList.toggle('active', on); b.setAttribute('aria-current', on ? 'page' : 'false'); });
  ({ home: viewHome, add: viewAdd, list: viewList, more: viewMore, dash: viewDash, brk: viewBrk, reports: viewReports, settings: viewSettings })[S.view]();
  const m = $('#main');
  if (['reports', 'settings'].includes(S.view)) m.insertAdjacentHTML('afterbegin', `<button class="back" data-go="more">${ICON.back}More</button>`);
  if (['home', 'more', 'settings'].includes(S.view)) {
    const html = installCard(S.view === 'settings');
    if (html && !$('#installBar')) m.insertAdjacentHTML('beforeend', html);
    wireInstall();
  }
  m.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
}
function openSheet(html) { $('#sheetBody').innerHTML = html; $('#sheet').classList.remove('hidden'); }
function closeSheet() { $('#sheet').classList.add('hidden'); }
$('#sheet').onclick = e => { if (e.target.id === 'sheet' && !$('#sheet').dataset.modal) closeSheet(); };
/* modal question: resolves with the clicked button's value (or text for inputs) */
function ask(html, buttons, needText) {
  return new Promise(resolve => {
    $('#sheet').dataset.modal = '1';
    openSheet(`${html}${needText ? `<textarea id="askText" placeholder="${esc(needText)}"></textarea>` : ''}
      <div class="row" style="margin-top:14px;justify-content:flex-end">${buttons.map((b, i) => `<button data-i="${i}" class="${b.cls || ''}">${b.label}</button>`).join('')}</div>`);
    $('#sheetBody').querySelectorAll('button[data-i]').forEach(btn => btn.onclick = () => {
      const b = buttons[+btn.dataset.i];
      if (needText && b.value === 'ok' && !$('#askText').value.trim()) { $('#askText').focus(); toast('Write a short reason'); return; }
      const text = needText ? $('#askText').value.trim() : null;
      delete $('#sheet').dataset.modal; closeSheet(); resolve(needText ? (b.value === 'ok' ? text : null) : b.value);
    });
  });
}

/* ================= transaction form ================= */
/* expenses only: was it paid from this month's money or out of savings? */
function fromHtml(t) {
  const sav = t.paid_from === 'Savings';
  return `<div id="f_fromWrap" class="from ${t.tx_type === 'Expense' ? '' : 'hidden'}"><span class="from-l" id="f_fromL">Paid from</span>
    <div class="dir" role="group" aria-labelledby="f_fromL">${[['', 'This month'], ['Savings', 'Savings']].map(([v, l]) => `<button type="button" data-from="${v}" class="${(v === 'Savings') === sav ? 'on' : ''}" aria-pressed="${(v === 'Savings') === sav}">${l}</button>`).join('')}</div>
    <input type="hidden" id="f_from" value="${sav ? 'Savings' : ''}"><p class="from-n mut" id="f_fromNote" aria-live="polite"></p></div>`;
}
function formHtml(t, quick) {
  t = t || { tx_type: 'Expense', tx_date: today(), amount: '', budget: 'Wants', area: 'Personal', expense_name: '', description: '', person: '', month_override: null, budget_month: null };
  const types = S.types.filter(x => x.active || x.name === t.tx_type).map(x => x.name);
  const mo = t.month_override ? ym(t.month_override) : '';
  const fm = t.budget_month ? ym(t.budget_month) : addMonths(ym(t.month_override || t.tx_date), 1);
  return `${quick ? '' : `
  <label for="f_amount">Amount (BDT)</label>
  <input id="f_amount" class="amount" inputmode="decimal" placeholder="0" value="${esc(t.amount)}">`}
  <label>Type</label>
  <div class="seg" id="f_types">${types.filter(n => COMMON.includes(n)).map(n => `<button type="button" data-v="${esc(n)}" class="${n === t.tx_type ? 'on' : ''}">${esc(n)}</button>`).join('')}
    <select id="f_more" style="width:auto;min-height:38px;padding:6px 10px;font-size:13px" class="${COMMON.includes(t.tx_type) ? '' : 'on'}">${optionsHtml(types.filter(n => !COMMON.includes(n)), COMMON.includes(t.tx_type) ? '' : t.tx_type, 'More types…')}</select></div>${quick ? '' : fromHtml(t)}
  <div class="grid2">
    <div><label>Date</label><input id="f_date" type="date" value="${esc(t.tx_date)}"></div>
    <div><label>Person</label><select id="f_person">${optionsHtml(active('person').map(o => o.name), t.person, '—')}</select></div>
  </div>
  <div id="f_fundsWrap" class="${isEarned(t.tx_type) ? '' : 'hidden'}"><label>This income pays for (budget month)</label><input id="f_funds" type="month" value="${fm}"><small class="mut">Default: the month after you receive it.</small></div>
  <label>Expense name (category)</label>
  <select id="f_exp">${optionsHtml(active('expense').map(o => o.name), t.expense_name, '—')}</select>
  <div class="grid2">
    <div><label>Budget category</label><select id="f_budget">${optionsHtml(active('budget').map(o => o.name), t.budget, '—')}</select></div>
    <div><label>Area</label><select id="f_area">${optionsHtml(active('area').map(o => o.name), t.area, '—')}</select></div>
  </div>
  <div id="f_goldWrap" class="${t.expense_name === 'Gold' ? '' : 'hidden'}"><div class="grid3">
    <div><label for="f_grams">Grams</label><input id="f_grams" inputmode="decimal" placeholder="0.5" value="${t.grams ? esc(+t.grams) : ''}"></div>
    <div><label for="f_fee">Fee in it</label><input id="f_fee" inputmode="decimal" placeholder="0" value="${t.fee ? esc(+t.fee) : ''}"></div>
    <div><label for="f_kept">Where</label><select id="f_kept">${optionsHtml(GOLD_WHERE, t.kept_at || 'In the app')}</select></div>
  </div><small class="mut">Fee: any collection or making charge included in the amount.</small></div>
  <label>Description</label>
  <input id="f_desc" value="${esc(t.description)}" placeholder="optional">
  <details ${mo ? 'open' : ''}><summary class="mut" style="margin-top:10px;cursor:pointer">More options</summary>
  <label>Month override (only for old records)</label><input id="f_mo" type="month" value="${mo}"></details>`;
}
function wireForm(root, orig) {
  let type = $('#f_types button.on', root)?.dataset.v || $('#f_more', root).value || 'Expense';
  let fundsTouched = false;
  $('#f_funds', root).oninput = () => { fundsTouched = true; };
  $('#f_date', root).onchange = e => { if (!fundsTouched && e.target.value) $('#f_funds', root).value = addMonths(ym(e.target.value), 1); };
  const more = $('#f_more', root);
  more.onchange = () => { if (more.value) pick(more.value, null); };
  root.querySelectorAll('#f_types button').forEach(b => b.onclick = () => pick(b.dataset.v, b));
  function pick(v, b) {
    root.querySelectorAll('#f_types button').forEach(x => x.classList.remove('on'));
    if (b) { b.classList.add('on'); more.value = ''; more.classList.remove('on'); } else more.classList.add('on');
    type = v; syncFrom();
    $('#f_fundsWrap', root).classList.toggle('hidden', !isEarned(type));
    if (type !== 'Expense') {
      const setv = (id, v) => { const el = $(id, root); if ([...el.options].some(o => o.value === v)) el.value = v; };
      if (type === 'Savings/investment') { setv('#f_budget', 'Saving'); setv('#f_area', 'Saving'); }
      else if (/repaid|lent|borrowed/i.test(type)) { setv('#f_budget', type === 'I repaid someone' ? 'Needs' : 'Not applicable'); setv('#f_area', 'Loans & repayments'); setv('#f_exp', 'Loan / repayment'); }
      else { setv('#f_budget', 'Not applicable'); setv('#f_area', 'Not applicable'); }
    }
  }
  const fromBox = $('#f_fromWrap', root), fromEl = $('#f_from', root);
  const paidFrom = () => type === 'Expense' && fromEl?.value === 'Savings' ? 'Savings' : null;
  function syncFrom() {
    if (!fromBox) return;
    fromBox.classList.toggle('hidden', type !== 'Expense');
    fromBox.querySelectorAll('[data-from]').forEach(b => { const on = b.dataset.from === fromEl.value; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    const cash = savingsStatus().cash + (orig && fromSavings(orig) ? +orig.amount : 0), after = cash - (parseFloat(String($('#f_amount', root).value).replace(/[,৳\s]/g, '')) || 0);
    $('#f_fromNote', root).innerHTML = !paidFrom() ? '' : after < 0 ? `<b class="neg">That is ${money(-after)} more than your cash savings (${money(cash)})</b>` : `Cash savings after this: <b>${money(after)}</b>`;
  }
  if (fromBox) {
    fromBox.querySelectorAll('[data-from]').forEach(b => b.onclick = () => { fromEl.value = b.dataset.from; syncFrom(); fromEl.dispatchEvent(new Event('change', { bubbles: true })); });
    $('#f_amount', root).addEventListener('input', syncFrom); syncFrom();
  }
  root.paidFrom = paidFrom;
  root.syncGold = () => $('#f_goldWrap', root).classList.toggle('hidden', $('#f_exp', root).value !== 'Gold');
  root.getType = () => type;
  root.setType = v => { const b = [...root.querySelectorAll('#f_types button')].find(x => x.dataset.v === v); if (!b) more.value = v; pick(v, b || null); };
  $('#f_exp', root).onchange = e => {
    root.syncGold();
    const o = list('expense').find(x => x.name === e.target.value);
    if ((type === 'Expense' || type === 'Savings/investment') && o) {
      if (o.default_budget) $('#f_budget', root).value = o.default_budget;
      if (o.default_area) $('#f_area', root).value = o.default_area;
    }
  };
  return () => {
    const amount = parseFloat(String($('#f_amount', root).value).replace(/[,৳\s]/g, ''));
    if (!(amount > 0)) { toast('Enter an amount'); return null; }
    const date = $('#f_date', root).value; if (!date) { toast('Pick a date'); return null; }
    const v = id => $(id, root).value || null;
    const mo = $('#f_mo', root).value, fm = $('#f_funds', root).value;
    const isGold = $('#f_exp', root).value === 'Gold' && SAVE_TYPES.includes(type), num = id => parseFloat(String($(id, root).value).replace(/[,৳\s]/g, ''));
    const grams = isGold ? num('#f_grams') : NaN, fee = isGold ? num('#f_fee') : NaN;
    if (isGold && !(grams > 0)) { toast('Enter how many grams of gold'); $('#f_grams', root).focus(); return null; }
    if (isGold && fee >= amount) { toast('The fee must be less than the amount'); return null; }
    return { grams: isGold ? grams : null, fee: isGold && fee > 0 ? fee : null, kept_at: isGold ? $('#f_kept', root).value : null, paid_from: paidFrom(), amount, tx_type: type, tx_date: date, person: v('#f_person'), expense_name: v('#f_exp'), budget: v('#f_budget'), area: v('#f_area'), description: v('#f_desc'),
      month_override: mo ? mo + '-01' : null, budget_month: isEarned(type) && fm ? fm + '-01' : null };
  };
}

/* money out of savings that is marked like spending (a spending budget, a category, or who it was for) was
   probably spent. As a withdrawal it would never show in "spent", so ask, and save it as one expense paid from savings */
const looksSpent = r => r.tx_type === 'Savings withdrawal' && r.expense_name !== 'Gold' &&
  (SPEND.includes(r.budget) || (r.expense_name && r.expense_name !== 'Cash') || (r.area && !['Saving', 'Not applicable'].includes(r.area)));
function askSpent(row) {
  const name = row.expense_name === 'Cash' ? '' : row.expense_name || '', bud = SPEND.includes(row.budget) ? row.budget : '', area = row.area && !['Saving', 'Not applicable'].includes(row.area) ? row.area : '';
  const names = active('expense').map(o => o.name).filter(n => n !== 'Gold' || n === name);
  const areas = active('area').map(o => o.name).filter(n => !['Saving', 'Not applicable'].includes(n));
  return new Promise(resolve => {
    $('#sheet').dataset.modal = '1';
    openSheet(`<h3>Did you spend this ${money(row.amount)}?</h3>
      <p>You marked it <b>${esc([name, bud, area].filter(Boolean).join(' · '))}</b>. If it is spent, it is saved as one expense paid from savings, so it shows in your spending. Your savings go down by the same amount either way.</p>
      <label for="sp_exp">What was it for?</label><select id="sp_exp">${optionsHtml(names, name, 'Choose…')}</select>
      <div class="grid2"><div><label for="sp_budget">Budget category</label><select id="sp_budget">${optionsHtml(SPEND, bud, 'Choose…')}</select></div>
      <div><label for="sp_area">Area</label><select id="sp_area">${optionsHtml(areas, area, 'Choose…')}</select></div></div>
      <div class="row" style="margin-top:16px;justify-content:flex-end"><button id="spNo">Not spent yet</button><button class="primary" id="spYes">Yes, I spent it</button></div>`);
    const v = id => $(id).value, end = r => { delete $('#sheet').dataset.modal; closeSheet(); resolve(r); };
    // a category fills in only what you did not choose yourself
    const fill = () => { const o = list('expense').find(x => x.name === v('#sp_exp')); if (!o) return; if (!bud && SPEND.includes(o.default_budget)) $('#sp_budget').value = o.default_budget; if (!area && areas.includes(o.default_area)) $('#sp_area').value = o.default_area; };
    $('#sp_exp').onchange = fill; fill();
    $('#spNo').onclick = () => end({ ...row, expense_name: 'Cash', budget: 'Not applicable', area: 'Saving', paid_from: null });
    $('#spYes').onclick = () => {
      const miss = [['#sp_exp', 'Choose what it was for'], ['#sp_budget', 'Choose Needs, Wants or Sadakah'], ['#sp_area', 'Choose who it was for']].find(([id]) => !v(id));
      if (miss) { $(miss[0]).focus(); toast(miss[1]); return; }
      end({ ...row, tx_type: 'Expense', paid_from: 'Savings', expense_name: v('#sp_exp'), budget: v('#sp_budget'), area: v('#sp_area') });
    };
  });
}

/* spending brakes: "why?" + soft over-limit warning. returns final row or null */
async function brakes(row, oldRow) {
  if (looksSpent(row)) row = await askSpent(row);
  if (row.tx_type !== 'Expense') return row;
  const rule = S.settings.why_rule;
  if (!oldRow && rule && rule.enabled !== false && row.budget === rule.budget && row.area === rule.area) {
    const why = await ask(`<h3>Why do you need this?</h3><p class="mut">${money(row.amount)} · ${esc(row.expense_name || 'Wants')} (${esc(rule.budget)} · ${esc(rule.area)})</p>`,
      [{ label: 'Cancel', value: 'no' }, { label: 'Save with reason', value: 'ok', cls: 'primary' }], 'Reason…');
    if (why == null) return null;
    row.description = row.description ? `${row.description} — why: ${why}` : `why: ${why}`;
  }
  if (SPEND.includes(row.budget)) {
    const m = ym(row.month_override || row.tx_date), b = budget(m), c = b.cats.find(x => x.cat === row.budget);
    if (c && c.goal > 0) {
      const before = c.act - (oldRow && oldRow.budget === row.budget && txMonth(oldRow) === m ? +oldRow.amount : 0);
      const after = before + row.amount;
      if (after > c.goal) {
        const go = await ask(`<h3 class="neg">⚠ Over your ${esc(row.budget)} budget</h3>
          <p>${monthLabel(m)} ${esc(row.budget)} goal: <b>${money(c.goal)}</b><br>Already spent: ${money(before)}<br>After this: <b>${money(after)}</b> — <b class="neg">over by ${money(after - c.goal)}</b></p>
          <p class="mut">Do you really need this now?</p>`,
          [{ label: "Don't buy", value: 'no', cls: 'primary' }, { label: 'Save anyway', value: 'yes', cls: 'danger' }]);
        if (go !== 'yes') return null;
      } else if (after > c.goal * 0.8 && before <= c.goal * 0.8) {
        toast(`Heads up: ${row.budget} is now at ${Math.round(after / c.goal * 100)}% of budget`);
      }
    }
  }
  return row;
}
/* save-first: after recording earned income */
async function saveFirst(row) {
  const fm = ym(row.budget_month || addMonths(ym(row.tx_date), 1));
  const pct = c => +(S.targets.find(t => t.category === c)?.pct || 0);
  const sv = Math.round(row.amount * pct('Saving') / 100), iv = Math.round(row.amount * pct('Investment') / 100), sd = Math.round(row.amount * pct('Sadakah') / 100);
  const pick = await ask(`<h3>✓ Income saved — pay yourself first</h3>
    <p>${money(row.amount)} funds your <b>${monthLabel(fm)}</b> budget. Set aside now, before spending:</p>
    <p>Saving ${pct('Saving')}%: <b>${money(sv)}</b><br>Investment ${pct('Investment')}%: <b>${money(iv)}</b><br>Sadakah ${pct('Sadakah')}%: <b>${money(sd)}</b> (record when you give)</p>`,
    [{ label: 'Later', value: 'later' }, { label: `Record saving + investment`, value: 'both', cls: 'primary' }]);
  if (pick !== 'both') return;
  const base = { tx_type: 'Savings/investment', tx_date: row.tx_date, area: 'Saving' };
  const rows = [];
  if (sv > 0) rows.push({ ...base, amount: sv, budget: 'Saving', expense_name: 'Cash', description: 'Set aside from income' });
  if (iv > 0) rows.push({ ...base, amount: iv, budget: 'Investment', expense_name: null, description: 'Investment set aside from income' });
  if (rows.length && (await saveRows(rows)) === 'saved') toast('Saving & investment recorded');
}

/* ================= Home ================= */
function viewHome() {
  const m = ym(today()), b = budget(m), w = b.wants;
  const perDay = w && w.left > 0 && b.daysLeft > 0 ? w.left / b.daysLeft : 0;
  const due = b.bills.filter(x => x.status !== 'paid');
  const glance = b.base <= 0
    ? `<p class="lead">No income is set to pay for ${monthLabel(m)} yet.</p><p class="mut">Add the income you received and choose ${monthLabel(m)} as the month it pays for. Then this page shows what is safe to spend.</p>
       <button class="primary" id="addIncome">Add income</button>`
    : `<div class="safe"><span class="mut">Safe to spend</span><b class="${b.safe < 0 ? 'neg' : ''}">${money(b.safe)}</b><span class="mut">after bills and saving goals, from ${money(b.base)} income</span></div>
       <p class="wants">${w.left < 0 ? `<b class="neg">Wants over by ${money(-w.left)}</b> — try to stop Wants spending this month.` : `<b>${money(w.left)}</b> left for Wants${perDay ? ` · about <b>${money(perDay)}</b> a day` : ''}`}</p>
       <div class="cats">${b.cats.map(c => `<div class="mini"><span>${esc(c.cat)}</span><div class="track"><i style="width:${Math.min(100, c.ratio * 100)}%;background:${barColor(c)}"></i></div><span>${Math.round(c.ratio * 100)}%</span></div>`).join('')}</div>`;
  $('#main').innerHTML = `<header class="home-head"><h2>${monthLabel(m)}</h2><span class="mut">${b.daysLeft} ${b.daysLeft === 1 ? 'day' : 'days'} left</span></header>
  ${backupCard()}
  <section class="card glance">${glance}</section>
  ${due.length ? `<section class="card"><div class="row"><h3 class="grow">Bills to pay</h3><span class="mut">${money(b.unpaid)}</span></div>
    ${due.map(x => `<div class="bill"><span class="dot ${x.status}"></span><span class="grow">${esc(x.name)}</span><span>${money(x.due)}</span></div>`).join('')}</section>` : b.bills.length ? `<p class="allpaid">All ${b.bills.length} fixed bills paid this month.</p>` : ''}
  <section class="card"><div class="row"><h3 class="grow">Recent</h3><button class="link" data-go="list">See all</button></div><div id="recent"></div></section>
  <label class="card mi"><input class="sheetFile" type="file" accept=".csv,text/csv" hidden>${ICON.upload}<span class="grow"><b>Update from Google Sheet</b><small>${S.settings.last_sheet_sync ? `Last updated ${fmtDate(String(S.settings.last_sheet_sync).slice(0, 10))}` : 'Upload the Transactions CSV — only new rows are added'}</small></span>${ICON.chev}</label>`;
  $('#recent').innerHTML = S.txs.slice(0, 5).map(t => txRow(t, true)).join('') || '<p class="mut">Nothing recorded yet. Tap Add to record your first entry.</p>';
  bindRows($('#recent')); wireBackup(); wireSheetCard();
  if ($('#addIncome')) $('#addIncome').onclick = () => { S.addKind = 'received'; go('add'); };
}

/* ================= Add: amount → category → save ================= */
const ADDK = { spent: { label: 'Spent', def: 'Expense', ask: 'On what?' }, received: { label: 'Received', def: 'Income', ask: 'From where?' }, saved: { label: 'Saved', def: 'Savings/investment', ask: 'Into what?' } };
const kindTypes = k => k === 'spent' ? ['Expense'] : k === 'saved' ? ['Savings/investment'] : S.types.filter(t => t.cash_sign > 0).map(t => t.name);
/* the categories you use most, with the budget + area you usually give them */
function quickPicks(kind) {
  const types = kindTypes(kind), since = addMonths(ym(today()), -9) + '-01', seen = new Map();
  const top = o => Object.entries(o).sort((x, y) => y[1] - x[1])[0]?.[0] || '';
  for (const t of S.txs) {
    if (!types.includes(t.tx_type) || t.tx_date < since) continue;
    const exp = t.expense_name || '';
    if ((kind === 'spent' && !exp) || /^(unspecified|others?)$/i.test(exp)) continue;
    const label = kind === 'received' ? (t.tx_type === 'Income' && exp && exp !== 'Income' ? exp : t.tx_type) : exp || (kind === 'saved' ? t.budget || 'Saving' : t.tx_type);
    const e = seen.get(label) || seen.set(label, { label, n: 0, type: {}, exp: {}, b: {}, a: {} }).get(label);
    e.n++; [['type', t.tx_type], ['exp', exp], ['b', t.budget || ''], ['a', t.area || '']].forEach(([k, v]) => e[k][v] = (e[k][v] || 0) + 1);
  }
  let picks = [...seen.values()].sort((x, y) => y.n - x.n).slice(0, kind === 'spent' ? 9 : 5).map(e => ({ label: e.label, type: top(e.type), exp: top(e.exp), budget: top(e.b), area: top(e.a) }));
  if (!picks.length && kind === 'spent') picks = active('expense').slice(0, 9).map(o => ({ label: o.name, type: 'Expense', exp: o.name, budget: o.default_budget || '', area: o.default_area || '' }));
  if (!picks.length) picks = [{ label: ADDK[kind].def, type: ADDK[kind].def, exp: '', budget: kind === 'saved' ? 'Saving' : 'Not applicable', area: kind === 'saved' ? 'Saving' : 'Not applicable' }];
  return picks;
}
function viewAdd() {
  const kind = S.addKind in ADDK ? S.addKind : 'spent', out = kind === 'saved' && S.saveDir === 'out';
  const K = out ? { ...ADDK.saved, def: 'Savings withdrawal', ask: 'Taken from?' } : ADDK[kind];
  const picks = out ? ['Cash', 'Gold'].map(x => ({ label: x, type: 'Savings withdrawal', exp: x, budget: 'Not applicable', area: 'Saving' })) : quickPicks(kind);
  const t0 = { tx_type: K.def, tx_date: today(), amount: '', budget: kind === 'spent' ? '' : kind === 'saved' ? 'Saving' : 'Not applicable', area: kind === 'spent' ? '' : kind === 'saved' ? 'Saving' : 'Not applicable', expense_name: '', description: '', person: '' };
  $('#main').innerHTML = `<h2 class="sr-only">Add</h2>
  <div class="card add" id="addCard">
    <div class="kind" role="group" aria-label="What happened">${Object.entries(ADDK).map(([k, v]) => `<button type="button" data-k="${k}" class="${k === kind ? 'on' : ''}" aria-pressed="${k === kind}">${v.label}</button>`).join('')}</div>
    ${kind === 'saved' ? `<div class="dir" role="group" aria-label="Put in or take out">${[['in', 'Put in'], ['out', 'Take out']].map(([d, l]) => `<button type="button" data-d="${d}" class="${(out ? 'out' : 'in') === d ? 'on' : ''}" aria-pressed="${(out ? 'out' : 'in') === d}">${l}</button>`).join('')}</div>` : ''}
    <label class="amt-in" for="f_amount"><span aria-hidden="true">৳</span><input id="f_amount" inputmode="decimal" placeholder="0" autocomplete="off" enterkeyhint="done" aria-label="Amount in taka" value="${esc(S.addAmount || '')}"></label>
    <p class="ask">${K.ask}</p>
    <div class="chips" id="chips">${picks.map((p, i) => `<button type="button" class="chip" data-i="${i}" aria-pressed="false">${esc(p.label)}</button>`).join('')}<button type="button" class="chip ghost" id="chipOther">Other…</button></div>
    ${kind === 'spent' ? fromHtml(t0) : out ? '<p class="from-n mut">Already spent it? Use <button type="button" class="link" id="toSpent">Spent → Paid from Savings</button> instead. That is one entry, not two.</p>' : ''}
    <p class="sum" id="sum"></p>
    <details id="moreBox"><summary>More details</summary>${formHtml(t0, true)}</details>
    <button class="primary save" id="saveBtn">Save</button>
  </div>`;
  S.addAmount = '';
  const root = $('#addCard'), get = wireForm(root), amt = $('#f_amount');
  if (kind !== 'spent') root.setType(K.def);
  if (out) { $('#f_budget', root).value = 'Not applicable'; }
  if ($('#toSpent')) $('#toSpent').onclick = () => { S.addKind = 'spent'; S.addAmount = amt.value; viewAdd(); $('#addCard [data-from="Savings"]').click(); };
  root.querySelectorAll('.dir button[data-d]').forEach(b => b.onclick = () => { S.saveDir = b.dataset.d; S.addAmount = amt.value; viewAdd(); });
  const sum = () => {
    const v = id => $(id, root).value, d = v('#f_date');
    const when = d === today() ? 'Today' : d === addDays(today(), -1) ? 'Yesterday' : d ? fmtDate(d) : 'No date';
    const ty = root.getType(), ba = [...new Set([v('#f_budget'), v('#f_area')])].filter(x => x && x !== 'Not applicable');
    const parts = [v('#f_exp') || (kind === 'spent' ? 'Pick what it was for' : ty), ...ba, root.paidFrom() ? 'from savings' : '', isEarned(ty) && v('#f_funds') ? `pays for ${monthLabel(v('#f_funds'))}` : '', when].filter(Boolean);
    $('#sum').innerHTML = `${esc(parts.join('  ·  '))} <button type="button" class="link" id="sumEdit">Change</button>`;
    $('#sumEdit').onclick = () => { $('#moreBox').open = true; $('#moreBox').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  };
  root.addEventListener('change', sum); sum();
  const fit = () => { amt.style.width = Math.max(1, amt.value.length) + 0.4 + 'ch'; }; amt.addEventListener('input', fit); fit();
  root.querySelectorAll('.kind button').forEach(b => b.onclick = () => { S.addKind = b.dataset.k; S.addAmount = amt.value; viewAdd(); });
  root.querySelectorAll('.chip[data-i]').forEach(c => c.onclick = () => {
    const p = picks[+c.dataset.i], set = (id, v) => { const el = $(id, root); if (v && ![...el.options].some(o => o.value === v)) el.add(new Option(v, v)); el.value = v || ''; };
    root.querySelectorAll('.chip').forEach(x => { x.classList.remove('on'); x.setAttribute('aria-pressed', 'false'); });
    c.classList.add('on'); c.setAttribute('aria-pressed', 'true');
    root.setType(p.type); set('#f_exp', p.exp); set('#f_budget', p.budget); set('#f_area', p.area); root.syncGold(); sum();
    if (p.exp === 'Gold') { $('#moreBox').open = true; }
    if (!amt.value) amt.focus();
  });
  $('#chipOther').onclick = () => { $('#moreBox').open = true; $('#f_exp', root).focus(); };
  if (matchMedia('(hover: none)').matches || !amt.value) setTimeout(() => amt.focus({ preventScroll: true }), 50);
  $('#saveBtn').onclick = async () => {
    let row = get(); if (!row) return amt.focus();
    if (row.tx_type === 'Expense' && !row.expense_name) { toast('Tap what it was for'); return; }
    row = await brakes(row); if (!row) return toast('Not saved');
    const res = await saveRows([row]); if (!res) return;
    if (res === 'saved') toast(`Saved ${money(row.amount)}${row.expense_name ? ' · ' + row.expense_name : ''}`);
    if (isEarned(row.tx_type)) await saveFirst(row);
    viewAdd();
    if (res === 'saved' && row.tx_type === 'Expense' && row.expense_name === MIXED) { const t = S.txs.find(x => x.id === row.id); if (t) await askSplit(t); }
  };
}
const addDays = (d, n) => { const x = new Date(d + 'T00:00:00'); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

/* ================= More ================= */
function viewMore() {
  const lb = lastBackup(), ls = S.settings.last_sheet_sync;
  const item = (v, icon, title, sub) => `<button class="mi" data-go="${v}">${icon}<span class="grow"><b>${title}</b><small>${sub}</small></span>${ICON.chev}</button>`;
  $('#main').innerHTML = `<h2>More</h2><div class="card menu">
    ${item('reports', ICON.report, 'Reports', 'Month by month, and what is inside Mixed expenses')}
    <label class="mi"><input class="sheetFile" type="file" accept=".csv,text/csv" hidden>${ICON.upload}<span class="grow"><b>Update from Google Sheet</b><small>${ls ? `Last updated ${fmtDate(String(ls).slice(0, 10))}` : 'Upload the Transactions CSV — only new rows are added'}</small></span>${ICON.chev}</label>
    <button class="mi" id="bkMenu">${ICON.shield}<span class="grow"><b>Back up now</b><small>${lb ? `Last backup ${fmtDate(String(lb).slice(0, 10))}` : 'Never backed up yet'}</small></span>${ICON.chev}</button>
    ${item('settings', ICON.gear, 'Settings', 'Categories, fixed bills, limits, restore a backup')}
  </div>`;
  wireSheetCard(); $('#bkMenu').onclick = backupNow;
}

function txRow(t, withDate) {
  const c = fromSavings(t) ? -t.amount : Number(t.cash_effect);
  const funds = isEarned(t.tx_type) ? `pays for ${monthLabel(fundsMonth(t))}` : '';
  const bits = [withDate ? dayLabel(t.tx_date) : '', t.tx_type !== 'Expense' ? t.tx_type : '', +t.grams ? fmtG(+t.grams) + (t.kept_at ? ' ' + t.kept_at.toLowerCase() : '') : '', t.budget && t.budget !== 'Not applicable' ? t.budget : '', fromSavings(t) ? 'from savings' : '', funds, t.description].filter(Boolean);
  return `<button type="button" class="tx" data-id="${t.id}"><span class="tx-main"><span class="t1">${esc(t.expense_name || t.tx_type)}${t.person ? ' · ' + esc(t.person) : ''}</span>
  <span class="t2">${esc(bits.join(' · '))}${t.pending ? ' <span class="tag part">Not uploaded yet</span>' : ''}</span></span>
  <span class="amt ${c < 0 ? 'neg' : c > 0 ? 'pos' : 'zero'}">${c === 0 ? money(t.amount) : (c < 0 ? '−' : '+') + money(Math.abs(c)).replace('−', '')}</span></button>`;
}
function dayLabel(d) {
  if (d === today()) return 'Today';
  if (d === addDays(today(), -1)) return 'Yesterday';
  const x = new Date(d + 'T00:00:00');
  return x.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', ...(d.slice(0, 4) !== today().slice(0, 4) ? { year: 'numeric' } : {}) });
}
function bindRows(root) { root.querySelectorAll('.tx').forEach(r => r.onclick = () => editTx(r.dataset.id)); }

function editTx(id) {
  const t = S.txs.find(x => x.id === id); if (!t) return;
  delete $('#sheet').dataset.modal;
  openSheet(`<h3>Edit transaction</h3>${formHtml(t)}
  ${t.expense_name === MIXED && !t.pending ? `<button class="sm" id="splitBtn" style="margin-top:12px;width:100%">Break down into categories…</button>` : ''}
  <div class="row" style="margin-top:16px"><button class="danger" id="delBtn">Delete</button><span class="grow"></span><button id="cancelBtn">Cancel</button><button class="primary" id="updBtn">Save</button></div>
  ${t.review_note ? `<p class="mut" style="margin-top:12px;font-size:12px">Note: ${esc(t.review_note.slice(0, 300))}</p>` : ''}`);
  const root = $('#sheetBody'); const get = wireForm(root, t);
  $('#cancelBtn').onclick = closeSheet;
  if ($('#splitBtn')) $('#splitBtn').onclick = () => openSplit(t);
  $('#updBtn').onclick = async () => {
    let row = get(); if (!row) return;
    closeSheet();
    row = await brakes(row, t); if (!row) return toast('Not saved');
    if (t.pending) { setQueue(getQueue().map(r => r.id === id ? { ...r, ...row } : r)); S.txs = S.txs.filter(x => x.id !== id); mergePending(); saveCache(); toast('Updated (not uploaded yet)'); return render(); }
    const { error } = await sb.from('transactions').update(row).eq('id', id);
    if (error) return toast(isNetErr(error) ? 'No internet — editing needs internet. Try again when online.' : error.message);
    toast('Updated'); await loadTx(); render();
  };
  $('#delBtn').onclick = async () => {
    if (!confirm('Delete this transaction permanently?')) return;
    if (t.pending) { setQueue(getQueue().filter(r => r.id !== id)); S.txs = S.txs.filter(x => x.id !== id); saveCache(); closeSheet(); toast('Deleted'); return render(); }
    const { error } = await sb.from('transactions').delete().eq('id', id);
    if (error) return toast(isNetErr(error) ? 'No internet — deleting needs internet.' : error.message);
    closeSheet(); toast('Deleted'); await loadTx(); render();
  };
}

/* ================= Transactions list ================= */
function months() { return [...new Set(S.txs.map(txMonth).concat([ym(today())]))].sort().reverse(); }
function viewList() {
  const ms = months();
  $('#main').innerHTML = `<h2>History</h2>
  <div class="filters"><input id="lq" type="search" placeholder="Search: grocery, rent, a name…" aria-label="Search" value="${esc(S.q)}">
    <div class="row"><select id="lm" aria-label="Month"><option value="all">All months</option>${ms.map(m => `<option value="${m}" ${m === S.listMonth ? 'selected' : ''}>${monthLabel(m)}</option>`).join('')}</select>
    <select id="lt" aria-label="Type"><option value="">All types</option>${S.types.map(t => `<option ${t.name === S.fType ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div></div>
  <div id="rows"></div>`;
  const draw = () => {
    const q = S.q.toLowerCase();
    const rows = S.txs.filter(t => (S.listMonth === 'all' || txMonth(t) === S.listMonth) && (!S.listFrom || S.listMonth !== 'all' || txMonth(t) >= S.listFrom) && (!S.listTo || S.listMonth !== 'all' || txMonth(t) <= S.listTo) && (!S.fName || (t.expense_name || 'Unspecified') === S.fName) && (!S.fArea || (t.area || 'Not set') === S.fArea) && (!S.fBudget || (t.budget || 'Not set') === S.fBudget) && (!S.fType || t.tx_type === S.fType) &&
      (!q || [t.description, t.expense_name, t.person, t.tx_type, t.budget, t.area].some(x => (x || '').toLowerCase().includes(q))));
    const sum = rows.reduce((a, t) => a + Number(t.cash_effect), 0);
    const days = []; let cur = null;
    for (const t of rows.slice(0, 300)) { if (!cur || cur.d !== t.tx_date) days.push(cur = { d: t.tx_date, rows: [], net: 0 }); cur.rows.push(t); cur.net += Number(t.cash_effect) || 0; }
    $('#rows').innerHTML = `<p class="mut count">${rows.length} ${rows.length === 1 ? 'entry' : 'entries'} · net ${money(sum)}</p>${S.fName || S.fArea || S.fBudget || (S.listFrom && S.listMonth === 'all') ? `<p class="lfilter"><span>Only <b>${esc([S.fName, S.fArea, S.fBudget].filter(Boolean).join(' · ') || 'all')}</b>${S.listFrom && S.listMonth === 'all' ? (S.listTo && S.listTo < ym(today()) ? ` in ${monthLabel(S.listFrom)} – ${monthLabel(S.listTo)}` : ` since ${monthLabel(S.listFrom)}`) : ''}</span><button class="link" id="lAll">Show everything</button></p>` : ''}` +
      (days.length ? `<div class="card daylist">${days.map(g => `<section class="day"><h3 class="day-h"><span>${dayLabel(g.d)}</span><span>${g.rows.length > 1 && g.net ? money(g.net) : ''}</span></h3>${g.rows.map(t => txRow(t)).join('')}</section>`).join('')}</div>` : '<p class="card mut">Nothing matches. Try another word or "All months".</p>') +
      (rows.length > 300 ? '<p class="mut">Showing the newest 300 — pick a month to see the rest.</p>' : '');
    bindRows($('#rows'));
    if ($('#lAll')) $('#lAll').onclick = () => { S.listFrom = null; S.listTo = null; S.fName = null; S.fArea = null; S.fBudget = null; draw(); };
  };
  $('#lm').onchange = e => { S.listMonth = e.target.value; S.listFrom = null; S.listTo = null; draw(); };
  $('#lt').onchange = e => { S.fType = e.target.value; draw(); };
  $('#lq').oninput = e => { S.q = e.target.value; draw(); };
  draw();
}

/* ================= Dashboard ================= */
/* where the money goes, plan vs you, and where to stop — for a chosen period */
const CAT_COL = { Needs: '#2563eb', Wants: '#ea580c', Sadakah: '#0d9488', Saving: '#16a34a', Investment: '#7c3aed' };
const UNKNOWN_COL = '#94a3b8', AREA_COL = ['#0f172a', '#475569', '#94a3b8', '#cbd5e1', '#e2e8f0'];
const PERIODS = [['month', 'Month'], ['3m', '3 months'], ['year', 'Year'], ['all', 'All']];
const PERIOD_PHRASE = { month: 'this month', '3m': 'in the last 3 months', year: 'this year', all: 'in total' };
const periodPhrase = p => p === 'year' && selYear() !== today().slice(0, 4) ? `in ${selYear()}` : PERIOD_PHRASE[p];
const isVague = n => !n || /^(unspecified|others?)$/i.test(n);
const selMonth = () => S.dashMonth || ym(today());
const selYear = () => S.dashYear || today().slice(0, 4);
function periodMonths(p) {
  const cur = ym(today());
  if (p === 'month') return [selMonth()];
  if (p === '3m') return [addMonths(cur, -2), addMonths(cur, -1), cur];
  const all = months().filter(m => m <= cur).reverse();
  return p === 'year' ? all.filter(m => m.slice(0, 4) === selYear()) : all;
}
function dashData(p) {
  const ms = periodMonths(p), inP = new Set(ms), B = ms.map(budget);
  const base = B.reduce((a, b) => a + b.base, 0);
  const cats = S.targets.map(t => {
    const act = B.reduce((a, b) => a + (b.cats.find(c => c.cat === t.category)?.act || 0), 0);
    return { cat: t.category, pct: +t.pct, act, goal: base * t.pct / 100, share: base > 0 ? act / base * 100 : 0, save: SAVE.includes(t.category) };
  });
  const exp = S.txs.filter(t => t.tx_type === 'Expense' && inP.has(txMonth(t)));
  const total = exp.reduce((a, t) => a + +t.amount, 0);
  const by = (key, rows) => { const o = {}; for (const t of rows) { const k = key(t); (o[k] = o[k] || { k, s: 0, n: 0, b: {} }); o[k].s += +t.amount; o[k].n++; o[k].b[t.budget || ''] = (o[k].b[t.budget || ''] || 0) + +t.amount; } return Object.values(o).sort((a, b) => b.s - a.s); };
  const names = by(t => t.expense_name || 'Unspecified', exp);
  const stop = by(t => t.expense_name, exp.filter(t => t.budget === 'Wants' && t.expense_name !== MIXED && !isVague(t.expense_name))).slice(0, 4);
  const areas = by(t => t.area || 'Not set', exp);
  return { ms, base, cats, total, names, stop, areas };
}
/* spending groups: a budget (Needs/Wants/Sadakah) or an area (Personal/Family…), or both */
const AREA_PAL = { Family: '#475569', Personal: '#7c3aed', Sadakah: '#0d9488', 'Loans & repayments': '#b45309' };
const grpCol = g => g.budget && !g.area ? CAT_COL[g.budget] || UNKNOWN_COL : AREA_PAL[g.area] || (g.budget ? CAT_COL[g.budget] : null) || '#64748b';
const grpName = g => [g.area, g.budget].filter(Boolean).join(' · ');
const inGrp = (t, g) => t.tx_type === 'Expense' && (!g.area || (t.area || 'Not set') === g.area) && (!g.budget || (t.budget || 'Not set') === g.budget);
const spentIn = ms => { const s = new Set(ms); return S.txs.filter(t => t.tx_type === 'Expense' && s.has(txMonth(t))); };
/* which months are "now" and which are "usual" for each period; only months with any spending count */
function cmpWindow(p) {
  const cur = ym(today()), has = new Set(S.txs.filter(t => t.tx_type === 'Expense').map(txMonth));
  const back = (from, n) => Array.from({ length: n }, (_, i) => addMonths(from, -(i + 1))).filter(m => has.has(m));
  if (p === 'month') { const m = selMonth(); return { now: [m], usual: back(m, 12), label: `${monthLabel(m)}${m === cur ? ' so far' : ''} vs your usual month` }; }
  if (p === '3m' || p === 'all') { const now = [addMonths(cur, -2), addMonths(cur, -1), cur], usual = p === '3m' ? back(now[0], 12) : [...has].filter(m => m < now[0]);
    return { now, usual, label: p === '3m' ? 'last 3 months vs the 12 before' : 'last 3 months vs all the months before' }; }
  const y = selYear(), now = periodMonths('year');
  return { now, usual: back(now[0], 12), label: `${y} vs ${+y - 1}, per month` };
}
function perMonth(g, ms) {
  const set = new Set(ms), rows = S.txs.filter(t => inGrp(t, g) && set.has(txMonth(t)));
  const n = Math.max(1, new Set(S.txs.filter(t => t.tx_type === 'Expense' && set.has(txMonth(t))).map(txMonth)).size);
  return rows.reduce((a, t) => a + +t.amount, 0) / n;
}
function vsUsual(now, usual) {
  if (!(usual > 0)) return now > 0 ? { cls: 'up', txt: 'new' } : { cls: 'same', txt: '—' };
  const d = (now - usual) / usual * 100;
  return Math.abs(d) < 10 ? { cls: 'same', txt: 'about the same', d } : { cls: d > 0 ? 'up' : 'down', txt: `${d > 0 ? '↑' : '↓'} ${Math.round(Math.abs(d))}%`, d };
}
function openGroup(g) { S.brk = g; go('brk'); }
const sumAmt = rows => rows.reduce((a, t) => a + +t.amount, 0);
const shortDay = d => `${+d.slice(8)} ${MON[+d.slice(5, 7) - 1]}`;
/* which entries came from the Google Sheet (to explain why the app's total can differ from the sheet's) */
async function loadSheetIds() {
  if (S.sheetIdsLoading || S.sheetIds !== undefined) return;
  S.sheetIdsLoading = true;
  try { const recs = await fetchSheetRows(); S.sheetIds = new Set(recs.map(r => r.tx_id).filter(Boolean)); } catch { S.sheetIds = null; }
  S.sheetIdsLoading = false;
  if (S.view === 'dash' && S.dashPeriod === 'month') render();
}
const appOnly = t => S.sheetIds instanceof Set && S.sheetIds.size > 0 && !S.sheetIds.has(t.id);

/* one month, read like the sheet's Dashboard tab: totals, plan vs actual, and every entry grouped by area */
function monthStatement(m) {
  const b = budget(m), cur = ym(today()), rows = S.txs.filter(t => txMonth(t) === m);
  const exp = rows.filter(t => t.tx_type === 'Expense').sort((a, c) => a.tx_date < c.tx_date ? -1 : a.tx_date > c.tx_date ? 1 : 0);
  const spent = sumAmt(exp), saves = rows.filter(t => t.tx_type === 'Savings/investment'), saved = sumAmt(saves);
  const outs = rows.filter(takesFromSavings), fromSav = sumAmt(outs), fixes = rows.filter(t => t.tx_type === 'Savings correction');
  const incomes = S.txs.filter(t => isEarned(t.tx_type) && fundsMonth(t) === m);
  const recvHere = rows.filter(t => isEarned(t.tx_type) && fundsMonth(t) !== m);
  const otherIn = rows.filter(t => signOf(t.tx_type) > 0 && !isEarned(t.tx_type) && t.tx_type !== 'Savings withdrawal');
  const otherOut = rows.filter(t => signOf(t.tx_type) < 0 && t.tx_type !== 'Expense' && t.tx_type !== 'Savings/investment');
  const left = b.left;
  const recvDates = [...new Set(incomes.map(t => shortDay(t.tx_date)))];
  const tile = (label, val, sub, cls = '') => `<div class="m-tile ${cls}"><span>${label}</span><b>${val}</b><small>${sub}</small></div>`;
  const tiles = `<div class="m-tiles">
    ${tile('Income for this month', b.base ? money(b.base) : '—', b.base ? `received ${recvDates.slice(0, 2).join(', ')}${recvDates.length > 2 ? '…' : ''}` : 'none set yet', b.base ? '' : 'empty')}
    ${tile(`Spent · ${exp.length} ${exp.length === 1 ? 'entry' : 'entries'}`, money(spent), 'includes Sadakah and loans')}
    ${tile('Saved', money(saved), fromSav ? `${money(fromSav)} taken out` : 'Saving + Investment')}
    ${tile('Left', b.base ? (left < 0 ? '−' + money(-left) : money(left)) : '—', b.base ? (left < 0 ? 'more than came in' : fromSav ? `includes ${money(fromSav)} from savings` : 'income − spent − saved') : 'add income to see this', b.base && left < 0 ? 'neg' : '')}
  </div>`;
  const noBase = !b.base ? `<p class="m-note">No income is set to pay for ${monthLabel(m)}. Add the income you received and choose ${monthLabel(m)} as the month it pays for${recvHere.length ? `. Income received in ${monthLabel(m)} (${money(sumAmt(recvHere))}) pays for ${monthLabel(addMonths(m, 1))}` : ''}. <button class="link" id="mAddIncome">Add income</button></p>`
    : recvHere.length ? `<p class="m-note">Received in ${monthLabel(m)}: ${money(sumAmt(recvHere))}. That pays for ${monthLabel(addMonths(m, 1))}.</p>` : '';
  // plan vs actual
  const plan = `<section class="card"><div class="d-head"><h3>Plan vs actual</h3><span class="mut">${b.base ? `from ${money(b.base)} income` : 'no income set'}</span></div>
    <table class="m-plan"><thead><tr><th>Category</th><th>Goal</th><th>Actual</th><th>Left</th></tr></thead><tbody>
    ${b.cats.map(c => { const over = !c.save && c.act > c.goal + 0.5 && b.base;
      return `<tr><td><i style="background:${CAT_COL[c.cat] || UNKNOWN_COL}"></i>${esc(c.cat)} <small class="mut">${c.pct}%</small></td><td>${b.base ? money(c.goal) : '—'}</td><td>${money(c.act)}</td>
      <td class="${over ? 'neg' : c.save && b.base && c.act >= c.goal ? 'pos' : ''}">${!b.base ? '—' : c.save ? (c.act >= c.goal ? 'done' : money(c.goal - c.act)) : over ? '−' + money(c.act - c.goal) : money(c.goal - c.act)}</td></tr>`; }).join('')}
    </tbody></table>${b.cats.some(c => !c.save && c.act > c.goal + 0.5) && b.base ? `<p class="d-hint neg">${b.cats.filter(c => !c.save && c.act > c.goal + 0.5).map(c => `${esc(c.cat)} is ${money(c.act - c.goal)} over`).join(' · ')}</p>` : ''}</section>`;
  // where it went: every entry, grouped by area
  const areaOf = t => t.area || 'Not set', groups = {};
  for (const t of exp) (groups[areaOf(t)] = groups[areaOf(t)] || []).push(t);
  const ordered = Object.entries(groups).sort((a, c) => sumAmt(c[1]) - sumAmt(a[1]));
  const entry = t => `<button type="button" class="m-en" data-id="${t.id}"><span class="m-d">${shortDay(t.tx_date)}</span>
    <span class="m-w"><span>${esc(t.expense_name || 'Unspecified')}${t.description ? ` <span class="mut">· ${esc(t.description)}</span>` : ''}</span>
    <small class="mut">${[t.budget, t.person, fromSavings(t) ? 'from savings' : ''].filter(x => x && x !== 'Not applicable').map(esc).join(' · ')}${appOnly(t) ? ' <span class="m-app">app only</span>' : ''}</small></span>
    <b>${money(t.amount)}</b></button>`;
  const went = `<section class="card m-went"><div class="d-head"><h3>Where it went</h3><span class="mut">${money(spent)} · tap to open</span></div>
    ${ordered.length ? ordered.map(([a, list], i) => { const tot = sumAmt(list), byB = {};
      for (const t of list) byB[t.budget || 'Not set'] = (byB[t.budget || 'Not set'] || 0) + +t.amount;
      return `<details class="m-area" ${S.openAreas?.[m + a] ? 'open' : ''} data-a="${esc(a)}"><summary><i style="background:${AREA_PAL[a] || AREA_COL[Math.min(i, AREA_COL.length - 1)]}"></i>
        <span class="m-an"><b>${esc(a)}</b><small class="mut">${list.length} ${list.length === 1 ? 'entry' : 'entries'} · ${Object.entries(byB).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${esc(k)} ${money(v)}`).join(' · ')}</small></span>
        <span class="m-at"><b>${money(tot)}</b><small class="mut">${spent ? Math.round(tot / spent * 100) : 0}%</small></span><span class="m-chev" aria-hidden="true"></span></summary>
        <div class="m-list">${list.map(entry).join('')}</div></details>`; }).join('')
      : '<p class="mut">Nothing spent in this month.</p>'}
    ${(() => { if (!(S.sheetIds instanceof Set) || !S.sheetIds.size || !exp.length) return '';
      const ao = exp.filter(appOnly); return ao.length ? `<p class="m-note">From your Google Sheet: <b>${money(spent - sumAmt(ao))}</b>. Added only in the app: <b>${money(sumAmt(ao))}</b> (${ao.length} ${ao.length === 1 ? 'entry' : 'entries'} marked <span class="m-app">app only</span>). If your sheet shows a different total, upload the latest CSV from More → Update from Google Sheet.</p>`
        : '<p class="m-note">Every entry here came from your Google Sheet. If your sheet shows a different total, upload the latest CSV from More → Update from Google Sheet.</p>'; })()}
  </section>`;
  // saved, income and other money
  const mini = (title, list, note = '') => list.length ? `<details class="m-area m-small" ${S.openAreas?.[m + title] ? 'open' : ''} data-a="${esc(title)}"><summary><span class="m-an"><b>${title}</b><small class="mut">${list.length} ${list.length === 1 ? 'entry' : 'entries'}${note}</small></span><span class="m-at"><b>${money(sumAmt(list))}</b></span><span class="m-chev" aria-hidden="true"></span></summary>
    <div class="m-list">${list.map(t => `<button type="button" class="m-en" data-id="${t.id}"><span class="m-d">${shortDay(t.tx_date)}</span><span class="m-w"><span>${esc(t.tx_type === 'Expense' ? t.expense_name || '' : t.tx_type)}${t.expense_name && t.tx_type !== 'Expense' ? ` <span class="mut">· ${esc(t.expense_name)}</span>` : ''}${t.description ? ` <span class="mut">· ${esc(t.description)}</span>` : ''}</span><small class="mut">${[t.budget, t.person, +t.grams ? fmtG(+t.grams) : '', isEarned(t.tx_type) ? `pays for ${monthLabel(fundsMonth(t))}` : ''].filter(x => x && x !== 'Not applicable').map(esc).join(' · ')}${appOnly(t) ? ' <span class="m-app">app only</span>' : ''}</small></span><b>${money(t.amount)}</b></button>`).join('')}</div></details>` : '';
  const side = `<section class="card"><div class="d-head"><h3>Money in and saved</h3></div>
    ${mini('Income for this month', incomes)}${mini('Put into savings', saves)}${mini('Taken out of savings', outs)}${mini('Savings correction', fixes, ' · not counted above')}${mini('Other money in', otherIn)}${mini('Other money out', otherOut)}${mini(`Received now, pays for ${MON[+addMonths(m, 1).slice(5) - 1]}`, recvHere)}
    ${!incomes.length && !saves.length && !outs.length && !otherIn.length && !otherOut.length && !recvHere.length ? '<p class="mut">Nothing recorded.</p>' : ''}</section>`;
  // fixed bills for this month
  const billsExp = b.bills.reduce((a, x) => a + +x.expected, 0), billsPaid = b.bills.reduce((a, x) => a + Math.min(x.paid, +x.expected), 0);
  const bills = b.bills.length ? `<section class="card"><div class="d-head"><h3>Fixed bills</h3><span class="mut">${money(billsPaid)} of ${money(billsExp)} paid</span></div>
    ${b.bills.map(x => `<div class="bill"><span class="dot ${x.status}"></span><span class="grow">${esc(x.name)}</span><small class="mut">${x.paid ? money(x.paid) + ' / ' : ''}${money(x.expected)}</small><span class="tag ${x.status}">${x.status === 'paid' ? 'Paid' : x.status === 'part' ? 'Part' : 'Due'}</span></div>`).join('')}</section>` : '';
  const ms = months().filter(x => x <= cur);
  const nav = `<div class="m-nav"><button type="button" class="m-step" id="mPrev" aria-label="Previous month" ${m <= ms[ms.length - 1] ? 'disabled' : ''}>‹</button>
    <select id="mPick" aria-label="Month">${ms.map(x => `<option value="${x}" ${x === m ? 'selected' : ''}>${MON[+x.slice(5) - 1]} ${x.slice(0, 4)}${x === cur ? ' (now)' : ''}</option>`).join('')}</select>
    <button type="button" class="m-step" id="mNext" aria-label="Next month" ${m >= cur ? 'disabled' : ''}>›</button></div>`;
  return `${nav}${tiles}${noBase}<div class="mgrid">${went}<div class="m-side">${plan}${m === cur ? savingsCard() : ''}${side}${bills}</div></div>`;
}
function wireMonth() {
  const step = n => { S.dashMonth = addMonths(selMonth(), n); render(); };
  if ($('#mPrev')) $('#mPrev').onclick = () => step(-1);
  if ($('#mNext')) $('#mNext').onclick = () => step(1);
  if ($('#mPick')) $('#mPick').onchange = e => { S.dashMonth = e.target.value; render(); };
  document.querySelectorAll('.m-area').forEach(d => d.ontoggle = () => { S.openAreas = S.openAreas || {}; S.openAreas[selMonth() + d.dataset.a] = d.open; });
  document.querySelectorAll('.m-en').forEach(r => r.onclick = () => editTx(r.dataset.id));
  if ($('#mAddIncome')) $('#mAddIncome').onclick = () => { S.addKind = 'received'; go('add'); };
}

/* your savings right now: cash + gold (Dashboard: Month for the current month, and the longer periods) */
function savingsCard() {
  const sv = savingsStatus(), G = sv.gold, price = +S.settings.gold_price || 0;
  const worth = price * G.grams, gain = worth - G.cost;
  return `<section class="card d-wide" id="dSavings"><div class="d-head"><h3>Your savings now</h3><span class="mut">${money(sv.total)} at what you paid</span></div>
    <div class="d-hold">
      <div class="d-tile"><span class="mut">Cash</span><b>${money(sv.cash)}</b><small class="mut">saved, after what you took out</small></div>
      <div class="d-tile gold"><span class="mut">Gold</span><b>${fmtG(G.grams)}</b><small class="mut">you paid ${money(G.cost)}</small></div>
    </div>
    ${G.buys.length ? `<div class="d-gold">
      <p>Average <b>${money(G.perGram)}</b> per gram${G.fees ? `, plus <b>${money(G.fees)}</b> in collection fees` : ''}.</p>
      <p class="mut">${Object.entries(G.where).filter(([, g]) => Math.abs(g) > 0.00005).map(([w, g]) => `${esc(w)} ${fmtG(g)}`).join(' · ')}</p>
      <div class="d-price"><label for="goldPrice">Today's price per gram</label>
        <div class="row"><span class="d-cur">৳</span><input id="goldPrice" inputmode="decimal" placeholder="e.g. 21000" value="${price || ''}"><button class="sm" id="goldSave">Update</button></div>
        ${price ? `<p>Worth about <b>${money(worth)}</b> today · <b class="${gain < 0 ? 'neg' : 'pos'}">${gain < 0 ? 'loss' : 'gain'} ${money(Math.abs(gain))}</b></p>` : '<p class="mut">Enter today\'s price to see what your gold is worth.</p>'}</div>
      <details class="d-buys"><summary>${G.buys.length} gold ${G.buys.length === 1 ? 'buy' : 'buys'}</summary>
        <table class="tbl d-tbl"><tr><th>Date</th><th>Grams</th><th>Paid</th><th>Per gram</th></tr>
        ${G.buys.map(t => `<tr data-id="${t.id}"><td>${fmtDate(t.tx_date)}</td><td>${+t.grams ? fmtG(+t.grams) : '<span class="neg">add</span>'}</td><td>${money(t.amount)}${+t.fee ? `<br><small class="mut">fee ${money(t.fee)}</small>` : ''}</td><td>${+t.grams ? money((t.amount - (+t.fee || 0)) / t.grams) : '—'}</td></tr>`).join('')}</table>
        <small class="mut">Tap a row to edit it.</small></details>
      ${G.noGrams ? `<p class="neg d-hint">${G.noGrams} gold ${G.noGrams === 1 ? 'buy has' : 'buys have'} no grams yet. Open it and add the grams.</p>` : ''}
    </div>` : ''}
    <p class="mut d-hint">Spent from savings? Use Add → Spent → Paid from Savings. To put money in or only take it out, use Add → Saved.</p></section>`;
}
function wireSavings() {
  document.querySelectorAll('.d-tbl tr[data-id]').forEach(r => r.onclick = () => editTx(r.dataset.id));
  if ($('#goldSave')) $('#goldSave').onclick = async () => {
    const v = parseFloat(String($('#goldPrice').value).replace(/[,৳\s]/g, ''));
    if (!(v > 0)) { toast('Enter the price for 1 gram'); return $('#goldPrice').focus(); }
    S.settings.gold_price = v; saveCache(); render();
    const { error } = await sb.from('app_settings').upsert({ key: 'gold_price', value: v });
    toast(error ? (isNetErr(error) ? 'Saved on this device. It will sync when you are online.' : error.message) : 'Gold price updated');
  };
}

/* month by month (or year by year), like the sheet's Yearly Dashboard */
function periodTable(p, ms) {
  const byYear = p === 'all', keys = byYear ? [...new Set(ms.map(m => m.slice(0, 4)))].sort() : [...ms].sort();
  const pick = k => S.txs.filter(t => byYear ? txMonth(t).slice(0, 4) === k : txMonth(t) === k);
  const cols = [['Income', r => sumAmt(r.filter(t => isEarned(t.tx_type)))], ['Spent', r => sumAmt(r.filter(t => t.tx_type === 'Expense'))],
    ['Family', r => sumAmt(r.filter(t => t.tx_type === 'Expense' && t.area === 'Family'))], ['Personal', r => sumAmt(r.filter(t => t.tx_type === 'Expense' && t.area === 'Personal'))],
    ['Sadakah', r => sumAmt(r.filter(t => t.tx_type === 'Expense' && t.area === 'Sadakah'))], ['Other', r => sumAmt(r.filter(t => t.tx_type === 'Expense' && !['Family', 'Personal', 'Sadakah'].includes(t.area)))],
    ['Saving', r => sumAmt(r.filter(t => t.tx_type === 'Savings/investment' && t.budget !== 'Investment'))], ['Investment', r => sumAmt(r.filter(t => t.tx_type === 'Savings/investment' && t.budget === 'Investment'))]];
  const data = keys.map(k => { const r = pick(k); return { k, v: cols.map(([, f]) => f(r)) }; });
  const tot = cols.map((_, i) => data.reduce((a, d) => a + d.v[i], 0));
  const cell = (v, i, spentV) => `<td data-l="${cols[i][0]}">${v ? money(v) : '–'}${i >= 2 && i <= 5 && v && spentV ? `<small>${Math.round(v / spentV * 100)}%</small>` : ''}</td>`;
  const label = k => byYear ? k : MON[+k.slice(5) - 1];
  return `<section class="card d-wide"><div class="d-head"><h3>${byYear ? 'Year by year' : 'Month by month'}</h3><span class="mut">income by date received · tap a row</span></div>
    <div class="m-tabw"><table class="m-tab"><thead><tr><th>${byYear ? 'Year' : 'Month'}</th>${cols.map(c => `<th>${c[0]}</th>`).join('')}</tr></thead><tbody>
    ${data.map(d => `<tr ${byYear ? `data-y="${d.k}"` : `data-m="${d.k}"`} tabindex="0"><th scope="row">${label(d.k)}</th>${d.v.map((v, i) => cell(v, i, d.v[1])).join('')}</tr>`).join('')}
    </tbody><tfoot><tr><th scope="row">Total</th>${tot.map((v, i) => cell(v, i, tot[1])).join('')}</tr></tfoot></table></div>
    <p class="mut d-hint">Spent includes Sadakah and loan repayments. Family, Personal, Sadakah and Other add up to Spent; the small % is their share of it.</p></section>`;
}
function wireTable() {
  document.querySelectorAll('.m-tab tr[data-m]').forEach(r => r.onclick = r.onkeydown = e => { if (e.type === 'keydown' && e.key !== 'Enter') return; S.dashPeriod = 'month'; S.dashMonth = r.dataset.m; render(); window.scrollTo(0, 0); });
  document.querySelectorAll('.m-tab tr[data-y]').forEach(r => r.onclick = r.onkeydown = e => { if (e.type === 'keydown' && e.key !== 'Enter') return; S.dashPeriod = 'year'; S.dashYear = r.dataset.y; render(); window.scrollTo(0, 0); });
}
function dashAlert(p, d) {
  const cur = ym(today()), icon = k => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${k === 'bad' ? '<path d="M12 3l9.5 17h-19z"/><path d="M12 10v4M12 17.5v.01"/>' : k === 'good' ? '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>' : '<circle cx="12" cy="12" r="9"/><path d="M12 8v.01M12 11v5"/>'}</svg>`;
  const card = (k, head, sub, extra = '') => `<section class="d-alert ${k}" role="status">${icon(k)}<div><p class="d-alert-h">${head}</p><p class="d-alert-s">${sub}</p>${extra}</div></section>`;
  if (d.base <= 0) return card('info', p === 'month' ? `No income is paying for ${monthLabel(cur)} yet` : 'No income is set for this period',
    p === 'month' ? 'Without it there is no plan to compare against. Your spending is still shown below.' : 'Pick a longer period, or add the income you received.',
    p === 'month' ? '<button class="sm" id="dAddIncome">Add income</button>' : '');
  const over = d.cats.filter(c => !c.save && c.act > c.goal + 1).sort((a, b) => (b.act - b.goal) - (a.act - a.goal))[0];
  if (over) return card('bad', `${esc(over.cat)} took ${Math.round(over.share)}% of your income`, `Your plan is ${over.pct}%. That's ${money(over.act - over.goal)} more than planned ${periodPhrase(p)}.`);
  const spend = d.cats.filter(c => !c.save).map(c => `${esc(c.cat)} ${Math.round(c.share)}%`).join(' · ');
  return card('good', 'Your spending is within your plan', `${spend} of your income ${periodPhrase(p)}.`);
}
function viewDash() {
  const p = S.dashPeriod || (S.dashPeriod = 'month'), cur = ym(today());
  const chips = `<div class="chips d-periods" role="group" aria-label="Period">${PERIODS.map(([k, l]) => `<button type="button" class="chip ${k === p ? 'on' : ''}" data-p="${k}" aria-pressed="${k === p}">${l}</button>`).join('')}</div>`;
  const wirePeriods = () => document.querySelectorAll('.d-periods .chip').forEach(c => c.onclick = () => { S.dashPeriod = c.dataset.p; render(); });
  if (p === 'month') {
    if (S.sheetIds === undefined) loadSheetIds();
    const m = selMonth();
    $('#main').innerHTML = `<header class="home-head"><h2>Dashboard</h2><span class="mut">${monthLabel(m)}</span></header>${chips}${monthStatement(m)}`;
    wirePeriods(); wireMonth(); wireSavings(); return;
  }
  const d = dashData(p);
  const years = [...new Set(months().filter(m => m <= cur).map(m => m.slice(0, 4)))].sort();
  const range = p === 'year' ? `<span class="y-nav"><button type="button" class="m-step" id="yPrev" aria-label="Previous year" ${selYear() <= years[0] ? 'disabled' : ''}>‹</button><b>${selYear()}</b><button type="button" class="m-step" id="yNext" aria-label="Next year" ${selYear() >= cur.slice(0, 4) ? 'disabled' : ''}>›</button></span>`
    : d.ms.length > 1 ? `${monthLabel(d.ms[0])} – ${monthLabel(d.ms[d.ms.length - 1])}` : monthLabel(d.ms[0]);
  // plan vs you: scale so the biggest share or plan fits
  const scale = Math.max(50, ...d.cats.map(c => Math.max(c.share, c.pct))) * 1.08;
  const plan = d.base > 0 ? `<section class="card"><div class="d-head"><h3>Plan vs you</h3><span class="mut">share of income · line = your plan</span></div>
    ${d.cats.map(c => { const bad = c.save ? c.act < c.goal - 1 : c.act > c.goal + 1;
      return `<div class="d-meter"><div class="row"><span class="grow">${esc(c.cat)}</span><b class="${bad && !c.save ? 'neg' : ''}">${Math.round(c.share)}%</b><span class="mut d-plan">plan ${c.pct}%</span></div>
      <div class="d-track"><i style="width:${Math.min(100, c.share / scale * 100)}%;background:${CAT_COL[c.cat] || UNKNOWN_COL}"></i><span class="d-mark" style="left:${c.pct / scale * 100}%"></span></div>
      <small class="mut">${money(c.act)} of ${money(c.goal)} planned${c.save ? (c.act >= c.goal ? ' · goal reached' : ` · ${money(c.goal - c.act)} short`) : bad ? ` · <span class="neg">${money(c.act - c.goal)} over</span>` : ` · ${money(c.goal - c.act)} left`}</small></div>`; }).join('')}</section>` : '';
  // where the money went
  const top = d.names.slice(0, 7), rest = d.names.slice(7), mx = top[0]?.s || 1;
  const colorOf = g => g.k === MIXED || isVague(g.k) ? UNKNOWN_COL : CAT_COL[Object.entries(g.b).sort((a, b) => b[1] - a[1])[0][0]] || UNKNOWN_COL;
  const went = `<section class="card"><div class="d-head"><h3>Where your money went</h3><span class="mut">${money(d.total)} spent</span></div>
    ${top.length ? top.map(g => `<button type="button" class="d-bar" data-q="${esc(g.k)}"><span class="d-n">${esc(g.k)}</span><span class="d-b"><i style="width:${Math.max(1, g.s / mx * 100)}%;background:${colorOf(g)}"></i></span><span class="d-v">${money(g.s)}</span></button>
      ${g.k === MIXED && d.total ? `<div class="d-unknown"><span class="tag due">${Math.round(g.s / d.total * 100)}% unknown</span><span>no category yet</span><button class="link" id="dMix">Break it down</button></div>` : ''}`).join('')
      + (rest.length ? `<div class="d-bar d-other"><span class="d-n">${rest.length} others</span><span class="d-b"><i style="width:${Math.max(1, rest.reduce((a, g) => a + g.s, 0) / mx * 100)}%;background:var(--line)"></i></span><span class="d-v">${money(rest.reduce((a, g) => a + g.s, 0))}</span></div>` : '')
      + `<div class="d-legend">${['Needs', 'Wants', 'Sadakah'].map(k => `<span><i style="background:${CAT_COL[k]}"></i>${k}</span>`).join('')}<span><i style="background:${UNKNOWN_COL}"></i>Unknown</span></div><p class="mut d-hint">Tap a row to see those entries.</p>`
      : '<p class="mut">No spending recorded in this period.</p>'}</section>`;
  // where to stop
  const stop = `<section class="card"><div class="d-head"><h3>Where to stop</h3><span class="mut">your biggest Wants</span></div>
    ${d.stop.length ? d.stop.map(g => `<div class="d-stop"><span class="grow"><b>${esc(g.k)}</b><small class="mut">${g.n} ${g.n === 1 ? 'time' : 'times'}${g.n > 1 ? ` · about ${money(g.s / g.n)} each` : ''} · ${money(g.s)}</small></span><span class="d-save">Cut half<b>save ${money(g.s / 2)}</b></span></div>`).join('')
      : '<p class="mut">No Wants spending in this period.</p>'}</section>`;
  // wants each month, against that month's own limit
  const wm = p === 'month' ? Array.from({ length: 6 }, (_, i) => addMonths(cur, i - 5)) : d.ms.slice(-12);
  const W = wm.map(m => { const b = budget(m); return { m, act: b.wants?.act || 0, goal: b.wants?.goal || 0 }; });
  const wmx = Math.max(1, ...W.map(w => Math.max(w.act, w.goal)));
  const judged = W.filter(w => w.goal > 0), overN = judged.filter(w => w.act > w.goal).length;
  const worst = [...W].sort((a, b) => b.act - a.act).filter(w => w.act > 0).slice(0, 2);
  const wants = `<section class="card"><div class="d-head"><h3>Wants each month</h3><span class="mut">dash = that month's limit</span></div>
    <div class="d-cols" role="img" aria-label="Wants spending per month: ${W.map(w => `${monthLabel(w.m)} ${money(w.act)}${w.goal ? ` of ${money(w.goal)} limit` : ''}`).join(', ')}">
    ${W.map(w => `<div class="d-col" title="${monthLabel(w.m)}: ${money(w.act)}${w.goal ? ` of ${money(w.goal)}` : ' · no income set'}"><div class="d-colbox">${w.goal ? `<span class="d-lim" style="bottom:${w.goal / wmx * 100}%"></span>` : ''}<i class="${w.goal && w.act > w.goal ? 'over' : ''}" style="height:${w.act ? Math.max(2, w.act / wmx * 100) : 0}%"></i></div><span>${MON[+w.m.slice(5) - 1].slice(0, W.length > 8 ? 1 : 3)}</span></div>`).join('')}</div>
    <p class="mut d-hint">${judged.length ? `Over the limit in <b class="${overN ? 'neg' : ''}">${overN} of ${judged.length}</b> months` : 'No limits set for these months'}${worst.length ? ` · most: ${worst.map(w => `${MON[+w.m.slice(5) - 1]} ${money(w.act)}`).join(', ')}` : ''}</p></section>`;
  // compared with usual
  const W2 = cmpWindow(p), groups = [{ budget: 'Needs' }, { budget: 'Wants' }, { budget: 'Sadakah' }, ...d.areas.filter(a => ['Personal', 'Family'].includes(a.k)).map(a => ({ area: a.k }))];
  const cmp = groups.map(g => ({ g, now: perMonth(g, W2.now), usual: W2.usual.length ? perMonth(g, W2.usual) : 0 })).filter(r => r.now || r.usual);
  const cmx = Math.max(1, ...cmp.map(r => Math.max(r.now, r.usual))) * 1.04;
  const worstUp = cmp.map(r => ({ ...r, diff: r.now - r.usual })).filter(r => r.usual > 0 && r.now > r.usual * 1.1).sort((a, b) => b.diff - a.diff)[0];
  const compare = `<section class="card"><div class="d-head"><h3>Compared with usual</h3><span class="mut">${esc(W2.label)}</span></div>
    ${!W2.usual.length ? '<p class="mut">Not enough earlier months to compare with yet.</p>' : cmp.map(r => { const v = vsUsual(r.now, r.usual);
      return `<button type="button" class="d-cmp" data-g='${esc(JSON.stringify(r.g))}'><span class="d-n">${esc(grpName(r.g))}</span>
        <span class="d-ctrack"><i style="width:${Math.max(r.now ? 1 : 0, r.now / cmx * 100)}%;background:${grpCol(r.g)}"></i>${r.usual ? `<span class="d-mark" style="left:${r.usual / cmx * 100}%"></span>` : ''}</span>
        <span class="d-cv"><b>${money(r.now)}</b><small class="d-delta ${v.cls}">${v.txt}</small></span></button>`; }).join('')}
    ${W2.usual.length ? `<p class="mut d-hint">Per month. The black line is your usual month${worstUp ? ` · <b>${esc(grpName(worstUp.g))}</b> is up most: ${money(worstUp.diff)} a month more` : ''}. Tap a row for the details.</p>` : ''}</section>`;
  // who the money is for
  const areas = d.areas.slice(0, 4).concat(d.areas.length > 4 ? [{ k: 'Other', s: d.areas.slice(4).reduce((a, g) => a + g.s, 0), n: d.areas.slice(4).reduce((a, g) => a + g.n, 0), b: {} }] : []);
  const mAreas = (d.areas.some(a => ['Personal', 'Family'].includes(a.k)) ? d.areas.filter(a => ['Personal', 'Family'].includes(a.k)) : d.areas.filter(a => (a.b.Needs || 0) + (a.b.Wants || 0) > 0).slice(0, 2));
  const cell = (a, k) => { const v = a.b[k] || 0, mxv = Math.max(1, ...mAreas.flatMap(x => [x.b.Needs || 0, x.b.Wants || 0]));
    const a2 = 0.12 + 0.78 * v / mxv;
    return `<button type="button" class="d-cell ${k === 'Wants' ? 'w' : 'n'}${a2 > 0.55 ? ' dk' : ''}" style="--a:${a2.toFixed(2)}" data-g='${esc(JSON.stringify({ area: a.k, budget: k }))}' ${v ? '' : 'disabled'}><b>${money(v)}</b><small>${d.total ? Math.round(v / d.total * 100) : 0}%</small></button>`; };
  const wantsTot = d.areas.reduce((a, x) => a + (x.b.Wants || 0), 0), wantTop = [...d.areas].sort((a, b) => (b.b.Wants || 0) - (a.b.Wants || 0))[0];
  const whoFor = d.total ? `<section class="card"><div class="d-head"><h3>Who it's for</h3><span class="mut">${money(d.total)} spent</span></div>
    <div class="d-split" role="img" aria-label="${areas.map(a => `${esc(a.k)} ${Math.round(a.s / d.total * 100)}%`).join(', ')}">${areas.map((a, i) => `<i style="flex:${a.s};background:${AREA_PAL[a.k] || AREA_COL[i]}"></i>`).join('')}</div>
    ${areas.map((a, i) => `<button type="button" class="d-who" ${a.k === 'Other' ? 'disabled' : `data-g='${esc(JSON.stringify({ area: a.k }))}'`}><i style="background:${AREA_PAL[a.k] || AREA_COL[i]}"></i><span class="grow">${esc(a.k)}<small class="mut">${a.n} ${a.n === 1 ? 'entry' : 'entries'}</small></span><b>${money(a.s)}</b><small class="mut d-pc">${Math.round(a.s / d.total * 100)}%</small>${a.k === 'Other' ? '<span class="d-chev"></span>' : '<span class="d-chev">›</span>'}</button>`).join('')}
    ${mAreas.length ? `<div class="d-mx"><span></span><span class="mut">Needs</span><span class="mut">Wants</span>
      ${mAreas.map(a => `<span class="d-mxr">${esc(a.k)}</span>${cell(a, 'Needs')}${cell(a, 'Wants')}`).join('')}</div>
      ${wantsTot && wantTop?.b.Wants ? `<p class="d-hint"><b>${Math.round(wantTop.b.Wants / wantsTot * 100)}%</b> of your Wants ${wantTop.k === 'Personal' ? 'were for yourself' : `went to ${esc(wantTop.k)}`}.</p>` : ''}` : ''}</section>` : '';
  // this month's bills + emergency buffer (was "Budget details")
  const b = budget(cur), buf = bufferStatus();
  const billsExp = b.bills.reduce((a, x) => a + +x.expected, 0), billsPaid = b.bills.reduce((a, x) => a + Math.min(x.paid, +x.expected), 0);
  const bills = `<section class="card"><div class="d-head"><h3>Fixed bills · ${monthLabel(cur)}</h3><span class="mut">${money(billsPaid)} of ${money(billsExp)} paid</span></div>
    ${b.bills.map(x => `<div class="bill"><span class="dot ${x.status}"></span><span class="grow">${esc(x.name)}</span><small class="mut">${x.paid ? money(x.paid) + ' / ' : ''}${money(x.expected)}</small><span class="tag ${x.status}">${x.status === 'paid' ? 'Paid' : x.status === 'part' ? 'Part' : 'Due'}</span></div>`).join('') || '<p class="mut">Add your fixed bills in Settings.</p>'}</section>`;
  const buffer = `<section class="card"><div class="d-head"><h3>Emergency buffer</h3><span class="mut">${buf.months} months of bills</span></div>
    <div class="row"><b class="grow">${money(buf.saved)} saved</b><small class="mut">goal ${money(buf.target)}</small></div>
    <div class="track"><i style="width:${Math.min(100, buf.target ? buf.saved / buf.target * 100 : 0)}%;background:${buf.saved >= buf.target ? '#16a34a' : '#2563eb'}"></i></div>
    <small class="mut">${buf.saved >= buf.target ? 'Buffer complete. Extra savings can go to investment.' : `${money(buf.target - buf.saved)} to go.`} Investments recorded: ${money(buf.invested)}</small></section>`;
  $('#main').innerHTML = `<header class="home-head"><h2>Dashboard</h2><span class="mut">${range}</span></header>
  ${chips}
  ${dashAlert(p, d)}
  <div class="dgrid">${d.ms.length ? periodTable(p, d.ms) : ''}${plan}${compare}${whoFor}${went}${stop}${wants}${savingsCard()}${bills}${buffer}</div>`;
  wirePeriods(); wireTable(); wireSavings();
  if ($('#yPrev')) $('#yPrev').onclick = () => { S.dashYear = String(+selYear() - 1); render(); };
  if ($('#yNext')) $('#yNext').onclick = () => { S.dashYear = String(+selYear() + 1); render(); };
  document.querySelectorAll('.d-bar[data-q]').forEach(r => r.onclick = () => listFor({ name: r.dataset.q }, p, d.ms));
  document.querySelectorAll('#main [data-g]').forEach(r => r.onclick = () => openGroup(JSON.parse(r.dataset.g)));
  if ($('#dMix')) $('#dMix').onclick = openMixedList;
  if ($('#dAddIncome')) $('#dAddIncome').onclick = () => { S.addKind = 'received'; go('add'); };
}

/* open History filtered to an item / group for the chosen period */
function listFor(f, p, ms) {
  const cur = ym(today());
  S.q = ''; S.fName = f.name || null; S.fArea = f.area || null; S.fBudget = f.budget || null; S.fType = 'Expense';
  S.listMonth = p === 'month' ? ms[0] : 'all'; S.listFrom = p === '3m' || p === 'year' ? ms[0] : null; S.listTo = p === 'year' ? ms[ms.length - 1] : null; go('list');
}

/* ================= Group detail: Personal, Family, Wants… ================= */
function viewBrk() {
  const g = S.brk || { area: 'Personal' }, p = S.dashPeriod || 'year', ms = periodMonths(p), col = grpCol(g), cur = ym(today());
  const rows = spentIn(ms).filter(t => inGrp(t, g)), total = rows.reduce((a, t) => a + +t.amount, 0);
  const W2 = cmpWindow(p), now = perMonth(g, W2.now), usual = W2.usual.length ? perMonth(g, W2.usual) : 0, v = vsUsual(now, usual);
  const by = key => { const o = {}; for (const t of rows) { const k = key(t); (o[k] = o[k] || { k, s: 0, n: 0 }); o[k].s += +t.amount; o[k].n++; } return Object.values(o).sort((a, b) => b.s - a.s); };
  const items = by(t => t.expense_name || 'Unspecified');
  // the split inside this group: by budget for an area, by area for a budget
  const splitKey = g.area && !g.budget ? 'budget' : g.budget && !g.area ? 'area' : null;
  const parts = splitKey ? by(t => t[splitKey] || 'Not set') : [];
  const partCol = (k, i) => splitKey === 'budget' ? CAT_COL[k] || UNKNOWN_COL : AREA_PAL[k] || AREA_COL[Math.min(i, AREA_COL.length - 1)];
  // by month
  const bm = p === 'month' ? Array.from({ length: 6 }, (_, i) => addMonths(cur, i - 5)) : ms.slice(-12);
  const M = bm.map(m => ({ m, s: S.txs.filter(t => inGrp(t, g) && txMonth(t) === m).reduce((a, t) => a + +t.amount, 0) }));
  const withData = M.filter(x => x.s > 0), avg = withData.length ? perMonth(g, bm) : 0;
  const mmx = Math.max(1, ...M.map(x => x.s));
  const imx = items[0]?.s || 1, TOP = 12, shown = items.slice(0, TOP), more = items.slice(TOP);
  const range = ms.length > 1 ? `${monthLabel(ms[0])} – ${monthLabel(ms[ms.length - 1])}` : monthLabel(ms[0]);
  $('#main').innerHTML = `<button class="back" data-go="dash">${ICON.back}Dashboard</button>
  <header class="home-head"><h2 class="b-title"><i style="background:${col}"></i>${esc(grpName(g))}</h2><span class="mut">${range}</span></header>
  <div class="chips d-periods" role="group" aria-label="Period">${PERIODS.map(([k, l]) => `<button type="button" class="chip ${k === p ? 'on' : ''}" data-p="${k}" aria-pressed="${k === p}">${l}</button>`).join('')}</div>
  <section class="card b-sum">
    <div class="b-total"><b>${money(total)}</b><span class="mut">${rows.length} ${rows.length === 1 ? 'entry' : 'entries'}${ms.length > 1 && total && !W2.usual.length ? ` · about ${money(perMonth(g, ms))} a month` : ''}</span></div>
    ${W2.usual.length ? `<p class="b-vs"><span class="d-delta ${v.cls}">${v.txt}</span> <span class="mut">${money(now)} a month vs usual ${money(usual)} · ${esc(W2.label)}</span></p>` : ''}
    ${parts.length > 1 ? `<div class="d-split" role="img" aria-label="${parts.map(x => `${esc(x.k)} ${Math.round(x.s / total * 100)}%`).join(', ')}">${parts.map((x, i) => `<i style="flex:${x.s};background:${partCol(x.k, i)}"></i>`).join('')}</div>
      <div class="b-parts">${parts.map((x, i) => `<button type="button" class="b-part" data-g='${esc(JSON.stringify({ ...g, [splitKey]: x.k }))}'><i style="background:${partCol(x.k, i)}"></i>${esc(x.k)} <b>${Math.round(x.s / total * 100)}%</b><small class="mut">${money(x.s)}</small></button>`).join('')}</div>` : ''}
  </section>
  <div class="bgrid">
    <section class="card b-items"><div class="d-head"><h3>What it went on</h3><span class="mut">biggest first</span></div>
      ${shown.length ? shown.map((x, i) => `<button type="button" class="b-item" data-n="${esc(x.k)}"><span class="b-rank">${i + 1}</span>
        <span class="b-mid"><span class="b-name">${esc(x.k)}<small class="${x.k === MIXED ? 'neg' : 'mut'}">${x.n}×${x.k === MIXED ? ' · not sorted' : x.n > 1 ? ` · ~${money(x.s / x.n)} each` : ''}</small></span>
        <span class="b-bar"><i style="width:${Math.max(1, x.s / imx * 100)}%;background:${x.k === MIXED || isVague(x.k) ? UNKNOWN_COL : col}"></i></span></span>
        <span class="b-amt"><b>${money(x.s)}</b><small class="mut">${Math.round(x.s / total * 100)}%</small></span></button>`).join('')
        + (more.length ? `<p class="mut b-more">+ ${more.length} more · ${money(more.reduce((a, x) => a + x.s, 0))} <button class="link" id="bAll">See all entries</button></p>` : '')
        : '<p class="mut">Nothing spent here in this period.</p>'}
      ${items.some(x => x.k === MIXED) ? `<p class="d-hint">Mixed expenses hide what you really bought. <button class="link" id="bMix">Break it down</button></p>` : ''}
      ${shown.length ? '<p class="mut d-hint">Tap an item to see every entry and its date.</p>' : ''}</section>
    <section class="card"><div class="d-head"><h3>Each month</h3><span class="mut">dash = average${avg ? ` ${money(avg)}` : ''}</span></div>
      <div class="d-cols" role="img" aria-label="${esc(grpName(g))} per month: ${M.map(x => `${monthLabel(x.m)} ${money(x.s)}`).join(', ')}">
      ${M.map(x => `<div class="d-col" title="${monthLabel(x.m)}: ${money(x.s)}"><div class="d-colbox">${avg ? `<span class="d-lim" style="bottom:${avg / mmx * 100}%"></span>` : ''}<i style="height:${x.s ? Math.max(2, x.s / mmx * 100) : 0}%;background:${col};opacity:${x.s > avg * 1.1 ? 1 : .55}"></i></div><span>${MON[+x.m.slice(5) - 1].slice(0, M.length > 8 ? 1 : 3)}</span></div>`).join('')}</div>
      <p class="mut d-hint">${withData.length ? `Darker bars are above average${(() => { const top = [...M].sort((a, b) => b.s - a.s)[0]; return top?.s ? ` · most: ${MON[+top.m.slice(5) - 1]} ${money(top.s)}` : ''; })()}.` : 'No spending in these months.'}</p></section>
  </div>`;
  document.querySelectorAll('.d-periods .chip').forEach(c => c.onclick = () => { S.dashPeriod = c.dataset.p; render(); });
  document.querySelectorAll('.b-item').forEach(r => r.onclick = () => listFor({ ...g, name: r.dataset.n }, p, ms));
  document.querySelectorAll('.b-part').forEach(r => r.onclick = () => openGroup(JSON.parse(r.dataset.g)));
  if ($('#bAll')) $('#bAll').onclick = () => listFor(g, p, ms);
  if ($('#bMix')) $('#bMix').onclick = openMixedList;
}

/* ================= Reports ================= */
function viewReports() {
  const cur = ym(today());
  const ms = Array.from({ length: 6 }, (_, i) => addMonths(cur, i - 5));
  const data = ms.map(m => budget(m));
  const cats = S.targets.map(t => t.category);
  const cell = (v, prev, good) => { const d = prev == null ? null : v - prev; const cls = d == null || Math.abs(d) < 1 ? '' : (d > 0) === good ? 'pos' : 'neg'; return `<td>${money(v)}${d == null || Math.abs(d) < 1 ? '' : `<br><small class="${cls}">${d > 0 ? '▲' : '▼'}${money(Math.abs(d))}</small>`}</td>`; };
  const rowsHtml = cats.map(c => `<tr><th>${esc(c)}</th>${data.map((b, i) => cell(b.cats.find(x => x.cat === c).act, i ? data[i - 1].cats.find(x => x.cat === c).act : null, SAVE.includes(c))).join('')}</tr>`).join('')
    + `<tr><th>Total spent</th>${data.map((b, i) => cell(b.spent, i ? data[i - 1].spent : null, false)).join('')}</tr>`
    + `<tr><th>Budget income</th>${data.map((b, i) => cell(b.base, i ? data[i - 1].base : null, true)).join('')}</tr>`;
  // mixed expenses breakdown
  const from = S.mixRange ? addMonths(cur, -(S.mixRange - 1)) : '0000-00';
  const mix = {};
  S.txs.filter(t => t.expense_name === 'Mixed expenses' && txMonth(t) >= from).forEach(t => {
    const k = (t.description || '(no description)').toLowerCase().replace(/\s+/g, ' ').trim();
    mix[k] = mix[k] || { n: 0, s: 0 }; mix[k].n++; mix[k].s += +t.amount;
  });
  const mixE = Object.entries(mix).sort((a, b) => b[1].s - a[1].s), mixT = mixE.reduce((a, [, v]) => a + v.s, 0);
  // loans
  const L = {};
  for (const t of S.txs) {
    const p = (t.person || '').trim(); if (!p) continue;
    const k = p.toLowerCase(); L[k] = L[k] || { name: p, lent: 0, back: 0, borrowed: 0, repaid: 0 };
    if (t.tx_type === 'I lent money to someone') L[k].lent += +t.amount;
    else if (t.tx_type === 'Someone repaid me') L[k].back += +t.amount;
    else if (t.tx_type === 'I borrowed money from someone') L[k].borrowed += +t.amount;
    else if (t.tx_type === 'I repaid someone') L[k].repaid += +t.amount;
  }
  const loans = Object.values(L).filter(x => x.lent + x.back + x.borrowed + x.repaid > 0);
  $('#main').innerHTML = `<h2>Reports</h2>
  <div class="card"><h3>Month vs month</h3><div style="overflow-x:auto"><table class="tbl"><tr><th></th>${ms.map(m => `<th>${monthLabel(m)}</th>`).join('')}</tr>${rowsHtml}</table></div>
    <small class="mut">▲▼ change from previous month · green = better</small></div>
  <div class="card"><div class="row"><h3 class="grow">What's inside "Mixed expenses"</h3>
    <select id="mr" style="width:auto"><option value="3" ${S.mixRange == 3 ? 'selected' : ''}>Last 3 months</option><option value="12" ${S.mixRange == 12 ? 'selected' : ''}>Last 12 months</option><option value="0" ${S.mixRange == 0 ? 'selected' : ''}>All time</option></select></div>
    <p class="mut">Total ${money(mixT)} in ${mixE.reduce((a, [, v]) => a + v.n, 0)} entries. Break them into real categories so you can control them.</p>
    <button class="primary" id="mixBreak" style="margin-bottom:12px">Break down old entries (${S.txs.filter(t => t.expense_name === MIXED).length} left)…</button>
    ${mixE.slice(0, 30).map(([k, v]) => `<div class="bar"><span class="n" title="${esc(k)}">${esc(k)}</span><span class="b"><i style="width:${v.s / (mixE[0][1].s || 1) * 100}%;background:#f59e0b"></i></span><span class="v">${money(v.s)} <small class="mut">×${v.n}</small></span></div>`).join('') || '<p class="mut">None in this period.</p>'}</div>
  <div class="card"><h3>Loans</h3>${loans.map(x => {
    const owesMe = x.lent - x.back, iOwe = x.borrowed - x.repaid;
    const parts = [];
    if (x.lent || x.back) parts.push(owesMe > 0 ? `<b class="pos">owes you ${money(owesMe)}</b>` : owesMe < 0 ? `paid you ${money(-owesMe)} more than recorded loans` : 'settled (you lent)');
    if (x.borrowed) parts.push(iOwe > 0 ? `<b class="neg">you owe ${money(iOwe)}</b>` : 'settled (you borrowed)');
    else if (x.repaid) parts.push(`you repaid ${money(x.repaid)} so far <small class="mut">(add the original "I borrowed" entry to track what's left)</small>`);
    return `<div class="opt"><span class="nm"><b>${esc(x.name)}</b><br><small>${parts.join(' · ')}</small></span></div>`;
  }).join('') || '<p class="mut">No loans recorded. Use the loan types with a Person to track them.</p>'}</div>`;
  $('#mr').onchange = e => { S.mixRange = +e.target.value; render(); };
  $('#mixBreak').onclick = openMixedList;
}

/* ================= Settings ================= */
const KINDS = [['budget', 'Budget categories'], ['area', 'Areas'], ['expense', 'Expense names'], ['person', 'People']];
const COL = { budget: 'budget', area: 'area', expense: 'expense_name', person: 'person' };
function viewSettings() {
  const total = S.targets.reduce((a, t) => a + +t.pct, 0);
  const rule = S.settings.why_rule || {};
  $('#main').innerHTML = `<h2>Settings</h2>${sheetCard()}
  <div class="card"><h3>Budget targets (% of monthly income)</h3>
    ${S.targets.map(t => `<div class="opt"><span class="nm">${esc(t.category)}</span><input class="pctIn" data-c="${esc(t.category)}" type="number" min="0" max="100" step="1" value="${+t.pct}" style="width:90px"> %</div>`).join('')}
    <div class="row" style="margin-top:10px"><b class="grow" id="pctTotal">Total: ${total}%</b><button class="primary" id="pctSave">Save targets</button></div></div>
  <div class="card"><h3>Fixed bills</h3><p class="mut" style="margin-top:0">A bill counts as paid when a transaction of that type/expense name (and person, if set) is recorded in the month.</p>
    <div id="billList">${S.bills.map(billRow).join('')}</div>
    <button id="billAdd" style="margin-top:8px">+ Add bill</button></div>
  <div class="card"><h3>Spending brakes</h3>
    <label class="row" style="margin:0;font-size:14px;color:var(--ink)"><input type="checkbox" id="whyOn" style="width:auto;min-height:0" ${rule.enabled !== false ? 'checked' : ''}> Ask "Why?" before saving</label>
    <div class="grid2"><div><label>Budget category</label><select id="whyB">${optionsHtml(active('budget').map(o => o.name), rule.budget)}</select></div>
    <div><label>Area</label><select id="whyA">${optionsHtml(active('area').map(o => o.name), rule.area)}</select></div></div>
    <label>Emergency buffer goal (months of fixed bills)</label><input id="bufM" type="number" min="0" max="24" value="${+(S.settings.buffer_months ?? 3)}">
    <button class="primary" id="brkSave" style="margin-top:10px">Save</button>
    <p class="mut">Over-budget warnings are soft: you can always choose "Save anyway".</p></div>
  ${KINDS.map(([k, label]) => `<div class="card" data-kind="${k}"><h3>${label}</h3><div class="optlist">${list(k).map(o => optRow(o, k)).join('')}</div>
    <div class="row" style="margin-top:10px"><input class="newName grow" placeholder="Add new…"><button class="primary addOpt">Add</button></div></div>`).join('')}
  <div class="card"><h3>Transaction types</h3>${S.types.map(t => `<div class="opt ${t.active ? '' : 'off'}"><span class="nm">${esc(t.name)} <small class="mut">(${t.cash_sign > 0 ? 'cash in' : t.cash_sign < 0 ? 'cash out' : 'no cash effect'}${t.earned_income ? ', income for budget' : ''})</small></span>
    <button class="sm tgType" data-n="${esc(t.name)}">${t.active ? 'Hide' : 'Show'}</button></div>`).join('')}
    <div class="row" style="margin-top:10px"><input id="ntName" class="grow" placeholder="New type name"><select id="ntSign" style="width:auto"><option value="-1">Cash out</option><option value="1">Cash in</option><option value="0">No cash effect</option><option value="income">Income (counts for budget)</option></select><button class="primary" id="ntAdd">Add</button></div></div>
  <div class="card"><h3>Backup</h3>
    <p class="mut" style="margin-top:0">${lastBackup() ? `Last backup: ${fmtDate(lastBackup().slice(0, 10))} (${daysSince(lastBackup())} days ago)` : 'No backup yet.'} Back up once a month and save the file to <b>Google Drive</b>. You'll get a reminder when it's due.</p>
    <div class="row"><button class="primary" id="bkNow2">Back up now</button><label class="row" style="margin:0"><input id="restoreFile" type="file" accept=".json,.txt,application/json,text/plain" style="display:none"><span class="sm" style="border:1px solid var(--line);padding:8px 12px;border-radius:10px;cursor:pointer">Restore from backup…</span></label></div></div>
  <div class="card"><h3>Spreadsheet export</h3><div class="row"><button id="exportBtn">Export CSV</button></div>
    <p class="mut" style="font-size:12px">${S.txs.length} transactions stored.</p></div>
  <div class="card"><button id="outBtn" class="danger">Sign out</button></div>`;

  // targets
  const upd = () => { const s = [...document.querySelectorAll('.pctIn')].reduce((a, i) => a + (+i.value || 0), 0); $('#pctTotal').textContent = `Total: ${s}%`; $('#pctTotal').className = 'grow ' + (s === 100 ? 'pos' : 'neg'); return s; };
  document.querySelectorAll('.pctIn').forEach(i => i.oninput = upd); upd();
  $('#pctSave').onclick = async () => {
    if (upd() !== 100) return toast('Targets must add up to 100%');
    for (const i of document.querySelectorAll('.pctIn')) await sb.from('budget_targets').update({ pct: +i.value }).eq('category', i.dataset.c);
    await loadAll(); toast('Targets saved');
  };
  // bills
  document.querySelectorAll('.billRow').forEach(r => {
    const id = +r.dataset.id;
    $('.bSave', r).onclick = async () => {
      const v = c => $(c, r).value || null;
      const { error } = await sb.from('fixed_bills').update({ name: v('.bName'), match_type: v('.bType'), match_expense: v('.bExp'), match_person: v('.bPer'), expected: +v('.bAmt') || 0 }).eq('id', id);
      if (error) return toast(error.message); await loadAll(); toast('Bill saved');
    };
    $('.bDel', r).onclick = async () => { if (!confirm('Remove this bill?')) return; await sb.from('fixed_bills').delete().eq('id', id); await loadAll(); render(); };
  });
  $('#billAdd').onclick = async () => { await sb.from('fixed_bills').insert({ name: 'New bill', match_type: 'Expense', expected: 0, sort: S.bills.length + 1 }); await loadAll(); render(); };
  // brakes
  $('#brkSave').onclick = async () => {
    await sb.from('app_settings').upsert([{ key: 'why_rule', value: { enabled: $('#whyOn').checked, budget: $('#whyB').value, area: $('#whyA').value } }, { key: 'buffer_months', value: +$('#bufM').value || 0 }]);
    await loadAll(); toast('Saved');
  };
  // option lists
  document.querySelectorAll('.card[data-kind]').forEach(card => {
    const kind = card.dataset.kind;
    $('.addOpt', card).onclick = async () => {
      const name = $('.newName', card).value.trim(); if (!name) return;
      const { error } = await sb.from('options').insert({ kind, name, sort: list(kind).length + 1 });
      if (error) return toast(error.message.includes('duplicate') ? 'Already exists' : error.message);
      await loadAll(); render();
    };
    card.querySelectorAll('.opt').forEach(row => {
      const id = +row.dataset.id, o = S.opts.find(x => x.id === id), col = COL[kind];
      $('.ren', row).onclick = async () => {
        const nn = prompt('Rename to:', o.name); if (!nn || nn.trim() === o.name) return;
        const { error } = await sb.from('options').update({ name: nn.trim() }).eq('id', id);
        if (error) return toast(error.message);
        await sb.from('transactions').update({ [col]: nn.trim() }).eq(col, o.name);
        if (kind === 'budget') await sb.from('budget_targets').update({ category: nn.trim() }).eq('category', o.name);
        await loadAll(); render(); toast('Renamed');
      };
      $('.del', row).onclick = async () => {
        const { count } = await sb.from('transactions').select('id', { count: 'exact', head: true }).eq(col, o.name);
        if (count > 0 || !o.active) {
          if (o.active && !confirm(`"${o.name}" is used by ${count} transactions. Hide it from dropdowns? (history is kept)`)) return;
          await sb.from('options').update({ active: !o.active }).eq('id', id);
        } else {
          if (!confirm(`Delete "${o.name}"?`)) return;
          await sb.from('options').delete().eq('id', id);
        }
        await loadAll(); render();
      };
      const db = $('.dB', row), da = $('.dA', row);
      if (db) db.onchange = async () => { await sb.from('options').update({ default_budget: db.value || null }).eq('id', id); await loadAll(); toast('Saved'); };
      if (da) da.onchange = async () => { await sb.from('options').update({ default_area: da.value || null }).eq('id', id); await loadAll(); toast('Saved'); };
    });
  });
  document.querySelectorAll('.tgType').forEach(b => b.onclick = async () => { const t = typeOf(b.dataset.n); await sb.from('tx_types').update({ active: !t.active }).eq('name', t.name); await loadAll(); render(); });
  $('#ntAdd').onclick = async () => {
    const name = $('#ntName').value.trim(); if (!name) return;
    const s = $('#ntSign').value, inc = s === 'income';
    const { error } = await sb.from('tx_types').insert({ name, cash_sign: inc ? 1 : +s, treatment: inc ? 'Income' : name, earned_income: inc, sort: S.types.length + 1 });
    if (error) return toast(error.message);
    await loadAll(); render();
  };
  $('#exportBtn').onclick = exportCsv;
  wireSheetCard();
  $('#bkNow2').onclick = backupNow;
  $('#restoreFile').onchange = e => restoreBackup(e.target.files[0]);
  $('#outBtn').onclick = async () => {
    const n = getQueue().length;
    if (n && !confirm(`${n} offline ${n === 1 ? 'entry has' : 'entries have'} not uploaded yet and will be lost if you sign out. Sign out anyway?`)) return;
    localStorage.removeItem(QUEUE_KEY); localStorage.removeItem(CACHE_KEY); await sb.auth.signOut(); location.reload(); };
}
function billRow(b) {
  return `<div class="billRow card" data-id="${b.id}" style="background:#f8fafc;box-shadow:none;padding:10px;margin-bottom:8px">
    <div class="grid2"><div><label>Name</label><input class="bName" value="${esc(b.name)}"></div><div><label>Expected ৳ / month</label><input class="bAmt" type="number" min="0" value="${+b.expected}"></div></div>
    <div class="grid2"><div><label>Paid by type</label><select class="bType">${optionsHtml(S.types.map(t => t.name), b.match_type)}</select></div>
    <div><label>Expense name</label><select class="bExp">${optionsHtml(list('expense').map(o => o.name), b.match_expense, 'any')}</select></div></div>
    <label>Person (optional)</label><select class="bPer">${optionsHtml(list('person').map(o => o.name), b.match_person, 'any')}</select>
    <div class="row" style="margin-top:8px;justify-content:flex-end"><button class="sm danger bDel">Remove</button><button class="sm primary bSave">Save</button></div></div>`;
}
function optRow(o, kind) {
  const defs = kind === 'expense' ? `<select class="dB" title="Default budget">${optionsHtml(active('budget').map(x => x.name), o.default_budget, 'budget?')}</select><select class="dA" title="Default area">${optionsHtml(active('area').map(x => x.name), o.default_area, 'area?')}</select>` : '';
  return `<div class="opt ${defs ? 'opt-d ' : ''}${o.active ? '' : 'off'}" data-id="${o.id}"><span class="nm">${esc(o.name)}</span>${defs}<button class="sm ren">Rename</button><button class="sm danger del">${o.active ? 'Remove' : 'Restore'}</button></div>`;
}

/* ================= CSV export / import ================= */
function csvCell(v) { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
function exportCsv() {
  const cols = ['tx_date', 'amount', 'tx_type', 'budget', 'area', 'expense_name', 'description', 'person', 'month', 'budget_month', 'paid_from', 'cash_effect', 'source', 'review_note'];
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

/* ================= Update from sheet ================= */
const MONTHS3 = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const sheetNorm = x => String(x ?? '').replace(/\s+/g, ' ').replace(/^ | $/g, '').toLowerCase();
const pad2 = n => String(n).padStart(2, '0');
function sheetDate(s) {
  s = String(s || '').trim(); let m;
  if ((m = /^(\d{1,2})[-\s]([A-Za-z]{3,})[-\s,]*(\d{4})$/.exec(s))) { const mo = MONTHS3.indexOf(m[2].slice(0, 3).toLowerCase()); if (mo >= 0) return `${m[3]}-${pad2(mo + 1)}-${pad2(m[1])}`; }
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) return `${m[1]}-${pad2(m[2])}-${pad2(m[3])}`;
  if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s))) return `${m[3]}-${pad2(m[2])}-${pad2(m[1])}`;
  return null;
}
function sheetMonth(s) {
  s = String(s || '').trim(); let m;
  if ((m = /^([A-Za-z]{3,})[\s,-]+(\d{4})$/.exec(s))) { const mo = MONTHS3.indexOf(m[1].slice(0, 3).toLowerCase()); if (mo >= 0) return `${m[2]}-${pad2(mo + 1)}`; }
  if ((m = /^(\d{4})-(\d{1,2})(-\d{1,2})?$/.exec(s))) return `${m[1]}-${pad2(m[2])}`;
  return '';
}
const sheetKey = r => [r.tx_date, r.amount.toFixed(2), sheetNorm(r.tx_type), sheetNorm(r.budget), sheetNorm(r.area), sheetNorm(r.expense_name), sheetNorm(r.description), sheetNorm(r.person), r.mo].join('|');
/* reads the Transactions tab export: returns rows (with key + occurrence) and lines that could not be read */
function parseSheet(text) {
  const all = parseCsv(text.replace(/^\uFEFF/, ''));
  const hi = all.findIndex(r => sheetNorm(r[0]) === 'date' && sheetNorm(r[1]) === 'amount');
  if (hi < 0) return { error: 'This file has no "Date, Amount, …" header row. Download the Transactions tab as CSV.' };
  const H = all[hi].map(sheetNorm), col = (name, def) => { const i = H.indexOf(name); return i >= 0 ? i : def; };
  const C = { type: col('transaction type', 2), budget: col('budget category', 3), area: col('area', 4), exp: col('expense name', 5), desc: col('description', 6), person: col('person', 7), mo: col('month override', 8), source: col('source', 9), note: col('review note', 10) };
  const rows = [], skipped = [], seen = {};
  all.slice(hi + 1).forEach((r, i) => {
    const line = hi + 2 + i, cell = k => (r[k] ?? '');
    const rawDate = String(r[0] || '').trim(), rawAmt = String(r[1] || '').replace(/[৳,\s]/g, '');
    if (!rawDate && !rawAmt) return;
    const tx_date = sheetDate(rawDate), amount = parseFloat(rawAmt);
    if (!tx_date && !rawAmt) return; // month heading like "December 2026"
    if (!tx_date) return skipped.push({ line, why: `date "${rawDate || 'missing'}" not understood`, r });
    if (!(amount > 0)) return skipped.push({ line, why: `amount "${r[1] || 'missing'}" not understood`, r });
    const tx_type = String(cell(C.type)).trim();
    if (!tx_type) return skipped.push({ line, why: 'transaction type missing', r });
    const row = { line, tx_date, amount, tx_type, budget: cell(C.budget) || null, area: cell(C.area) || null, expense_name: cell(C.exp) || null,
      description: cell(C.desc) || null, person: cell(C.person) || null, mo: sheetMonth(cell(C.mo)), source: cell(C.source) || null, review_note: String(cell(C.note)).slice(0, 600) || null };
    row.key = sheetKey(row); row.occ = seen[row.key] = (seen[row.key] ?? -1) + 1;
    rows.push(row);
  });
  return { rows, skipped };
}
/* turn a sheet row into a transaction. The month comes from the date, like the sheet's own dashboards
   (the sheet's Month column can say October for an entry dated in December) */
function sheetTx(r) {
  return { tx_date: r.tx_date, amount: r.amount, tx_type: r.tx_type, budget: r.budget, area: r.area, expense_name: r.expense_name, description: r.description,
    person: r.person, month_override: null, source: r.source, review_note: r.review_note, budget_month: null };
}
async function fetchSheetRows() {
  let all = [], from = 0;
  for (;;) {
    const { data, error } = await sb.from('sheet_rows').select('key,occ,tx_id').range(from, from + 999);
    if (error) throw error;
    all = all.concat(data); if (data.length < 1000) break; from += 1000;
  }
  return all;
}
const sameText = (a, b) => sheetNorm(a) === sheetNorm(b);
/* compare the uploaded sheet with what the app already has */
function planSync(rows, recs) {
  const byId = new Map(S.txs.map(t => [t.id, t]));
  const done = new Map(recs.map(r => [r.key + '#' + r.occ, r]));
  const inCsv = new Set(rows.map(r => r.key + '#' + r.occ));
  const knownTypes = new Set(S.types.map(t => t.name));
  let fresh = rows.filter(r => !done.has(r.key + '#' + r.occ));
  const unknown = fresh.filter(r => !knownTypes.has(r.tx_type)); fresh = fresh.filter(r => knownTypes.has(r.tx_type));
  let gone = recs.filter(r => !inCsv.has(r.key + '#' + r.occ)).map(r => ({ ...r, tx: r.tx_id ? byId.get(r.tx_id) : null }));
  // changed: a new sheet row that looks like an imported row which disappeared (same date + type, and same amount or same name/description)
  const changed = [], days = (a, b) => Math.abs(new Date(a) - new Date(b)) / 864e5, sameAmt = (a, b) => Math.abs(+a - b) < 0.005;
  const pair = test => { fresh = fresh.filter(r => {
    const g = gone.find(g => g.tx && sameText(g.tx.tx_type, r.tx_type) && test(g.tx, r));
    if (!g) return true;
    gone = gone.filter(x => x !== g);
    const locked = /Rest after split/.test(g.tx.review_note || '');
    changed.push({ r, g, locked, choice: locked ? 'keep' : 'update' });
    return false;
  }); };
  // 1) same date, and same amount or same name + description
  pair((t, r) => t.tx_date === r.tx_date && (sameAmt(t.amount, r.amount) || (sameText(t.expense_name, r.expense_name) && sameText(t.description, r.description))));
  // 2) looser: date fixed (same amount within 40 days), or amount + description changed (same date and name)
  pair((t, r) => (sameAmt(t.amount, r.amount) && days(t.tx_date, r.tx_date) <= 40) || (t.tx_date === r.tx_date && sameText(t.expense_name, r.expense_name)));
  // possible duplicates: something you already typed in the app (not from the sheet) with the same date, amount and type
  const linked = new Set(recs.map(r => r.tx_id).filter(Boolean)), used = new Set();
  const dups = [];
  fresh = fresh.filter(r => {
    const t = S.txs.find(t => !t.pending && !linked.has(t.id) && !used.has(t.id) && t.tx_date === r.tx_date && Math.abs(+t.amount - r.amount) < 0.005 && sameText(t.tx_type, r.tx_type));
    if (!t) return true;
    used.add(t.id); dups.push({ r, t, choice: 'skip' }); return false;
  });
  // money taken out in the sheet that the app already has as spending "paid from savings": adding it would lower savings twice
  const usedOut = new Set();
  fresh = fresh.filter(r => {
    if (!sameText(r.tx_type, 'Savings withdrawal') || sameText(r.expense_name, 'Gold')) return true;
    const day = S.txs.filter(t => fromSavings(t) && !usedOut.has(t.id) && t.tx_date === r.tx_date), one = day.find(t => sameAmt(t.amount, r.amount));
    const hit = one ? [one] : sameAmt(day.reduce((a, t) => a + +t.amount, 0), r.amount) ? day : [];
    if (!hit.length) return true;
    hit.forEach(t => usedOut.add(t.id)); dups.push({ r, out: hit, choice: 'skip' }); return false;
  });
  // removed from the sheet AND already gone from the app: just forget them quietly
  const silent = gone.filter(g => !g.tx);
  return { fresh: fresh.map(r => ({ r, choice: 'add' })), changed, dups, gone: gone.filter(g => g.tx).map(g => ({ g, choice: 'keep' })), silent, unknown: unknown.map(r => ({ r })) };
}
const rowLine = r => `<b>${money(r.amount)}</b> · ${fmtDate(r.tx_date)} · ${esc(r.expense_name || r.tx_type)}${r.description ? ' · <span class="mut">' + esc(r.description) + '</span>' : ''}`;
const txLine = t => t ? `<b>${money(t.amount)}</b> · ${fmtDate(t.tx_date)} · ${esc(t.expense_name || t.tx_type)}${t.description ? ' · <span class="mut">' + esc(t.description) + '</span>' : ''}` : '<span class="mut">(no longer in the app)</span>';
async function syncFromSheet(file) {
  if (!file) return;
  if (!navigator.onLine) return toast('Updating from the sheet needs internet');
  try { await flushQueue(); } catch (e) { /* upload waiting entries first so they are seen as already added */ }
  const res = parseSheet(await file.text());
  if (res.error) return ask(`<h3>Can't read this file</h3><p>${esc(res.error)}</p>`, [{ label: 'OK', value: 'ok', cls: 'primary' }]);
  toast('Checking against your data…');
  let recs; try { recs = await fetchSheetRows(); } catch (e) { return toast(isNetErr(e) ? 'No internet — try again' : e.message); }
  const P = planSync(res.rows, recs);
  P.skipped = res.skipped; P.total = res.rows.length; P.already = res.rows.length - P.fresh.length - P.changed.length - P.dups.length - P.unknown.length;
  showSyncPreview(P);
}
function showSyncPreview(P) {
  delete $('#sheet').dataset.modal;
  const sec = (title, items, body, note) => items.length ? `<div class="sy-sec"><h4>${title} <span class="pill">${items.length}</span></h4>${note ? `<p class="mut sy-note">${note}</p>` : ''}${body}</div>` : '';
  const pick = (kind, i, cur, opts) => `<select class="sy-pick" data-k="${kind}" data-i="${i}">${opts.map(([v, l]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  const nothing = !P.fresh.length && !P.changed.length && !P.dups.length && !P.gone.length;
  openSheet(`<h3 style="margin-bottom:4px">Update from sheet</h3>
    <p class="mut" style="margin-top:0">Your sheet has <b>${P.total}</b> transactions · <b>${P.already}</b> already in the app (left as they are).</p>
    ${nothing ? '<p class="pos" style="font-weight:600">✓ Everything is already up to date. Nothing to add.</p>' : ''}
    ${sec('New — will be added', P.fresh, `<label class="row sy-all"><input type="checkbox" id="syAll" checked style="width:auto;min-height:0"> Add all</label>` +
      '<p class="mut sy-note">Untick anything you don\'t want now — it will show again next time.</p>' + P.fresh.map((x, i) => `<label class="sy-row"><input type="checkbox" class="sy-add" data-i="${i}" checked style="width:auto;min-height:0"><span>${rowLine(x.r)}</span></label>`).join(''))}
    ${sec('Changed in the sheet', P.changed, P.changed.map((x, i) => `<div class="sy-row col"><div>App: ${txLine(x.g.tx)}</div><div>Sheet: ${rowLine(x.r)}</div>
      ${+x.g.tx?.grams ? `<small class="mut">Gold: the app keeps it as ${esc(x.g.tx.budget)} and keeps the grams.</small>` : ''}
      ${x.locked ? '<small class="mut">You broke this one down in the app, so the app version is kept.</small>' : pick('changed', i, x.choice, [['update', 'Use the sheet version'], ['keep', 'Keep the app version'], ['both', 'Different things — keep app one, add sheet one']])}</div>`).join(''))}
    ${sec('Maybe already added in the app', P.dups, P.dups.map((x, i) => `<div class="sy-row col"><div>Sheet: ${rowLine(x.r)}</div>${x.out ? `<div>App: ${x.out.map(txLine).join('<br>')}</div><small class="mut">Already recorded as spending paid from savings.</small>` : `<div>App: ${txLine(x.t)}</div>`}
      ${pick('dups', i, x.choice, [['skip', 'Same thing — don\'t add again'], ['add', 'Different — add it too']])}</div>`).join(''), 'Same date and amount as something you typed in the app.')}
    ${sec('No longer in the sheet', P.gone, P.gone.map((x, i) => `<div class="sy-row col"><div>${txLine(x.g.tx)}</div>
      ${pick('gone', i, x.choice, [['keep', 'Keep it in the app'], ['delete', 'Delete from the app']])}</div>`).join(''), 'These were imported before but are not in this file (deleted or edited in the sheet).')}
    ${sec('Unknown transaction type — not added', P.unknown, P.unknown.map(x => `<div class="sy-row"><span>${rowLine(x.r)} · type <b>${esc(x.r.tx_type)}</b></span></div>`).join(''), 'Add these types in Settings → Transaction types, then upload again.')}
    ${sec('Lines that could not be read', P.skipped, P.skipped.slice(0, 30).map(s => `<div class="sy-row"><span>Line ${s.line}: ${esc(s.why)}</span></div>`).join(''), 'Fix these in the sheet and upload again.')}
    <div class="row sy-foot"><span class="grow" id="sySum"></span><button id="syCancel">${nothing ? 'Close' : 'Cancel'}</button>${nothing ? '' : '<button class="primary" id="syApply">Apply</button>'}</div>`);
  const sum = () => {
    const add = P.fresh.filter(x => x.choice === 'add').length + P.dups.filter(x => x.choice === 'add').length + P.changed.filter(x => x.choice === 'both').length;
    const upd = P.changed.filter(x => x.choice === 'update' && !x.locked).length, del = P.gone.filter(x => x.choice === 'delete').length;
    const warn = P.fresh.some(x => x.choice === 'add') && P.gone.some(x => x.choice === 'keep');
    $('#sySum').innerHTML = `Add <b>${add}</b>${upd ? ` · update <b>${upd}</b>` : ''}${del ? ` · delete <b class="neg">${del}</b>` : ''}${warn ? '<br><small class="mut">Edited a row in the sheet? Choose “Delete” for its old version above.</small>' : ''}`;
  };
  document.querySelectorAll('.sy-add').forEach(c => c.onchange = () => { P.fresh[+c.dataset.i].choice = c.checked ? 'add' : 'skip'; sum(); });
  if ($('#syAll')) $('#syAll').onchange = e => { document.querySelectorAll('.sy-add').forEach(c => { c.checked = e.target.checked; P.fresh[+c.dataset.i].choice = c.checked ? 'add' : 'skip'; }); sum(); };
  document.querySelectorAll('.sy-pick').forEach(s => s.onchange = () => { P[s.dataset.k][+s.dataset.i].choice = s.value; sum(); });
  $('#syCancel').onclick = closeSheet;
  if ($('#syApply')) $('#syApply').onclick = () => applySync(P);
  if (!nothing) sum();
}
async function applySync(P) {
  const del = P.gone.filter(x => x.choice === 'delete');
  if (del.length && !confirm(`Delete ${del.length} ${del.length === 1 ? 'entry' : 'entries'} from the app? This cannot be undone.`)) return;
  const btn = $('#syApply'); btn.disabled = true; btn.textContent = 'Updating…';
  const add = [], link = [], update = [], remove = [], forget = [];
  const addRow = r => add.push({ key: r.key, occ: r.occ, tx: { id: newId(), ...sheetTx(r) } });
  P.fresh.forEach(x => { if (x.choice === 'add') addRow(x.r); }); // unticked rows are left out and show again next time
  P.silent.forEach(g => forget.push({ key: g.key, occ: g.occ }));
  P.dups.forEach(x => x.choice === 'add' ? addRow(x.r) : link.push({ key: x.r.key, occ: x.r.occ, tx_id: x.t ? x.t.id : '' }));
  P.changed.forEach(x => {
    if (x.choice === 'both') { addRow(x.r); forget.push({ key: x.g.key, occ: x.g.occ }); }
    else if (x.choice === 'update' && !x.locked) { const t = sheetTx(x.r); if (+x.g.tx?.grams) t.budget = x.g.tx.budget; update.push({ tx_id: x.g.tx_id, tx: t, old_key: x.g.key, old_occ: x.g.occ, key: x.r.key, occ: x.r.occ }); }
    else { link.push({ key: x.r.key, occ: x.r.occ, tx_id: x.g.tx_id || '' }); forget.push({ key: x.g.key, occ: x.g.occ }); }
  });
  P.gone.forEach(x => x.choice === 'delete' && x.g.tx ? remove.push({ key: x.g.key, occ: x.g.occ, tx_id: x.g.tx_id }) : forget.push({ key: x.g.key, occ: x.g.occ }));
  // new categories / people used in the sheet
  const need = [];
  for (const a of add.concat(update)) for (const [kind, col] of [['budget', 'budget'], ['area', 'area'], ['expense', 'expense_name'], ['person', 'person']]) {
    const v = a.tx[col]; if (v && !list(kind).some(o => o.name === v) && !need.some(n => n.kind === kind && n.name === v)) need.push({ kind, name: v });
  }
  if (need.length) { const { error } = await sb.from('options').upsert(need, { onConflict: 'kind,name', ignoreDuplicates: true }); if (error) { btn.disabled = false; btn.textContent = 'Apply'; return toast(error.message); } }
  const { data, error } = await sb.rpc('sheet_apply', { p: { add, link, update, delete: remove, forget } });
  if (error) { btn.disabled = false; btn.textContent = 'Apply'; return toast(isNetErr(error) ? 'No internet — nothing was changed. Try again.' : 'Nothing was changed: ' + error.message); }
  S.sheetIds = undefined; const at = new Date().toISOString(); S.settings.last_sheet_sync = at; sb.from('app_settings').upsert({ key: 'last_sheet_sync', value: at }).then(() => {});
  closeSheet(); await loadAll();
  toast(`Updated ✓ ${data.added} added${data.updated ? `, ${data.updated} updated` : ''}${data.deleted ? `, ${data.deleted} deleted` : ''}`);
  S.listMonth = 'all'; render();
}

function sheetCard() {
  const at = S.settings.last_sheet_sync;
  return `<div class="card sheetCard"><h3 style="margin:0 0 4px">Update from your Google Sheet</h3>
    <p class="mut" style="margin:0 0 10px;font-size:13px">In Google Sheets open the <b>Transactions</b> tab → <b>File → Download → CSV</b>, then pick that file here. Only new rows are added — nothing you already have is changed without asking.${at ? `<br>Last update: ${fmtDate(String(at).slice(0, 10))}` : ''}</p>
    <label style="margin:0;display:block"><input class="sheetFile" type="file" accept=".csv,text/csv" style="display:none"><span class="btnlike primary">⬆ Upload sheet CSV</span></label></div>`;
}
function wireSheetCard() { document.querySelectorAll('.sheetFile').forEach(f => f.onchange = e => { syncFromSheet(e.target.files[0]); e.target.value = ''; }); }

/* ================= A: break down "Mixed expenses" ================= */
const MIXED = 'Mixed expenses';
const NOT_SPEND = ['Business income', 'Income', 'Salary', 'Freelance income', 'Own-account transfer', 'Friend repayment', MIXED];
const GUESS = [[/grocer|bazar|murgi|egg|rice|chal|dal|vegetable|fish|meat|oil\b/i, 'Grocery'], [/medic|doctor|dr\b|medi|ousd|osud|pharma|hospital|test/i, 'Medical'],
  [/perfume|cream|face ?wash|shampoo|soap|salon|hair|cut/i, 'Personal care'], [/shirt|pant|trous|truser|jaket|jacket|shoe|dress|cloth|boxer|underw|panjabi|saree/i, 'Clothing'],
  [/gym|creatine|protein|pull ?up/i, 'Gym'], [/food|treat|coffe|tea|snack|restaurant|lunch|dinner|biryani|pizza|burger/i, 'Outdoor food'],
  [/gift|biya|wedding|akika|eid/i, 'Gifts/events'], [/current|electric|bidyut/i, 'Electricity'], [/fuel|petrol|octane/i, 'Fuel'],
  [/recharge|mb\b|data pack/i, 'Mobile recharge'], [/phone|speaker|headphone|charger|laptop|electronic|fryer|giser|geyser/i, 'Electronics'],
  [/chair|table|furniture|bed|almirah/i, 'Furniture'], [/ticket|bus|uber|pathao|rickshaw|cng|train|travel|tour/i, 'Travel'], [/rent|basha|bhara/i, 'Rent'],
  [/book|course|school|fee/i, 'Education'], [/sadaq|sadak|donat|zakat/i, 'Donation']];
function guessExp(note, names) { for (const [re, n] of GUESS) if (re.test(note) && names.includes(n)) return n; return ''; }
/* reads "perfume-2200, pant-1100, jaket-3.6k" style notes into lines */
function parseItems(desc, total) {
  const out = [], re = /([A-Za-z][A-Za-z .'\/&]*?)\s*[-=:]\s*(\d+(?:\.\d+)?)\s*(k)?(?![\d.])/gi; let m;
  while ((m = re.exec(desc || ''))) {
    let v = parseFloat(m[2]);
    if (m[3] || (v < 100 && m[2].includes('.'))) v *= 1000;
    if (v > 0) out.push({ note: m[1].trim(), amount: Math.round(v) });
  }
  const s = out.reduce((a, x) => a + x.amount, 0);
  return s > 0 && s <= total + 0.001 ? out : [];
}
const num = v => parseFloat(String(v ?? '').replace(/[,৳\s]/g, '')) || 0;
function openSplit(t) {
  if (t.pending) return toast('Wait until this entry is uploaded, then break it down');
  if (!navigator.onLine) return toast('Breaking down needs internet');
  const total = +t.amount;
  const names = active('expense').map(o => o.name).filter(n => !NOT_SPEND.includes(n));
  const blank = () => ({ note: '', amount: '', exp: '' });
  let lines = parseItems(t.description, total).map(x => ({ ...x, exp: guessExp(x.note, names) }));
  if (!lines.length) lines = [blank(), blank()];
  delete $('#sheet').dataset.modal;
  const draw = () => {
    openSheet(`<h3 style="margin-bottom:2px">Break down ${money(total)}</h3>
      <p class="mut" style="margin-top:0">${fmtDate(t.tx_date)} · Mixed expenses${t.description ? ' · ' + esc(t.description) : ''}</p>
      <div id="spLines">${lines.map((l, i) => `<div class="spl" data-i="${i}">
        <select class="spE">${optionsHtml(names, l.exp, 'Category…')}</select>
        <input class="spA" inputmode="decimal" placeholder="৳" value="${esc(l.amount)}">
        <input class="spN" placeholder="What was it? (optional)" value="${esc(l.note)}">
        <button type="button" class="link spX" title="Remove line">✕</button></div>`).join('')}</div>
      <button type="button" class="sm" id="spAdd">+ Add line</button>
      <p id="spLeft" style="margin:12px 0 0"></p>
      <div class="row" style="margin-top:14px"><span class="grow"></span><button id="spCancel">Cancel</button><button class="primary" id="spSave">Save breakdown</button></div>`);
    const read = () => document.querySelectorAll('.spl').forEach(el => { const l = lines[+el.dataset.i]; l.exp = $('.spE', el).value; l.amount = $('.spA', el).value; l.note = $('.spN', el).value; });
    const left = () => {
      read(); const s = lines.reduce((a, l) => a + num(l.amount), 0), r = total - s;
      $('#spLeft').innerHTML = r < -0.004 ? `<b class="neg">Lines add up to ${money(s)} — ${money(-r)} more than the total</b>`
        : `Broken down: <b>${money(s)}</b> · stays in Mixed: <b>${money(r)}</b>`;
      return r;
    };
    document.querySelectorAll('.spl input, .spl select').forEach(el => { el.oninput = left; el.onchange = left; });
    document.querySelectorAll('.spX').forEach(b => b.onclick = () => { read(); lines.splice(+b.closest('.spl').dataset.i, 1); if (!lines.length) lines.push(blank()); draw(); });
    $('#spAdd').onclick = () => { read(); lines.push(blank()); draw(); };
    $('#spCancel').onclick = closeSheet;
    $('#spSave').onclick = async () => {
      if (left() < -0.004) return toast('Lines add up to more than the total');
      const use = lines.map(l => ({ ...l, amount: num(l.amount) })).filter(l => l.amount > 0);
      if (!use.length) return toast('Add at least one line with an amount');
      if (use.some(l => !l.exp)) return toast('Pick a category for each line');
      const opt = n => list('expense').find(o => o.name === n) || {};
      const btn = $('#spSave'); btn.disabled = true; btn.textContent = 'Saving…';
      const { error } = await sb.rpc('split_transaction', { orig: t.id, parts: use.map(l => ({ amount: l.amount, expense_name: l.exp, budget: opt(l.exp).default_budget || '', area: opt(l.exp).default_area || '', description: l.note.trim() })) });
      if (error) { btn.disabled = false; btn.textContent = 'Save breakdown'; return toast(isNetErr(error) ? 'No internet — try again when online' : error.message); }
      const rest = total - use.reduce((a, l) => a + l.amount, 0);
      closeSheet(); toast(`Broken down into ${use.length} ${use.length === 1 ? 'entry' : 'entries'}${rest > 0.004 ? ` · ${money(rest)} still Mixed` : ''} ✓`);
      await loadTx(); render();
    };
    left();
  };
  draw();
}
async function askSplit(t) {
  const go = await ask(`<h3>What was inside this ${money(t.amount)}?</h3><p class="mut">"Mixed expenses" hides where money goes. Break it into categories now — takes a few seconds.</p>`,
    [{ label: 'Later', value: 'no' }, { label: 'Break it down', value: 'yes', cls: 'primary' }]);
  if (go === 'yes') openSplit(t);
}
function openMixedList() {
  const m = S.txs.filter(t => t.expense_name === MIXED && !t.pending).sort((a, b) => b.amount - a.amount);
  delete $('#sheet').dataset.modal;
  openSheet(`<h3>Break down old "Mixed expenses"</h3><p class="mut" style="margin-top:0">${m.length} entries, biggest first. Tap one to split it into real categories.</p>
    <div id="mixList">${m.slice(0, 60).map(txRow).join('') || '<p class="mut">Nothing left — all broken down ✓</p>'}</div>
    <div class="row" style="margin-top:12px"><span class="grow"></span><button id="mlClose">Close</button></div>`);
  $('#mlClose').onclick = closeSheet;
  $('#mixList').querySelectorAll('.tx').forEach(r => r.onclick = () => openSplit(S.txs.find(x => x.id === r.dataset.id)));
}

/* ================= B: save entries without internet ================= */
const QUEUE_KEY = 'pf_queue_v1';
const getQueue = () => { try { return JSON.parse(localStorage.getItem(QUEUE_KEY)) || []; } catch (e) { return []; } };
const setQueue = q => { localStorage.setItem(QUEUE_KEY, JSON.stringify(q)); updateOfflineBar(); };
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
function asView(r) {
  const y = typeOf(r.tx_type) || {};
  return { ...r, month: ym(r.month_override || r.tx_date) + '-01', cash_effect: fromSavings(r) ? 0 : +r.amount * (y.cash_sign || 0), treatment: y.treatment, earned_income: !!y.earned_income, created_at: r.created_at || new Date().toISOString(), pending: true };
}
function mergePending() {
  const have = new Set(S.txs.map(t => t.id));
  const p = getQueue().filter(r => !have.has(r.id)).map(asView);
  if (p.length) S.txs = p.concat(S.txs).sort((a, b) => b.tx_date.localeCompare(a.tx_date) || String(b.created_at).localeCompare(String(a.created_at)));
}
/* new entries: online → database; no internet → kept on this phone, uploaded later. returns 'saved' | 'queued' | null */
async function saveRows(rows) {
  rows.forEach(r => { r.id = r.id || newId(); });
  if (navigator.onLine) {
    const { error } = await sb.from('transactions').insert(rows);
    if (!error) { await loadTx(); return 'saved'; }
    if (!isNetErr(error)) { toast(error.message); return null; }
  }
  const now = new Date().toISOString();
  setQueue(getQueue().concat(rows.map(r => ({ ...r, created_at: now }))));
  mergePending(); saveCache(); S.offline = true; updateOfflineBar();
  toast('No internet — saved on this phone. It uploads automatically.');
  return 'queued';
}
let flushing = false;
async function flushQueue() {
  const q = getQueue(); if (!q.length || flushing || !navigator.onLine) return 0;
  flushing = true;
  try {
    const rows = q.map(({ created_at, pending, ...r }) => r);
    const { error } = await sb.from('transactions').upsert(rows, { onConflict: 'id', ignoreDuplicates: true });
    if (error) { if (!isNetErr(error)) toast('Upload failed: ' + error.message); return 0; }
    const sent = new Set(rows.map(r => r.id));
    setQueue(getQueue().filter(r => !sent.has(r.id)));
    toast(`Uploaded ${rows.length} offline ${rows.length === 1 ? 'entry' : 'entries'} ✓`);
    return rows.length;
  } finally { flushing = false; }
}
function updateOfflineBar() {
  const el = $('#offline'); if (!el) return;
  const n = getQueue().length, off = S.offline || !navigator.onLine;
  el.innerHTML = off ? `Offline — showing your saved data. New entries are kept on this phone${n ? ` (<b>${n} waiting</b>)` : ''} and upload when you're back online.`
    : n ? `${n} offline ${n === 1 ? 'entry' : 'entries'} waiting to upload… <button class="link" id="syncNow">Upload now</button>` : '';
  el.classList.toggle('hidden', !off && !n);
  const s = $('#syncNow'); if (s) s.onclick = async () => { if (await flushQueue()) { await loadTx(); render(); } };
}

/* ================= C: monthly backup ================= */
const TX_COLS = ['id', 'tx_date', 'amount', 'tx_type', 'budget', 'area', 'expense_name', 'description', 'person', 'month_override', 'source', 'review_note', 'created_at', 'budget_month', 'grams', 'fee', 'kept_at', 'paid_from'];
const lastBackup = () => { const a = S.settings.last_backup, b = localStorage.getItem('pf_last_backup'); return [a, b].filter(Boolean).sort().pop() || null; };
const daysSince = iso => iso ? Math.floor((Date.now() - new Date(iso)) / 864e5) : Infinity;
function backupDue() { return daysSince(lastBackup()) >= 30 && daysSince(localStorage.getItem('pf_backup_snooze')) >= 3 && S.txs.length > 0; }
function backupCard() {
  if (!backupDue()) return '';
  const lb = lastBackup();
  return `<div class="card" id="backupBar" style="background:#eff6ff"><b>Monthly backup</b>
    <div class="mut" style="font-size:13px">${lb ? `Last backup ${daysSince(lb)} days ago.` : 'You have never backed up.'} One tap — then choose <b>Google Drive</b> (or Gmail) to keep a safe copy.</div>
    <div class="row" style="margin-top:8px"><button class="primary" id="bkNow">Back up now</button><button class="link" id="bkLater">Later</button></div></div>`;
}
function wireBackup() {
  const b = $('#bkNow'); if (b) b.onclick = backupNow;
  const l = $('#bkLater'); if (l) l.onclick = () => { localStorage.setItem('pf_backup_snooze', new Date().toISOString()); $('#backupBar').remove(); };
}
function buildBackup() {
  return { app: 'personal-finance', version: 1, created_at: new Date().toISOString(), counts: { transactions: S.txs.length },
    tables: { transactions: S.txs.map(t => Object.fromEntries(TX_COLS.map(c => [c, t[c] ?? null]))), options: S.opts.map(({ id, ...o }) => o),
      tx_types: S.types, budget_targets: S.targets, fixed_bills: S.bills.map(({ id, ...b }) => b),
      app_settings: Object.entries(S.settings).filter(([k]) => k !== 'last_backup').map(([key, value]) => ({ key, value })) } };
}
async function backupNow() {
  const data = buildBackup(), text = JSON.stringify(data), name = `finance-backup-${today()}.json`;
  let how = 'download';
  try {
    for (const f of [new File([text], name, { type: 'application/json' }), new File([text], name.replace(/json$/, 'txt'), { type: 'text/plain' })]) {
      if (navigator.canShare && navigator.canShare({ files: [f] })) {
        await navigator.share({ files: [f], title: 'Finance backup', text: `Personal Finance backup ${today()} — ${data.counts.transactions} transactions` });
        how = 'share'; break;
      }
    }
  } catch (e) { if (e.name === 'AbortError') return toast('Backup cancelled'); }
  if (how === 'download') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click(); }
  const at = new Date().toISOString(); localStorage.setItem('pf_last_backup', at); S.settings.last_backup = at;
  if (navigator.onLine) sb.from('app_settings').upsert({ key: 'last_backup', value: at }).then(() => {});
  toast(how === 'share' ? 'Backup saved ✓' : 'Backup downloaded ✓ — keep a copy in Google Drive');
  render();
}
async function restoreBackup(file) {
  if (!file) return;
  if (!navigator.onLine) return toast('Restoring needs internet');
  let d; try { d = JSON.parse(await file.text()); } catch (e) { return toast('That file is not a backup'); }
  if (d.app !== 'personal-finance' || !d.tables) return toast('That file is not a Personal Finance backup');
  const T = d.tables;
  const go = await ask(`<h3>Restore this backup?</h3><p>Made ${fmtDate(String(d.created_at).slice(0, 10))}: <b>${(T.transactions || []).length}</b> transactions, plus categories, budgets and bills.</p>
    <p class="mut">Nothing is deleted or overwritten. Entries already here stay as they are; missing ones are added back.</p>`,
    [{ label: 'Cancel', value: 'no' }, { label: 'Restore', value: 'yes', cls: 'primary' }]);
  if (go !== 'yes') return;
  toast('Restoring…');
  const steps = [['tx_types', T.tx_types, 'name'], ['options', (T.options || []).map(({ id, ...o }) => o), 'kind,name'], ['budget_targets', T.budget_targets, 'category'], ['app_settings', T.app_settings, 'key']];
  for (const [tb, rows, key] of steps) {
    if (!rows || !rows.length) continue;
    const { error } = await sb.from(tb).upsert(rows, { onConflict: key, ignoreDuplicates: true });
    if (error) return toast(`Restore failed (${tb}): ${error.message}`);
  }
  const have = new Set(S.bills.map(b => b.name));
  const bills = (T.fixed_bills || []).filter(b => !have.has(b.name)).map(({ id, ...b }) => b);
  if (bills.length) { const { error } = await sb.from('fixed_bills').insert(bills); if (error) return toast('Restore failed (bills): ' + error.message); }
  const txs = T.transactions || [];
  for (let i = 0; i < txs.length; i += 500) {
    const { error } = await sb.from('transactions').upsert(txs.slice(i, i + 500), { onConflict: 'id', ignoreDuplicates: true });
    if (error) return toast('Restore failed: ' + error.message);
  }
  await loadAll(); toast(`Backup restored ✓ (${S.txs.length} transactions now)`); render();
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
sb.auth.onAuthStateChange(ev => {
  if (ev === 'SIGNED_OUT') { localStorage.removeItem(CACHE_KEY); A.step = 'email'; showAuth(); }
  /* signed in from the email link in another tab: open the app here too */
  if (ev === 'SIGNED_IN' && $('#app').classList.contains('hidden') && A.step === 'code') setTimeout(boot, 0);
  if (ev === 'PASSWORD_RECOVERY') { S.recovery = true; A.step = 'newpass'; showAuth(); }
});
boot();
