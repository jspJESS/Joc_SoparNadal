import { CONFIG } from './config.js';
import { db } from './db.js';
import { buildDistribution } from './distribution.js';
import { initSnow } from './snow.js';

initSnow(14);

const PIN_SESSION_KEY = 'joc_sopar_nadal_admin_pin';

const els = {
  modeBadge: document.getElementById('admin-mode-badge'),
  loginSection: document.getElementById('admin-login'),
  panelSection: document.getElementById('admin-panel'),
  loginForm: document.getElementById('login-form'),
  pinInput: document.getElementById('pin-input'),
  loginError: document.getElementById('login-error'),
  btnLogin: document.getElementById('btn-login'),
  cloudStatusLine: document.getElementById('cloud-status-line'),
  btnRefresh: document.getElementById('btn-refresh'),
  btnLogout: document.getElementById('btn-logout'),
  tabButtons: document.querySelectorAll('.tab-btn'),
  tabContents: document.querySelectorAll('.tab-content'),
  kpiCompleted: document.getElementById('kpi-completed'),
  kpiPercent: document.getElementById('kpi-percent'),
  kpiTarget: document.getElementById('kpi-target'),
  kpiStatus: document.getElementById('kpi-status'),
  adminGlobalLabel: document.getElementById('admin-global-label'),
  adminGlobalFill: document.getElementById('admin-global-fill'),
  adminTargetMarker: document.getElementById('admin-target-marker'),
  autoRefreshToggle: document.getElementById('auto-refresh-toggle'),
  dinersList: document.getElementById('diners-list'),
  missionForm: document.getElementById('mission-form'),
  missionFormTitle: document.getElementById('mission-form-title'),
  missionEditId: document.getElementById('mission-edit-id'),
  missionTitleInput: document.getElementById('mission-title-input'),
  missionRepeatInput: document.getElementById('mission-repeat-input'),
  missionActiveInput: document.getElementById('mission-active-input'),
  btnCancelEdit: document.getElementById('btn-cancel-edit'),
  missionSaveMsg: document.getElementById('mission-save-msg'),
  distributionHeading: document.getElementById('distribution-heading'),
  distSlotsInput: document.getElementById('dist-slots-input'),
  distributionSummary: document.getElementById('distribution-summary'),
  distPendingWarning: document.getElementById('dist-pending-warning'),
  btnPreviewDist: document.getElementById('btn-preview-dist'),
  distError: document.getElementById('dist-error'),
  distPreviewBox: document.getElementById('dist-preview-box'),
  distPreviewList: document.getElementById('dist-preview-list'),
  btnApplyDistReset: document.getElementById('btn-apply-dist-reset'),
  btnApplyDistKeep: document.getElementById('btn-apply-dist-keep'),
  btnDiscardDist: document.getElementById('btn-discard-dist'),
  missionsCount: document.getElementById('missions-count'),
  missionsAdminList: document.getElementById('missions-admin-list'),
  qrBaseUrl: document.getElementById('qr-base-url'),
  btnRebuildQrs: document.getElementById('btn-rebuild-qrs'),
  btnPrintQrs: document.getElementById('btn-print-qrs'),
  qrGrid: document.getElementById('qr-grid'),
  settingsForm: document.getElementById('settings-form'),
  settingTarget: document.getElementById('setting-target'),
  settingSlots: document.getElementById('setting-slots'),
  settingSurprise: document.getElementById('setting-surprise'),
  settingNewPin: document.getElementById('setting-new-pin'),
  settingsMsg: document.getElementById('settings-msg'),
  btnResetChecks: document.getElementById('btn-reset-checks'),
  btnResetAll: document.getElementById('btn-reset-all'),
};

let currentPin = '';
let dashboard = null;
let pendingDistribution = null;
let pollTimer = null;

if (!db.isCloudMode()) {
  els.modeBadge.classList.remove('hidden');
  els.cloudStatusLine.textContent = 'Mode Demo Local (configura Supabase a js/config.js per usar-ho al núvol)';
} else {
  els.cloudStatusLine.textContent = 'Connectat a Supabase (dades al núvol en temps real)';
}

