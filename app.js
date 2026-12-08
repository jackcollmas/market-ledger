'use strict';

/* ============================================================
   Config
   ============================================================ */
const CURRENCY = '₦';          // change this one symbol to switch currency
const STORAGE_KEY = 'market-ledger:v1';
const APP_PIN = '2580';
const AUTO_BACKUP_KEY = 'market-ledger:auto-backup-enabled';
const LAST_BACKUP_KEY = 'market-ledger:last-auto-backup';

/* ============================================================
   State
   ============================================================ */
let state = { version: 1, customers: [] };
let ui = { query: '', sort: 'recent', openId: null, entryType: 'charge', editingEntryId: null, paymentMethod: 'Cash', quickQty: '' };

/* ============================================================
   Helpers
   ============================================================ */
const $ = (sel) => document.querySelector(sel);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const nf = new Intl.NumberFormat('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const money = (n) => CURRENCY + nf.format(Math.abs(n));

function todayISO() {
  const d = new Date();
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 10);
}

function nowTime() {
  return new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

function prettyDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const opts = { day: 'numeric', month: 'short' };
  if (y !== new Date().getFullYear()) opts.year = 'numeric';
  return date.toLocaleDateString('en-US', opts);
}

function initials(name) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const balanceOf = (c) =>
  c.entries.reduce((sum, e) => {
    if (e.type === 'extra') return sum;
    return sum + (e.type === 'payment' ? -e.amount : e.amount);
  }, 0);

const lastActivity = (c) =>
  c.entries.reduce((max, e) => (e.date > max ? e.date : max), '') || c.createdAt || '';

/* ============================================================
   Persistence
   ============================================================ */
function save() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.customers)) { state = parsed; return; }
    }
  } catch (e) { /* ignore */ }
  state = { version: 1, customers: [] };
  save();
}

/* ============================================================
   Rendering
   ============================================================ */
function render() {
  const customers = state.customers;
  const grand = customers.reduce((sum, c) => sum + Math.max(balanceOf(c), 0), 0);
  const totalExtra = customers.reduce((sum, c) => sum + (c.extra || 0), 0);
  const owing = customers.filter((c) => balanceOf(c) > 0).length;

  $('#grandTotal').textContent = money(grand);
  const extraEl = $('#grandExtra');
  if (totalExtra > 0) {
    extraEl.textContent = money(totalExtra);
    extraEl.hidden = false;
  } else {
    extraEl.hidden = true;
  }
  $('#customerCount').textContent = `${customers.length} customer${customers.length === 1 ? '' : 's'}`;
  $('#owingCount').textContent = `${owing} owing`;

  renderList();
}

function renderList() {
  const list = $('#list');
  let items = state.customers.slice();

  const q = ui.query.trim().toLowerCase();
  if (q) items = items.filter((c) => c.name.toLowerCase().includes(q));

  if (ui.sort === 'owed') items.sort((a, b) => balanceOf(b) - balanceOf(a));
  else if (ui.sort === 'name') items.sort((a, b) => a.name.localeCompare(b.name));
  else if (ui.sort === 'recent') {
    items.sort((a, b) => {
      const byDate = (b.createdAt || '').localeCompare(a.createdAt || '');
      if (byDate !== 0) return byDate;
      return state.customers.indexOf(b) - state.customers.indexOf(a);
    });
  }

  list.innerHTML = '';

  if (!items.length) {
    list.innerHTML = `<div class="empty">
        <i class="fa-solid fa-users"></i>
        <p>${q ? 'No customer matches that name.' : 'No customers yet. Add your first one below.'}</p>
      </div>`;
    return;
  }

  const owing = items.filter((c) => balanceOf(c) > 0);
  const settled = items.filter((c) => balanceOf(c) <= 0);

  const frag = document.createDocumentFragment();
  appendGroup(frag, 'Owing', owing, true);
  appendGroup(frag, 'Settled', settled, false);
  list.appendChild(frag);
}

