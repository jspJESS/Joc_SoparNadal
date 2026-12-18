import { CONFIG } from './config.js';
import { db } from './db.js';
import { initSnow } from './snow.js';

initSnow(18);

const LAST_TOKEN_KEY = 'joc_sopar_nadal_last_token';

const views = {
  loading: document.getElementById('view-loading'),
  missing: document.getElementById('view-missing'),
  rules: document.getElementById('view-rules'),
  missions: document.getElementById('view-missions'),
};

const els = {
  modeBadge: document.getElementById('mode-badge'),
  missingMsg: document.getElementById('missing-msg'),
  recoverBox: document.getElementById('recover-box'),
  btnRecover: document.getElementById('btn-recover'),
  demoQuickLinks: document.getElementById('demo-quick-links'),
  demoPlayerButtons: document.getElementById('demo-player-buttons'),
  rulesSeat: document.getElementById('rules-seat'),
  rulesForm: document.getElementById('rules-form'),
  aliasInput: document.getElementById('alias-input'),
  rulesError: document.getElementById('rules-error'),
  btnStart: document.getElementById('btn-start'),
  playerSeat: document.getElementById('player-seat'),
  playerAlias: document.getElementById('player-alias'),
  playerMissionsSub: document.getElementById('player-missions-sub'),
  btnShowRules: document.getElementById('btn-show-rules'),
  personalLabel: document.getElementById('personal-progress-label'),
  personalFill: document.getElementById('personal-progress-fill'),
  groupLabel: document.getElementById('group-progress-label'),
  groupFill: document.getElementById('group-progress-fill'),
  groupMarker: document.getElementById('group-target-marker'),
  surpriseBanner: document.getElementById('surprise-banner'),
  surpriseText: document.getElementById('surprise-text'),
  missionsList: document.getElementById('missions-list'),
  playerError: document.getElementById('player-error'),
  saveStatus: document.getElementById('save-status'),
};

let currentToken = '';
let currentState = null;
let pollTimer = null;
let isToggling = false;

if (!db.isCloudMode()) {
  els.modeBadge.classList.remove('hidden');
}

function showView(name) {
  Object.entries(views).forEach(([key, node]) => {
    node.classList.toggle('hidden', key !== name);
  });
}

function setSaveStatus(mode, text) {
  els.saveStatus.className = 'save-pill';
  if (mode === 'saving') els.saveStatus.classList.add('is-saving');
  if (mode === 'error') els.saveStatus.classList.add('is-error');
  els.saveStatus.textContent = text;
}

function getTokenFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return (params.get('p') || '').trim();
}

function renderMissing(customMsg) {
  if (customMsg) {
    els.missingMsg.textContent = customMsg;
  }

  const remembered = localStorage.getItem(LAST_TOKEN_KEY);
  if (remembered && remembered !== currentToken) {
    els.recoverBox.classList.remove('hidden');
    els.btnRecover.onclick = () => {
      window.location.search = `?p=${encodeURIComponent(remembered)}`;
    };
  }

  if (!db.isCloudMode()) {
    els.demoQuickLinks.classList.remove('hidden');
    els.demoPlayerButtons.innerHTML = '';
    for (let i = 1; i <= 10; i += 1) {
      const pad = String(i).padStart(2, '0');
      const a = document.createElement('a');
      a.className = 'btn btn-ghost btn-sm';
      a.href = `?p=demo-${pad}-nadal`;
      a.textContent = `QR Convidat #${i}`;
      els.demoPlayerButtons.appendChild(a);
    }
  }

  showView('missing');
}

function renderRules(state) {
  els.rulesSeat.textContent = String(state.player.seat_number);
  els.aliasInput.value = state.player.alias || '';
  els.rulesError.classList.add('hidden');
  showView('rules');
}