function getDefaultBasePlayerUrl() {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.pathname = url.pathname.replace(/admin\.html$/i, 'index.html');
  if (!url.pathname.endsWith('index.html')) {
    url.pathname = url.pathname.replace(/\/?$/, '/index.html');
  }
  return url.toString();
}

function buildPlayerUrl(token) {
  const base = (els.qrBaseUrl.value || getDefaultBasePlayerUrl()).trim();
  const url = new URL(base);
  url.searchParams.set('p', token);
  return url.toString();
}

function switchTab(tabName) {
  els.tabButtons.forEach((b) => b.classList.toggle('is-active', b.dataset.tab === tabName));
  els.tabContents.forEach((c) => c.classList.toggle('hidden', c.id !== `tab-${tabName}`));
  if (tabName === 'qrs') {
    renderQrs();
  }
}

els.tabButtons.forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

function renderProgress() {
  if (!dashboard) return;
  const { global, players } = dashboard;

  els.kpiCompleted.textContent = `${global.completed} / ${global.total}`;
  els.kpiPercent.textContent = `${global.percent}%`;
  els.kpiTarget.textContent = String(global.target_percent);

  if (global.unlocked) {
    els.kpiStatus.textContent = '🎉 Xupitos desbloquejats!';
    els.kpiStatus.style.color = '#1e6b47';
  } else {
    const needed = Math.max(
      0,
      Math.ceil((global.target_percent / 100) * global.total) - global.completed
    );
    els.kpiStatus.textContent = `Falten ${needed} missions`;
    els.kpiStatus.style.color = '';
  }

  els.adminGlobalLabel.textContent = `${global.percent}% (Meta: ${global.target_percent}%)`;
  els.adminGlobalFill.style.width = `${Math.min(100, global.percent)}%`;
  els.adminTargetMarker.style.left = `${Math.min(100, global.target_percent)}%`;

  els.dinersList.innerHTML = '';
  players.forEach((p) => {
    const card = document.createElement('div');
    card.className = 'diner-card';

    const doneCount = p.assignments.filter((a) => a.completed).length;
    const totalCount = p.assignments.length || 3;
    const pct = Math.round((doneCount / Math.max(1, totalCount)) * 100);

    const head = document.createElement('div');
    head.className = 'diner-head';

    const titleWrap = document.createElement('div');
    const title = document.createElement('strong');
    title.style.fontSize = '16px';
    title.textContent = `#${p.seat_number} · ${p.alias || "Pendent d'escanejar"}`;
    const sub = document.createElement('div');
    sub.className = 'player-sub';
    sub.textContent = p.last_seen_at
      ? `Última activitat: ${new Date(p.last_seen_at).toLocaleTimeString('ca-ES', { hour: '2-digit', minute: '2-digit' })}`
      : 'Encara no ha entrat';
    titleWrap.appendChild(title);
    titleWrap.appendChild(sub);

    const actions = document.createElement('div');
    actions.style.display = 'flex';
    actions.style.gap = '6px';
    actions.style.alignItems = 'center';

    const countBadge = document.createElement('span');
    countBadge.className = 'badge-secret';
    countBadge.textContent = `${doneCount} / ${totalCount}`;

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn btn-ghost btn-sm';
    copyBtn.textContent = '🔗 Copiar link';
    copyBtn.addEventListener('click', async () => {
      const link = buildPlayerUrl(p.token);
      try {
        await navigator.clipboard.writeText(link);
        copyBtn.textContent = '✓ Copiat!';
        setTimeout(() => {
          copyBtn.textContent = '🔗 Copiar link';
        }, 1600);
      } catch {
        window.prompt('Copia aquest enllaç personal:', link);
      }
    });

    actions.appendChild(countBadge);
    actions.appendChild(copyBtn);
    head.appendChild(titleWrap);
    head.appendChild(actions);

    const track = document.createElement('div');
    track.className = 'progress-track';
    const fill = document.createElement('div');
    fill.className = 'progress-fill';
    fill.style.width = `${pct}%`;
    track.appendChild(fill);

    const missionsWrap = document.createElement('div');
    missionsWrap.className = 'diner-missions';
    p.assignments.forEach((a) => {
      const row = document.createElement('div');
      row.className = `diner-mission-row${a.completed ? ' is-done' : ''}`;

      const text = document.createElement('span');
      text.textContent = `${a.completed ? '✅' : '⬜'} ${a.mission_text}`;

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'btn btn-ghost btn-sm';
      toggleBtn.textContent = a.completed ? 'Desmarcar' : 'Marcar';
      toggleBtn.addEventListener('click', async () => {
        toggleBtn.disabled = true;
        try {
          dashboard = await db.adminToggleAssignment(currentPin, a.id, !a.completed);
          renderAll();
        } finally {
          toggleBtn.disabled = false;
        }
      });

      row.appendChild(text);
      row.appendChild(toggleBtn);
      missionsWrap.appendChild(row);
    });

    card.appendChild(head);
    card.appendChild(track);
    card.appendChild(missionsWrap);
    els.dinersList.appendChild(card);
  });
}