function appendGroup(frag, label, customers, showLabel) {
  if (!customers.length) return;
  if (showLabel && state.customers.length > customers.length) {
    const h = document.createElement('div');
    h.className = 'group-label';
    h.textContent = label;
    frag.appendChild(h);
  }
  customers.forEach((c) => frag.appendChild(cardEl(c)));
}

function cardEl(c) {
  const bal = balanceOf(c);
  const owed = bal > 0;
  const count = c.entries.length;

  const btn = document.createElement('button');
  btn.className = 'card';
  btn.dataset.id = c.id;
  btn.innerHTML = `
    <span class="avatar">${initials(c.name)}</span>
    <span class="card__body">
      <span class="card__name">${escapeHtml(c.name)}</span>
      <span class="card__sub">${count ? `${count} entr${count === 1 ? 'y' : 'ies'} · last ${prettyDate(lastActivity(c))}` : 'No records yet'}</span>
    </span>
    <span class="card__right">
      ${(c.extra || 0) > 0 ? `<span class="extra-pill">${money(c.extra)}</span>` : ''}
      <span class="card__amount ${owed ? 'is-owed' : 'is-clear'}">${owed ? money(bal) : 'Settled'}</span>
      <i class="fa-solid fa-chevron-right card__chev"></i>
    </span>`;
  return btn;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (m) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

/* ============================================================
   Detail sheet
   ============================================================ */
function openDetail(id) {
  ui.openId = id;
  renderDetail();
  $('#detailOverlay').hidden = false;
}

function renderDetail() {
  const c = state.customers.find((x) => x.id === ui.openId);
  if (!c) return closeDetail();

  const bal = balanceOf(c);
  const owed = bal > 0;

  $('#detailAvatar').textContent = initials(c.name);
  $('#detailName').textContent = c.name;
  $('#detailSub').textContent = c.entries.length
    ? `${c.entries.length} entr${c.entries.length === 1 ? 'y' : 'ies'} on record`
    : 'No records yet';

  const balEl = $('#detailBalance');
  balEl.textContent = owed ? money(bal) : (bal < 0 ? `${money(bal)} credit` : money(0));
  balEl.className = 'balance-card__value ' + (owed ? 'is-owed' : 'is-clear');
  $('#detailExtra').textContent = money(c.extra || 0);
  $('#balanceEditRow').hidden = true;
  $('#extraEditRow').hidden = true;

  const list = $('#historyList');
  list.innerHTML = '';
  $('#historyCount').textContent = `${c.entries.length}`;

  if (!c.entries.length) {
    list.innerHTML = '<li class="history__empty">Nothing recorded yet.</li>';
    return;
  }

  const sorted = c.entries.slice().sort((a, b) => b.date.localeCompare(a.date));
  sorted.forEach((e) => {
    const li = document.createElement('li');
    li.className = `entry entry--${e.type}`;
    const isExtra = e.type === 'extra';
    const sign = isExtra ? (e.delta < 0 ? '−' : '+') : (e.type === 'charge' ? '+' : '−');
    const icon = isExtra ? 'fa-coins' : (e.type === 'charge' ? 'fa-arrow-down' : 'fa-arrow-up');
    li.innerHTML = `
      <span class="entry__icon"><i class="fa-solid ${icon}"></i></span>
      <span class="entry__body">
        <span class="entry__note">${escapeHtml(e.note || (e.type === 'charge' ? 'Charge' : 'Payment'))}</span>
        <span class="entry__date">${prettyDate(e.date)}${e.time ? ' • ' + escapeHtml(e.time) : ''}${e.edited ? ' • edited' : ''}</span>
      </span>
      <span class="entry__amount">${sign}${money(e.amount)}</span>
      <button class="entry__edit" data-entry="${e.id}" aria-label="Edit entry"><i class="fa-solid fa-pen"></i></button>
      <button class="entry__del" data-entry="${e.id}" aria-label="Delete entry"><i class="fa-solid fa-xmark"></i></button>`;
    list.appendChild(li);
  });
}

function closeDetail() {
  $('#detailOverlay').hidden = true;
  ui.openId = null;
  ui.editingEntryId = null;
  const submitBtn = $('#entrySubmitBtn');
  if (submitBtn) submitBtn.innerHTML = '<i class="fa-solid fa-plus"></i> Add to ledger';
}

/* ============================================================
   Toasts (no native alerts)
   ============================================================ */
function toast(message, opts = {}) {
  const wrap = $('#toastWrap');
  const el = document.createElement('div');
  el.className = 'toast' + (opts.danger ? ' toast--danger' : '');
  el.innerHTML = `<i class="fa-solid ${opts.danger ? 'fa-triangle-exclamation' : (opts.icon || 'fa-circle-check')}"></i><span>${escapeHtml(message)}</span>`;

  if (opts.actionLabel && typeof opts.onAction === 'function') {
    const b = document.createElement('button');
    b.textContent = opts.actionLabel;
    b.style.cssText = 'margin-left:6px;font-weight:600;color:var(--accent);pointer-events:auto';
    b.addEventListener('click', () => { opts.onAction(); el.remove(); });
    el.appendChild(b);
    el.style.pointerEvents = 'auto';
  }

  wrap.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .2s'; }, 3200);
  setTimeout(() => el.remove(), 3500);
}

/* ============================================================
   Actions
   ============================================================ */
function addCustomer(name, amount, date, note) {
  const c = { id: uid(), name: name.trim(), createdAt: date || todayISO(), entries: [] };
  if (amount && Number(amount) > 0) {
    c.entries.push({ id: uid(), type: 'charge', amount: Number(amount), date: date || todayISO(), time: nowTime(), note: (note || '').trim() });
  }
  state.customers.push(c);
  save();
  render();
  toast(`${c.name} added`);
}

function addEntry(customerId, type, amount, date, note) {
  const c = state.customers.find((x) => x.id === customerId);
  if (!c) return;
  c.entries.push({ id: uid(), type, amount: Number(amount), date: date || todayISO(), time: nowTime(), note: (note || '').trim() });
  save();
  render();
  renderDetail();
  toast(type === 'charge' ? 'Charge added' : 'Payment recorded');
}

function updateEntry(customerId, entryId, type, amount, date, note) {
  const c = state.customers.find((x) => x.id === customerId);
  if (!c) return;
  const e = c.entries.find((x) => x.id === entryId);
  if (!e) return;
  e.type = type;
  e.amount = Number(amount);
  e.date = date || todayISO();
  e.note = (note || '').trim();
  e.edited = true;
  save();
  render();
  renderDetail();
  toast('Entry updated');
}

function deleteEntry(customerId, entryId) {
  const c = state.customers.find((x) => x.id === customerId);
  if (!c) return;
  const idx = c.entries.findIndex((e) => e.id === entryId);
  if (idx < 0) return;
  const [removed] = c.entries.splice(idx, 1);
  save(); render(); renderDetail();
  toast('Entry removed', {
    actionLabel: 'Undo',
    onAction: () => { c.entries.splice(idx, 0, removed); save(); render(); renderDetail(); },
  });
}

function deleteCustomer(id) {
  const idx = state.customers.findIndex((x) => x.id === id);
  if (idx < 0) return;
  const [removed] = state.customers.splice(idx, 1);
  save(); render(); closeDetail();
  toast(`${removed.name} deleted`, {
    actionLabel: 'Undo',
    onAction: () => { state.customers.splice(idx, 0, removed); save(); render(); },
  });
}

/* ============================================================
   Backup
   ============================================================ */
function isAutoBackupEnabled() {
  return localStorage.getItem(AUTO_BACKUP_KEY) !== 'false';
}

function updateAutoBackupLabel() {
  const lbl = $('#autoBackupLabel');
  if (lbl) lbl.textContent = `Auto-backup: ${isAutoBackupEnabled() ? 'On' : 'Off'}`;
}

function runDailyAutoBackup() {
  if (!isAutoBackupEnabled() || !state.customers.length) return;
  const today = todayISO();
  if (localStorage.getItem(LAST_BACKUP_KEY) === today) return;
  localStorage.setItem(LAST_BACKUP_KEY, today);
  try {
    localStorage.setItem(`market-ledger:snapshot:${today}`, JSON.stringify(state));
  } catch (e) { /* ignore quota */ }
  exportBackup(true);
}

function exportBackup(isAuto = false) {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `market-ledger-${todayISO()}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  toast(isAuto ? 'Daily auto-backup saved' : 'Backup downloaded', { icon: 'fa-file-arrow-down' });
}

function importBackup(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      if (!parsed || !Array.isArray(parsed.customers)) throw new Error('bad file');
      state = { version: 1, customers: parsed.customers };
      save(); render(); closeDetail();
      toast('Backup restored');
    } catch (e) {
      toast('That file could not be read', { danger: true });
    }
  };
  reader.readAsText(file);
}

function clearAll() {
  const prev = state.customers;
  state.customers = [];
  save(); render(); closeDetail();
  toast('All data cleared', {
    danger: true,
    actionLabel: 'Undo',
    onAction: () => { state.customers = prev; save(); render(); },
  });
}

/* ============================================================
   Wiring
   ============================================================ */
function wire() {
  // search + sort
  $('#search').addEventListener('input', (e) => { ui.query = e.target.value; renderList(); });
  $('#sortSelect').addEventListener('change', (e) => { ui.sort = e.target.value; renderList(); });

  // open detail
  $('#list').addEventListener('click', (e) => {
    const card = e.target.closest('.card');
    if (card) openDetail(card.dataset.id);
  });
  $('#detailClose').addEventListener('click', closeDetail);
  $('#detailOverlay').addEventListener('click', (e) => { if (e.target.id === 'detailOverlay') closeDetail(); });

  // entry type toggle
  function setEntryType(type) {
    ui.entryType = type;
    document.querySelectorAll('.segmented__opt').forEach((b) => b.classList.toggle('is-active', b.dataset.type === type));
    const isPayment = type === 'payment';
    $('#quickNoteRow').hidden = isPayment;
    $('#paymentMethodRow').hidden = !isPayment;
  }

  document.querySelectorAll('.segmented__opt').forEach((btn) => {
    btn.addEventListener('click', () => setEntryType(btn.dataset.type));
  });

  document.querySelectorAll('.pay-method__opt').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.paymentMethod = btn.dataset.method;
      document.querySelectorAll('.pay-method__opt').forEach((b) => b.classList.toggle('is-active', b === btn));
    });
  });

  // add entry
  const quickQtyBtn = $('#quickQtyBtn');
  const quickItem = $('#quickItem');
  const quickEgusiType = $('#quickEgusiType');
  const qtyOverlay = $('#qtyOverlay');

  function syncQuickNote() {
    const isEgusi = quickItem.value === 'egusi';
    quickEgusiType.hidden = !isEgusi;
    if (!isEgusi) quickEgusiType.value = '';
    const parts = [];
    if (ui.quickQty) parts.push(ui.quickQty);
    if (quickItem.value) parts.push(quickItem.value);
    if (isEgusi && quickEgusiType.value) parts.push(`(${quickEgusiType.value})`);
    if (parts.length) $('#entryNote').value = parts.join(' ');
  }

  function setQuickQty(val) {
    ui.quickQty = val;
    quickQtyBtn.textContent = val || 'Qty';
    syncQuickNote();
  }

  quickQtyBtn.addEventListener('click', () => {
    $('#qtyCustomInput').value = ui.quickQty || '';
    qtyOverlay.hidden = false;
  });
  $('#qtyClose').addEventListener('click', () => { qtyOverlay.hidden = true; });
  qtyOverlay.addEventListener('click', (e) => { if (e.target.id === 'qtyOverlay') qtyOverlay.hidden = true; });
  $('#qtyGrid').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-qty]');
    if (!btn) return;
    setQuickQty(btn.dataset.qty);
    qtyOverlay.hidden = true;
  });
  $('#qtyCustomApply').addEventListener('click', () => {
    setQuickQty($('#qtyCustomInput').value.trim());
    qtyOverlay.hidden = true;
  });

  quickItem.addEventListener('change', syncQuickNote);
  quickEgusiType.addEventListener('change', syncQuickNote);

  $('#entryDate').value = todayISO();
  $('#entryForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const amt = Number($('#entryAmount').value);
    if (!amt || amt <= 0) { toast('Enter an amount', { danger: true }); return; }
    let noteVal = $('#entryNote').value.trim();
    if (ui.entryType === 'payment' && !noteVal) {
      noteVal = ui.paymentMethod;
    }
    if (ui.editingEntryId) {
      updateEntry(ui.openId, ui.editingEntryId, ui.entryType, amt, $('#entryDate').value, noteVal);
      ui.editingEntryId = null;
      $('#entrySubmitBtn').innerHTML = '<i class="fa-solid fa-plus"></i> Add to ledger';
    } else {
      addEntry(ui.openId, ui.entryType, amt, $('#entryDate').value, noteVal);
    }
    $('#entryAmount').value = ''; $('#entryNote').value = '';
    setQuickQty(''); quickItem.value = ''; quickEgusiType.value = ''; quickEgusiType.hidden = true;
  });

  // edit or delete entry (delegated)
  $('#historyList').addEventListener('click', (e) => {
    const editBtn = e.target.closest('.entry__edit');
    if (editBtn) {
      const c = state.customers.find((x) => x.id === ui.openId);
      const entry = c && c.entries.find((x) => x.id === editBtn.dataset.entry);
      if (!entry) return;
      ui.editingEntryId = entry.id;
      setEntryType(entry.type);
      $('#entryAmount').value = entry.amount;
      $('#entryDate').value = entry.date;
      $('#entryNote').value = entry.note || '';
      $('#entrySubmitBtn').innerHTML = '<i class="fa-solid fa-check"></i> Edit ledger';
      $('#entryAmount').focus();
      return;
    }
    const b = e.target.closest('.entry__del');
    if (b) deleteEntry(ui.openId, b.dataset.entry);
  });

  // edit balance owed directly
  $('#editBalanceBtn').addEventListener('click', () => {
    const c = state.customers.find((x) => x.id === ui.openId);
    if (!c) return;
    $('#balanceEditInput').value = balanceOf(c);
    $('#balanceEditRow').hidden = false;
    $('#balanceEditInput').focus();
  });

  $('#balanceCancelBtn').addEventListener('click', () => {
    $('#balanceEditRow').hidden = true;
  });

  $('#balanceSaveBtn').addEventListener('click', () => {
    const c = state.customers.find((x) => x.id === ui.openId);
    if (!c) return;
    const newBal = Number($('#balanceEditInput').value);
    if (!Number.isFinite(newBal)) { toast('Enter a valid amount', { danger: true }); return; }
    const oldBal = balanceOf(c);
    const diff = Math.round((newBal - oldBal) * 100) / 100;
    if (diff === 0) { $('#balanceEditRow').hidden = true; return; }
    const signStr = diff > 0 ? `+${money(diff)}` : `−${money(Math.abs(diff))}`;
    c.entries.push({
      id: uid(),
      type: diff > 0 ? 'charge' : 'payment',
      amount: Math.abs(diff),
      date: todayISO(),
      time: nowTime(),
      note: `Edited from ${money(oldBal)} to ${money(newBal)} (${signStr})`,
      edited: true,
    });
    save();
    render();
    renderDetail();
    toast('Balance updated');
  });
  // add/edit extra amount (hidden until pill is clicked)
  $('#extraPillBtn').addEventListener('click', () => {
    const c = state.customers.find((x) => x.id === ui.openId);
    if (!c) return;
    $('#extraEditInput').value = c.extra || 0;
    $('#extraEditRow').hidden = false;
    $('#extraEditInput').focus();
  });

  $('#extraCancelBtn').addEventListener('click', () => {
    $('#extraEditRow').hidden = true;
  });

  $('#extraSaveBtn').addEventListener('click', () => {
    const c = state.customers.find((x) => x.id === ui.openId);
    if (!c) return;
    const newExtra = Math.max(0, Number($('#extraEditInput').value) || 0);
    const oldExtra = c.extra || 0;
    const diff = Math.round((newExtra - oldExtra) * 100) / 100;
    if (diff === 0) { $('#extraEditRow').hidden = true; return; }
    c.extra = newExtra;
    c.entries.push({
      id: uid(),
      type: 'extra',
      amount: Math.abs(diff),
      delta: diff,
      date: todayISO(),
      time: nowTime(),
      note: diff > 0 ? `Added ${money(diff)} extra` : `−${money(Math.abs(diff))} from extra`,
    });
    save();
    render();
    renderDetail();
    toast('Extra updated');
  });

  let pendingConfirm = null;
  $('#deleteCustomerBtn').addEventListener('click', () => {
    const c = state.customers.find((x) => x.id === ui.openId);
    if (!c) return;
    $('#confirmTitle').textContent = `Delete ${c.name}?`;
    $('.confirm__msg').textContent = 'This removes the customer and all of their ledger entries. You can still undo it right after.';
    $('#confirmOk').textContent = 'Yes, delete customer';
    pendingConfirm = () => deleteCustomer(ui.openId);
    $('#confirmOverlay').hidden = false;
  });

  // add customer modal
  const addOverlay = $('#addOverlay');
  $('#addCustomerBtn').addEventListener('click', () => {
    $('#newDate').value = todayISO();
    addOverlay.hidden = false;
    setTimeout(() => $('#newName').focus(), 50);
  });
  $('#addClose').addEventListener('click', () => { addOverlay.hidden = true; });
  addOverlay.addEventListener('click', (e) => { if (e.target.id === 'addOverlay') addOverlay.hidden = true; });
  $('#addForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('#newName').value.trim();
    if (!name) return;
    addCustomer(name, $('#newAmount').value, $('#newDate').value, $('#newNote').value);
    e.target.reset();
    addOverlay.hidden = true;
  });

  // menu
  const menu = $('#menu');
  $('#menuBtn').addEventListener('click', (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; });
  document.addEventListener('click', (e) => {
    if (!menu.hidden && !menu.contains(e.target) && e.target.closest('#menuBtn') === null) menu.hidden = true;
  });
  $('#exportBtn').addEventListener('click', () => { menu.hidden = true; exportBackup(); });
  $('#importBtn').addEventListener('click', () => { menu.hidden = true; $('#importFile').click(); });
  const starterBtn = $('#starterBackupBtn');
  if (localStorage.getItem('market-ledger:starter-imported') === 'true') {
    starterBtn.hidden = true;
  }
  starterBtn.addEventListener('click', async () => {
    menu.hidden = true;
    try {
      const res = await fetch('market-ledger-import.json');
      const parsed = await res.json();
      if (!parsed || !Array.isArray(parsed.customers)) throw new Error('bad file');
      state = { version: 1, customers: parsed.customers };
      save(); render(); closeDetail();
      localStorage.setItem('market-ledger:starter-imported', 'true');
      starterBtn.hidden = true;
      toast('Starter backup loaded');
    } catch (e) {
      toast('Could not load starter backup', { danger: true });
    }
  });
  $('#autoBackupBtn').addEventListener('click', () => {
    const next = !isAutoBackupEnabled();
    localStorage.setItem(AUTO_BACKUP_KEY, String(next));
    updateAutoBackupLabel();
    toast(`Daily auto-backup ${next ? 'enabled' : 'disabled'}`);
  });
  updateAutoBackupLabel();
  runDailyAutoBackup();
  $('#importFile').addEventListener('change', (e) => { if (e.target.files[0]) importBackup(e.target.files[0]); e.target.value = ''; });
  $('#clearBtn').addEventListener('click', () => {
    menu.hidden = true;
    $('#confirmTitle').textContent = 'Clear all data?';
    $('.confirm__msg').textContent = 'This permanently deletes every customer and all of their ledger entries. You can still undo it right after.';
    $('#confirmOk').textContent = 'Yes, clear everything';
    pendingConfirm = clearAll;
    $('#confirmOverlay').hidden = false;
  });
  $('#confirmCancel').addEventListener('click', () => { $('#confirmOverlay').hidden = true; pendingConfirm = null; });
  $('#confirmOk').addEventListener('click', () => {
    $('#confirmOverlay').hidden = true;
    if (pendingConfirm) { pendingConfirm(); pendingConfirm = null; }
  });
  $('#confirmOverlay').addEventListener('click', (e) => { if (e.target.id === 'confirmOverlay') e.currentTarget.hidden = true; });

  // calculator
  const calcOverlay = $('#calcOverlay');
  const calcDisplay = $('#calcDisplay');
  let calcExpr = '0';

  function renderCalc() {
    calcDisplay.textContent = calcExpr || '0';
  }

  function evalCalc(expr) {
    const cleaned = expr.replace(/[^0-9.+\-*/]/g, '');
    if (!cleaned) return '0';
    try {
      const res = Function(`"use strict"; return (${cleaned})`)();
      if (typeof res === 'number' && Number.isFinite(res)) {
        return String(Math.round(res * 100) / 100);
      }
    } catch (e) { /* ignore */ }
    return expr;
  }

  $('#calcTriggerBtn').addEventListener('click', () => {
    const c = state.customers.find((x) => x.id === ui.openId);
    const bal = c ? balanceOf(c) : 0;
    calcExpr = bal > 0 ? String(Math.round(bal * 100) / 100) : '0';
    renderCalc();
    calcOverlay.hidden = false;
  });

  $('#calcClose').addEventListener('click', () => { calcOverlay.hidden = true; });
  calcOverlay.addEventListener('click', (e) => { if (e.target.id === 'calcOverlay') calcOverlay.hidden = true; });

  $('#calcGrid').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-calc]');
    if (!btn) return;
    const val = btn.dataset.calc;
    if (val === 'clear') {
      calcExpr = '0';
    } else if (val === 'back') {
      calcExpr = calcExpr.length > 1 ? calcExpr.slice(0, -1) : '0';
    } else if (val === '=') {
      calcExpr = evalCalc(calcExpr);
    } else {
      if (calcExpr === '0' && /[0-9]/.test(val)) calcExpr = val;
      else calcExpr += val;
    }
    renderCalc();
  });

  $('#calcUseBtn').addEventListener('click', () => {
    const result = evalCalc(calcExpr);
    const num = Number(result);
    if (Number.isFinite(num) && num > 0) {
      $('#entryAmount').value = num;
    }
    calcOverlay.hidden = true;
  });

  // custom date picker
  const dateOverlay = $('#dateOverlay');
  let dateTargetInput = null;
  let pickerYear = new Date().getFullYear();
  let pickerMonth = new Date().getMonth();

  function pad2(n) { return String(n).padStart(2, '0'); }
  function toISO(y, m, d) { return `${y}-${pad2(m + 1)}-${pad2(d)}`; }

  function renderDatePicker() {
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    $('#dateModalTitle').textContent = `${monthNames[pickerMonth]} ${pickerYear}`;
    const grid = $('#dateGrid');
    grid.innerHTML = '';

    const firstDay = new Date(pickerYear, pickerMonth, 1).getDay();
    const daysInMonth = new Date(pickerYear, pickerMonth + 1, 0).getDate();
    const prevDays = new Date(pickerYear, pickerMonth, 0).getDate();
    const todayStr = todayISO();
    const selectedStr = dateTargetInput ? dateTargetInput.value : '';

    for (let i = firstDay - 1; i >= 0; i--) {
      const d = prevDays - i;
      const pm = pickerMonth === 0 ? 11 : pickerMonth - 1;
      const py = pickerMonth === 0 ? pickerYear - 1 : pickerYear;
      const iso = toISO(py, pm, d);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'date-picker__day is-out' + (iso === selectedStr ? ' is-selected' : '');
      b.textContent = d;
      b.dataset.iso = iso;
      grid.appendChild(b);
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const iso = toISO(pickerYear, pickerMonth, d);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'date-picker__day' + (iso === todayStr ? ' is-today' : '') + (iso === selectedStr ? ' is-selected' : '');
      b.textContent = d;
      b.dataset.iso = iso;
      grid.appendChild(b);
    }

    const totalCells = firstDay + daysInMonth;
    const rem = totalCells % 7 === 0 ? 0 : 7 - (totalCells % 7);
    for (let d = 1; d <= rem; d++) {
      const nm = pickerMonth === 11 ? 0 : pickerMonth + 1;
      const ny = pickerMonth === 11 ? pickerYear + 1 : pickerYear;
      const iso = toISO(ny, nm, d);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'date-picker__day is-out' + (iso === selectedStr ? ' is-selected' : '');
      b.textContent = d;
      b.dataset.iso = iso;
      grid.appendChild(b);
    }
  }

  function openDatePicker(inputEl) {
    dateTargetInput = inputEl;
    const val = inputEl.value || todayISO();
    const [y, m] = val.split('-').map(Number);
    if (y && m) { pickerYear = y; pickerMonth = m - 1; }
    renderDatePicker();
    dateOverlay.hidden = false;
  }

  $('#entryDate').addEventListener('click', () => openDatePicker($('#entryDate')));
  $('#newDate').addEventListener('click', () => openDatePicker($('#newDate')));
  $('#datePrevBtn').addEventListener('click', () => {
    pickerMonth--;
    if (pickerMonth < 0) { pickerMonth = 11; pickerYear--; }
    renderDatePicker();
  });
  $('#dateNextBtn').addEventListener('click', () => {
    pickerMonth++;
    if (pickerMonth > 11) { pickerMonth = 0; pickerYear++; }
    renderDatePicker();
  });
  $('#dateGrid').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-iso]');
    if (!btn || !dateTargetInput) return;
    dateTargetInput.value = btn.dataset.iso;
    dateOverlay.hidden = true;
  });
  $('#dateTodayBtn').addEventListener('click', () => {
    if (dateTargetInput) dateTargetInput.value = todayISO();
    dateOverlay.hidden = true;
  });
  $('#dateCancelBtn').addEventListener('click', () => { dateOverlay.hidden = true; });
  dateOverlay.addEventListener('click', (e) => { if (e.target.id === 'dateOverlay') dateOverlay.hidden = true; });

  // escape closes overlays
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeDetail(); addOverlay.hidden = true; $('#confirmOverlay').hidden = true; calcOverlay.hidden = true; qtyOverlay.hidden = true; dateOverlay.hidden = true; menu.hidden = true; }
  });
}

/* ============================================================
   PWA: service worker + install prompt
   ============================================================ */
function setupPWA() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    });
  }

  let deferred = null;
  const installBtn = $('#installBtn');
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    window.navigator.standalone === true ||
    document.referrer.startsWith('android-app://') ||
    localStorage.getItem('market-ledger:installed') === 'true';
  if (isStandalone) {
    installBtn.hidden = true;
    installBtn.style.display = 'none';
    return;
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e;
    installBtn.hidden = false;
  });
  installBtn.addEventListener('click', async () => {
    if (!deferred) return;
    deferred.prompt();
    await deferred.userChoice;
    deferred = null;
    installBtn.hidden = true;
  });
  window.addEventListener('appinstalled', () => {
    localStorage.setItem('market-ledger:installed', 'true');
    installBtn.hidden = true;
    installBtn.style.display = 'none';
  });
}

/* ============================================================
   PIN Lock
   ============================================================ */
function setupPinLock() {
  const overlay = $('#pinOverlay');
  const dots = document.querySelectorAll('#pinDots span');
  const errEl = $('#pinError');
  let entered = '';

  function renderDots() {
    dots.forEach((d, i) => d.classList.toggle('is-filled', i < entered.length));
  }

  $('#pinPad').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pin]');
    if (!btn) return;
    const val = btn.dataset.pin;
    errEl.hidden = true;

    if (val === 'clear') {
      entered = '';
    } else if (val === 'back') {
      entered = entered.slice(0, -1);
    } else if (entered.length < 4) {
      entered += val;
    }
    renderDots();

    if (entered.length === 4) {
      if (entered === APP_PIN) {
        overlay.hidden = true;
      } else {
        errEl.hidden = false;
        entered = '';
        setTimeout(renderDots, 250);
      }
    }
  });
}

/* ============================================================
   Boot
   ============================================================ */
setupPinLock();
load();
wire();
render();
setupPWA();