function renderMissions(state) {
  const { player, assignments, global } = state;
  els.playerSeat.textContent = String(player.seat_number);
  els.playerAlias.textContent = player.alias || `Convidat #${player.seat_number}`;

  // Progrés personal
  const totalPersonal = assignments.length || 3;
  if (els.playerMissionsSub) {
    els.playerMissionsSub.textContent = `Les teves ${totalPersonal} missions secretes`;
  }
  const donePersonal = assignments.filter((a) => a.completed).length;
  const pctPersonal = Math.round((donePersonal / Math.max(1, totalPersonal)) * 100);
  els.personalLabel.textContent = `${donePersonal} / ${totalPersonal} completades`;
  els.personalFill.style.width = `${pctPersonal}%`;

  // Progrés global del sopar
  const target = global.target_percent ?? 95;
  const groupPct = Number(global.percent) || 0;
  els.groupLabel.textContent = `${groupPct}% (${global.completed}/${global.total} · Meta: ${target}%)`;
  els.groupFill.style.width = `${Math.min(100, groupPct)}%`;
  els.groupMarker.style.left = `${Math.min(100, target)}%`;

  // Sorpresa final >= 95%
  if (global.unlocked) {
    els.surpriseText.textContent = global.surprise_text || CONFIG.DEFAULT_SURPRISE_TEXT;
    els.surpriseBanner.classList.remove('hidden');
  } else {
    els.surpriseBanner.classList.add('hidden');
  }

  // Tarjetes de missió
  els.missionsList.innerHTML = '';
  if (assignments.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'alert alert-warn';
    empty.textContent = "Encara no s'han repartit les missions. Avisa l'organitzador!";
    els.missionsList.appendChild(empty);
  } else {
    assignments.forEach((item, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mission-card${item.completed ? ' is-done' : ''}`;
      btn.setAttribute('aria-pressed', String(Boolean(item.completed)));

      const check = document.createElement('span');
      check.className = 'mission-check';
      check.textContent = item.completed ? '✓' : '';

      const body = document.createElement('div');
      body.className = 'mission-body';

      const tag = document.createElement('div');
      tag.className = 'mission-tag';
      tag.textContent = item.completed
        ? `Missió ${idx + 1} · Aconseguida!`
        : `Missió secreta ${idx + 1}`;

      const title = document.createElement('div');
      title.className = 'mission-title';
      title.textContent = item.mission_text;

      body.appendChild(tag);
      body.appendChild(title);
      btn.appendChild(check);
      btn.appendChild(body);

      btn.addEventListener('click', () => handleToggle(item));
      els.missionsList.appendChild(btn);
    });
  }

  showView('missions');
}

async function handleToggle(item) {
  if (isToggling || !currentState) return;
  isToggling = true;
  els.playerError.classList.add('hidden');

  const nextCompleted = !item.completed;
  // Actualització optimista immediata per tacte instantani
  item.completed = nextCompleted;
  renderMissions(currentState);
  setSaveStatus('saving', '⏳ Desant...');

  try {
    const updated = await db.toggleAssignment(currentToken, item.id, nextCompleted);
    if (updated && updated.found) {
      currentState = updated;
      renderMissions(currentState);
      setSaveStatus('ok', '✓ Desat al núvol');
    }
  } catch (err) {
    // Revertim si hi ha error de xarxa
    item.completed = !nextCompleted;
    renderMissions(currentState);
    setSaveStatus('error', '⚠ Error en desar');
    els.playerError.textContent = `No s'ha pogut guardar el canvi. Revisa la connexió i torna-ho a provar. (${err.message})`;
    els.playerError.classList.remove('hidden');
  } finally {
    isToggling = false;
  }
}

async function refreshState({ silent = false } = {}) {
  if (!currentToken) return;
  try {
    const data = await db.getPlayerState(currentToken);
    if (!data || !data.found) {
      if (!silent) {
        renderMissing('Aquest codi QR no és vàlid o ha estat renovat. Demana el nou QR a l’organitzador.');
      }
      return;
    }

    currentState = data;
    localStorage.setItem(LAST_TOKEN_KEY, currentToken);

    if (!data.player.accepted_rules || !data.player.alias) {
      if (!silent) renderRules(data);
    } else {
      renderMissions(data);
    }
  } catch (err) {
    if (!silent) {
      renderMissing(`Error carregant les dades: ${err.message}`);
    }
  }
}

els.rulesForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const alias = els.aliasInput.value.trim();
  if (!alias) {
    els.rulesError.textContent = 'Escriu el teu nom o àlies abans de continuar.';
    els.rulesError.classList.remove('hidden');
    return;
  }

  els.btnStart.disabled = true;
  els.rulesError.classList.add('hidden');
  try {
    const updated = await db.setPlayerAlias(currentToken, alias, true);
    if (!updated || !updated.found) {
      throw new Error('No s’ha trobat el comensal.');
    }
    currentState = updated;
    renderMissions(currentState);
    setSaveStatus('ok', '✓ Desat al núvol');
  } catch (err) {
    els.rulesError.textContent = `Error guardant el nom: ${err.message}`;
    els.rulesError.classList.remove('hidden');
  } finally {
    els.btnStart.disabled = false;
  }
});

els.btnShowRules.addEventListener('click', () => {
  if (currentState) renderRules(currentState);
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && currentToken && !isToggling) {
    refreshState({ silent: true });
  }
});

async function init() {
  currentToken = getTokenFromUrl();
  if (!currentToken) {
    renderMissing();
    return;
  }

  await refreshState();

  pollTimer = setInterval(() => {
    if (document.visibilityState === 'visible' && !isToggling && views.missions && !views.missions.classList.contains('hidden')) {
      refreshState({ silent: true });
    }
  }, CONFIG.POLL_INTERVAL_MS);
}

init();