function resetMissionForm() {
  els.missionEditId.value = '';
  els.missionTitleInput.value = '';
  els.missionRepeatInput.value = '0';
  els.missionActiveInput.checked = true;
  els.missionFormTitle.textContent = '➕ Afegir nova missió secreta';
  els.btnCancelEdit.classList.add('hidden');
}

function getSelectedSlotsPerPlayer() {
  const fromInput = Number(els.distSlotsInput?.value);
  if (fromInput >= 1 && fromInput <= 10) return fromInput;
  return Number(dashboard?.settings?.missions_per_player) || 3;
}

function updateDistributionSummary() {
  if (!dashboard) return;
  const slotsPerPlayer = getSelectedSlotsPerPlayer();
  const totalSlots = (dashboard.players?.length || 10) * slotsPerPlayer;
  const active = dashboard.missions.filter((m) => m.active);
  const fixedSum = active.reduce((sum, m) => sum + (Number(m.repeat_count) || 0), 0);
  const randomLeft = Math.max(0, totalSlots - fixedSum);

  els.distributionHeading.textContent = `🎲 Repartiment de les ${totalSlots} cartes (${dashboard.players.length} comensals × ${slotsPerPlayer})`;
  els.distributionSummary.textContent = `Actives: ${active.length} · Places fixes demanades: ${fixedSum} / ${totalSlots} · Buits aleatoris: ${randomLeft}`;
}

function renderMissions() {
  if (!dashboard) return;
  const { missions, players } = dashboard;
  if (document.activeElement !== els.distSlotsInput) {
    els.distSlotsInput.value = String(Number(dashboard.settings?.missions_per_player) || 3);
  }
  updateDistributionSummary();
  els.missionsCount.textContent = String(missions.length);

  // Comptem quantes vegades surt cada missió a les targetes actuals
  const assignedCounts = new Map();
  players.forEach((p) => {
    p.assignments.forEach((a) => {
      if (a.mission_id != null) {
        assignedCounts.set(a.mission_id, (assignedCounts.get(a.mission_id) || 0) + 1);
      }
    });
  });

  // Detectem si alguna missió fixa encara no s'ha repartit a les targetes
  const mismatched = missions.filter(
    (m) => m.active && m.repeat_count > 0 && (assignedCounts.get(m.id) || 0) !== m.repeat_count
  );
  if (mismatched.length > 0) {
    const first = mismatched[0];
    const nowCount = assignedCounts.get(first.id) || 0;
    els.distPendingWarning.textContent = `⚠️ Tens ${mismatched.length} missió/ns fixes pendents d'aplicar a les targetes (p. ex. «${first.title}» demana ${first.repeat_count}× i ara surt ${nowCount}×). Prem «Generar previsualització» i després «Aplicar repartiment».`;
    els.distPendingWarning.classList.remove('hidden');
  } else {
    els.distPendingWarning.classList.add('hidden');
  }

  // Mostrem les missions noves primer perquè siguin visibles al moment
  const ordered = [...missions].sort((a, b) => b.id - a.id);

  els.missionsAdminList.innerHTML = '';
  ordered.forEach((m) => {
    const item = document.createElement('div');
    item.className = 'mission-admin-item';

    const top = document.createElement('div');
    top.style.display = 'flex';
    top.style.justifyContent = 'space-between';
    top.style.gap = '10px';
    top.style.alignItems = 'flex-start';

    const title = document.createElement('div');
    title.style.fontWeight = '600';
    title.style.opacity = m.active ? '1' : '0.5';
    title.textContent = `#${m.id} · ${m.title}`;

    const badgesWrap = document.createElement('div');
    badgesWrap.style.display = 'flex';
    badgesWrap.style.gap = '6px';
    badgesWrap.style.flexWrap = 'wrap';
    badgesWrap.style.justifyContent = 'flex-end';

    const badge = document.createElement('span');
    badge.className = 'badge-secret';
    badge.style.whiteSpace = 'nowrap';
    badge.textContent = !m.active
      ? 'Inactiva'
      : m.repeat_count > 0
      ? `Fix: ${m.repeat_count}×`
      : 'Aleatòria';

    const nowCount = assignedCounts.get(m.id) || 0;
    const assignedBadge = document.createElement('span');
    assignedBadge.className = 'badge-secret';
    assignedBadge.style.whiteSpace = 'nowrap';
    assignedBadge.style.background = nowCount > 0 ? '#e6f2eb' : '#f5ecdc';
    assignedBadge.style.color = nowCount > 0 ? '#1e563c' : '#5c665f';
    assignedBadge.textContent = `A les cartes: ${nowCount}×`;

    badgesWrap.appendChild(badge);
    badgesWrap.appendChild(assignedBadge);
    top.appendChild(title);
    top.appendChild(badgesWrap);

    const controls = document.createElement('div');
    controls.className = 'mission-admin-controls';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn btn-ghost btn-sm';
    editBtn.textContent = '✏️ Editar';
    editBtn.addEventListener('click', () => {
      els.missionEditId.value = String(m.id);
      els.missionTitleInput.value = m.title;
      els.missionRepeatInput.value = String(m.repeat_count || 0);
      els.missionActiveInput.checked = Boolean(m.active);
      els.missionFormTitle.textContent = `✏️ Editant missió #${m.id}`;
      els.btnCancelEdit.classList.remove('hidden');
      els.missionTitleInput.focus();
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-danger btn-sm';
    delBtn.textContent = '🗑️ Eliminar';
    delBtn.addEventListener('click', async () => {
      if (!window.confirm(`Vols eliminar aquesta missió?\n\n"${m.title}"`)) return;
      dashboard = await db.adminDeleteMission(currentPin, m.id);
      renderAll();
    });

    controls.appendChild(editBtn);
    controls.appendChild(delBtn);

    item.appendChild(top);
    item.appendChild(controls);
    els.missionsAdminList.appendChild(item);
  });
}

function renderQrs() {
  if (!dashboard) return;
  els.qrGrid.innerHTML = '';

  dashboard.players.forEach((p) => {
    const url = buildPlayerUrl(p.token);
    const card = document.createElement('div');
    card.className = 'qr-card';

    const seat = document.createElement('div');
    seat.className = 'qr-seat';
    seat.textContent = p.alias ? `🎄 Convidat #${p.seat_number} (${p.alias})` : `🎄 Convidat #${p.seat_number}`;

    const qrWrap = document.createElement('div');
    if (typeof window.qrcode === 'function') {
      const qr = window.qrcode(0, 'M');
      qr.addData(url);
      qr.make();
      qrWrap.innerHTML = qr.createSvgTag({ cellSize: 5, margin: 2, scalable: true });
      const svg = qrWrap.querySelector('svg');
      if (svg) {
        svg.style.width = '160px';
        svg.style.height = '160px';
      }
    } else {
      const img = document.createElement('img');
      img.alt = `QR Convidat ${p.seat_number}`;
      img.src = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(url)}`;
      qrWrap.appendChild(img);
    }

    const hint = document.createElement('div');
    hint.className = 'qr-hint';
    hint.innerHTML = '<strong>Shhh! Missió secreta</strong><br/>Escaneja amb la càmera del mòbil';

    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener';
    link.className = 'qr-url no-print';
    link.textContent = url;

    card.appendChild(seat);
    card.appendChild(qrWrap);
    card.appendChild(hint);
    card.appendChild(link);
    els.qrGrid.appendChild(card);
  });
}

function renderSettings() {
  if (!dashboard) return;
  els.settingTarget.value = String(dashboard.settings.target_percent ?? 95);
  els.settingSlots.value = String(dashboard.settings.missions_per_player ?? 3);
  els.settingSurprise.value = dashboard.settings.surprise_text || CONFIG.DEFAULT_SURPRISE_TEXT;
}

function renderAll() {
  renderProgress();
  renderMissions();
  renderSettings();
}

async function loadDashboard() {
  dashboard = await db.adminDashboard(currentPin);
  renderAll();
}

async function tryUnlock(pin) {
  const ok = await db.adminVerify(pin);
  if (!ok) return false;
  currentPin = pin;
  sessionStorage.setItem(PIN_SESSION_KEY, pin);
  els.qrBaseUrl.value = getDefaultBasePlayerUrl();
  await loadDashboard();
  els.loginSection.classList.add('hidden');
  els.panelSection.classList.remove('hidden');

  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(() => {
    if (
      els.autoRefreshToggle.checked &&
      document.visibilityState === 'visible' &&
      !document.getElementById('tab-progress').classList.contains('hidden')
    ) {
      loadDashboard().catch(() => {});
    }
  }, CONFIG.POLL_INTERVAL_MS);

  return true;
}

els.loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  els.loginError.classList.add('hidden');
  els.btnLogin.disabled = true;
  try {
    const ok = await tryUnlock(els.pinInput.value.trim());
    if (!ok) {
      els.loginError.textContent = 'PIN incorrecte.';
      els.loginError.classList.remove('hidden');
    }
  } catch (err) {
    els.loginError.textContent = `Error: ${err.message}`;
    els.loginError.classList.remove('hidden');
  } finally {
    els.btnLogin.disabled = false;
  }
});

els.btnRefresh.addEventListener('click', () => loadDashboard());
els.btnLogout.addEventListener('click', () => {
  sessionStorage.removeItem(PIN_SESSION_KEY);
  window.location.reload();
});

els.btnCancelEdit.addEventListener('click', resetMissionForm);

els.missionForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  els.missionSaveMsg.classList.add('hidden');
  const idVal = els.missionEditId.value ? Number(els.missionEditId.value) : null;
  const title = els.missionTitleInput.value.trim();
  const repeat_count = Number(els.missionRepeatInput.value) || 0;
  const active = els.missionActiveInput.checked;

  if (!title) return;
  try {
    dashboard = await db.adminSaveMission(currentPin, { id: idVal, title, repeat_count, active });
    resetMissionForm();
    renderAll();
    els.missionSaveMsg.textContent =
      '✓ Missió desada! Si vols que entri a les targetes dels convidats, prem «Generar previsualització → Aplicar repartiment» a sota.';
    els.missionSaveMsg.classList.remove('hidden');
  } catch (err) {
    window.alert(`Error desant la missió: ${err.message}`);
  }
});

els.distSlotsInput.addEventListener('input', () => {
  updateDistributionSummary();
  pendingDistribution = null;
  els.distPreviewBox.classList.add('hidden');
});

els.btnPreviewDist.addEventListener('click', () => {
  els.distError.classList.add('hidden');
  try {
    const slotsPerPlayer = getSelectedSlotsPerPlayer();
    pendingDistribution = buildDistribution(dashboard.players, dashboard.missions, slotsPerPlayer);
    els.distPreviewList.innerHTML = '';
    dashboard.players.forEach((p) => {
      const box = document.createElement('div');
      box.className = 'diner-card';
      const items = pendingDistribution.filter((i) => i.player_id === p.id);
      box.innerHTML = `<strong>#${p.seat_number} ${p.alias || ''}</strong>`;
      const ul = document.createElement('ul');
      ul.style.margin = '6px 0 0 18px';
      ul.style.padding = '0';
      ul.style.fontSize = '13px';
      items.forEach((it) => {
        const li = document.createElement('li');
        li.textContent = it.mission_text;
        ul.appendChild(li);
      });
      box.appendChild(ul);
      els.distPreviewList.appendChild(box);
    });
    els.distPreviewBox.classList.remove('hidden');
  } catch (err) {
    els.distError.textContent = err.message;
    els.distError.classList.remove('hidden');
    els.distPreviewBox.classList.add('hidden');
  }
});

async function applyPendingDistribution(resetCompleted) {
  if (!pendingDistribution) return;
  els.distError.classList.add('hidden');
  try {
    dashboard = await db.adminApplyDistribution(currentPin, pendingDistribution, resetCompleted);
    pendingDistribution = null;
    els.distPreviewBox.classList.add('hidden');
    renderAll();
  } catch (err) {
    els.distError.textContent = `Error aplicant repartiment: ${err.message}`;
    els.distError.classList.remove('hidden');
  }
}

els.btnApplyDistReset.addEventListener('click', () => applyPendingDistribution(true));
els.btnApplyDistKeep.addEventListener('click', () => applyPendingDistribution(false));
els.btnDiscardDist.addEventListener('click', () => {
  pendingDistribution = null;
  els.distPreviewBox.classList.add('hidden');
});

els.btnRebuildQrs.addEventListener('click', renderQrs);
els.btnPrintQrs.addEventListener('click', () => {
  renderQrs();
  window.print();
});

els.settingsForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  els.settingsMsg.classList.add('hidden');
  const nextPin = els.settingNewPin.value.trim();
  const nextSlots = Math.max(1, Math.min(10, Number(els.settingSlots.value) || 3));
  dashboard = await db.adminUpdateSettings(currentPin, {
    target_percent: Number(els.settingTarget.value) || 95,
    missions_per_player: nextSlots,
    surprise_text: els.settingSurprise.value.trim(),
    new_pin: nextPin || null,
  });
  if (nextPin) {
    currentPin = nextPin;
    sessionStorage.setItem(PIN_SESSION_KEY, nextPin);
    els.settingNewPin.value = '';
  }
  els.settingsMsg.textContent = '✓ Configuració desada correctament.';
  els.settingsMsg.classList.remove('hidden');
  renderAll();
});

els.btnResetChecks.addEventListener('click', async () => {
  if (!window.confirm('Segur que vols posar tots els checks a 0 (mantenint els noms)?')) return;
  els.settingsMsg.classList.add('hidden');
  try {
    dashboard = await db.adminResetProgress(currentPin, false);
    renderAll();
    els.settingsMsg.textContent = '✓ S’han reiniciat tots els checks a 0.';
    els.settingsMsg.classList.remove('hidden');
  } catch (err) {
    window.alert(`Error reiniciant checks: ${err.message}`);
  }
});

els.btnResetAll.addEventListener('click', async () => {
  if (!window.confirm('Segur que vols posar tots els checks a 0 i esborrar tots els noms/àlies?')) return;
  els.settingsMsg.classList.add('hidden');
  try {
    dashboard = await db.adminResetProgress(currentPin, true);
    renderAll();
    els.settingsMsg.textContent = '✓ Partida reiniciada: checks a 0 i noms esborrats.';
    els.settingsMsg.classList.remove('hidden');
  } catch (err) {
    window.alert(`Error reiniciant partida: ${err.message}`);
  }
});

// Auto-login si ja hi havia PIN a la sessió
const savedPin = sessionStorage.getItem(PIN_SESSION_KEY);
if (savedPin) {
  tryUnlock(savedPin).catch(() => {
    sessionStorage.removeItem(PIN_SESSION_KEY);
  });
}
