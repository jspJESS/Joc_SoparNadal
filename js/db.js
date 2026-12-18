import { CONFIG, isSupabaseConfigured } from './config.js';
import { SEED_MISSIONS } from './missions-seed.js';
import { buildDistribution } from './distribution.js';

const DEMO_STORAGE_KEY = 'joc_sopar_nadal_demo_v1';
let supabaseClientPromise = null;

async function getSupabase() {
  if (!isSupabaseConfigured()) return null;
  if (!supabaseClientPromise) {
    supabaseClientPromise = import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm').then(
      ({ createClient }) => createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY)
    );
  }
  return supabaseClientPromise;
}

// ============================================================
// Mode Demo Local (localStorage) quan Supabase no està configurat
// ============================================================

function createInitialDemoState() {
  const players = Array.from({ length: 10 }, (_, idx) => {
    const seat = idx + 1;
    const pad = String(seat).padStart(2, '0');
    return {
      id: seat,
      seat_number: seat,
      token: `demo-${pad}-nadal`,
      alias: null,
      accepted_rules: false,
      last_seen_at: null,
    };
  });

  const missions = SEED_MISSIONS.map((m) => ({ ...m }));
  const dist = buildDistribution(players, missions);
  const assignments = dist.map((item, idx) => ({
    id: idx + 1,
    player_id: item.player_id,
    slot_index: item.slot_index,
    mission_id: item.mission_id,
    mission_text: item.mission_text,
    completed: false,
    completed_at: null,
  }));

  return {
    settings: {
      target_percent: CONFIG.DEFAULT_TARGET_PERCENT,
      surprise_text: CONFIG.DEFAULT_SURPRISE_TEXT,
      missions_per_player: 3,
      admin_pin: '2026',
    },
    missions,
    players,
    assignments,
    nextMissionId: missions.length + 1,
    nextAssignmentId: assignments.length + 1,
  };
}

function loadDemo() {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw);
    }
  } catch {
    // ignore storage parse error
  }
  const initial = createInitialDemoState();
  saveDemo(initial);
  return initial;
}

function saveDemo(state) {
  localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(state));
}

function computeDemoGlobal(state) {
  const total = state.assignments.length;
  const completed = state.assignments.filter((a) => a.completed).length;
  const percent = total > 0 ? Math.round((completed * 1000) / total) / 10 : 0;
  const target = Number(state.settings.target_percent) || 95;
  return {
    completed,
    total,
    percent,
    target_percent: target,
    unlocked: total > 0 && (completed * 100) / total >= target,
    surprise_text: state.settings.surprise_text,
  };
}

function buildDemoPlayerState(state, token) {
  const cleanToken = String(token || '').trim();
  const player = state.players.find((p) => p.token === cleanToken);
  if (!player) return { found: false };
  const assignments = state.assignments
    .filter((a) => a.player_id === player.id)
    .sort((a, b) => a.slot_index - b.slot_index);

  return {
    found: true,
    player: { ...player },
    assignments,
    global: computeDemoGlobal(state),
  };
}

function buildDemoDashboard(state) {
  return {
    settings: {
      target_percent: state.settings.target_percent,
      surprise_text: state.settings.surprise_text,
      missions_per_player: state.settings.missions_per_player || 3,
    },
    missions: [...state.missions].sort((a, b) => a.id - b.id),
    players: [...state.players]
      .sort((a, b) => a.seat_number - b.seat_number)
      .map((p) => ({
        ...p,
        assignments: state.assignments
          .filter((a) => a.player_id === p.id)
          .sort((a, b) => a.slot_index - b.slot_index),
      })),
    global: computeDemoGlobal(state),
  };
}

function assertDemoPin(state, pin) {
  if (String(pin || '') !== String(state.settings.admin_pin)) {
    throw new Error('INVALID_PIN');
  }
}

// ============================================================
// API unificada (Supabase o Demo Local)
// ============================================================

async function callRpc(fnName, params) {
  const supabase = await getSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase.rpc(fnName, params);
  if (error) {
    throw new Error(error.message || 'Error de connexió amb la base de dades');
  }
  return data;
}

export const db = {
  isCloudMode() {
    return isSupabaseConfigured();
  },

  async getPlayerState(token) {
    if (isSupabaseConfigured()) {
      return callRpc('get_player_state', { p_token: token });
    }
    const state = loadDemo();
    return buildDemoPlayerState(state, token);
  },

  async setPlayerAlias(token, alias, acceptRules = true) {
    if (isSupabaseConfigured()) {
      return callRpc('set_player_alias', {
        p_token: token,
        p_alias: alias,
        p_accept_rules: acceptRules,
      });
    }
    const state = loadDemo();
    const player = state.players.find((p) => p.token === String(token || '').trim());
    if (player) {
      const clean = String(alias || '').trim().slice(0, 40);
      if (clean) player.alias = clean;
      if (acceptRules) player.accepted_rules = true;
      player.last_seen_at = new Date().toISOString();
      saveDemo(state);
    }
    return buildDemoPlayerState(state, token);
  },

  async toggleAssignment(token, assignmentId, completed) {
    if (isSupabaseConfigured()) {
      return callRpc('toggle_assignment', {
        p_token: token,
        p_assignment_id: assignmentId,
        p_completed: completed,
      });
    }
    const state = loadDemo();
    const player = state.players.find((p) => p.token === String(token || '').trim());
    if (!player) return { found: false };
    const row = state.assignments.find((a) => a.id === assignmentId && a.player_id === player.id);
    if (row) {
      row.completed = Boolean(completed);
      row.completed_at = row.completed ? new Date().toISOString() : null;
      player.last_seen_at = new Date().toISOString();
      saveDemo(state);
    }
    return buildDemoPlayerState(state, token);
  },

  async adminVerify(pin) {
    if (isSupabaseConfigured()) {
      return callRpc('admin_verify', { p_pin: pin });
    }
    const state = loadDemo();
    return String(pin || '') === String(state.settings.admin_pin);
  },

  async adminDashboard(pin) {
    if (isSupabaseConfigured()) {
      return callRpc('admin_dashboard', { p_pin: pin });
    }
    const state = loadDemo();
    assertDemoPin(state, pin);
    return buildDemoDashboard(state);
  },

  async adminSaveMission(pin, { id = null, title, repeat_count = 0, active = true }) {
    if (isSupabaseConfigured()) {
      return callRpc('admin_save_mission', {
        p_pin: pin,
        p_id: id,
        p_title: title,
        p_repeat_count: repeat_count,
        p_active: active,
      });
    }
    const state = loadDemo();
    assertDemoPin(state, pin);
    const cleanTitle = String(title || '').trim();
    if (!cleanTitle) throw new Error('EMPTY_TITLE');
    const cleanRepeat = Math.max(0, Math.min(10, Number(repeat_count) || 0));
    if (id == null) {
      state.missions.push({
        id: state.nextMissionId++,
        title: cleanTitle,
        repeat_count: cleanRepeat,
        active: Boolean(active),
      });
    } else {
      const m = state.missions.find((item) => item.id === id);
      if (m) {
        m.title = cleanTitle;
        m.repeat_count = cleanRepeat;
        m.active = Boolean(active);
      }
      state.assignments.forEach((a) => {
        if (a.mission_id === id) a.mission_text = cleanTitle;
      });
    }
    saveDemo(state);
    return buildDemoDashboard(state);
  },

  async adminDeleteMission(pin, id) {
    if (isSupabaseConfigured()) {
      return callRpc('admin_delete_mission', { p_pin: pin, p_id: id });
    }
    const state = loadDemo();
    assertDemoPin(state, pin);
    state.missions = state.missions.filter((m) => m.id !== id);
    saveDemo(state);
    return buildDemoDashboard(state);
  },

  async adminApplyDistribution(pin, items, resetCompleted = true) {
    if (isSupabaseConfigured()) {
      return callRpc('admin_apply_distribution', {
        p_pin: pin,
        p_items: items,
        p_reset_completed: resetCompleted,
      });
    }
    const state = loadDemo();
    assertDemoPin(state, pin);
    const maxSlot = items.reduce((mx, it) => Math.max(mx, Number(it.slot_index) || 0), 3);
    state.settings.missions_per_player = Math.max(1, Math.min(10, maxSlot));
    if (resetCompleted) {
      state.assignments = items.map((item) => ({
        id: state.nextAssignmentId++,
        player_id: item.player_id,
        slot_index: item.slot_index,
        mission_id: item.mission_id,
        mission_text: item.mission_text,
        completed: false,
        completed_at: null,
      }));
    } else {
      items.forEach((item) => {
        const existing = state.assignments.find(
          (a) => a.player_id === item.player_id && a.slot_index === item.slot_index
        );
        if (existing) {
          const same = existing.mission_id === item.mission_id;
          existing.mission_id = item.mission_id;
          existing.mission_text = item.mission_text;
          if (!same) {
            existing.completed = false;
            existing.completed_at = null;
          }
        } else {
          state.assignments.push({
            id: state.nextAssignmentId++,
            player_id: item.player_id,
            slot_index: item.slot_index,
            mission_id: item.mission_id,
            mission_text: item.mission_text,
            completed: false,
            completed_at: null,
          });
        }
      });
    }
    saveDemo(state);
    return buildDemoDashboard(state);
  },

  async adminToggleAssignment(pin, assignmentId, completed) {
    if (isSupabaseConfigured()) {
      return callRpc('admin_toggle_assignment', {
        p_pin: pin,
        p_assignment_id: assignmentId,
        p_completed: completed,
      });
    }
    const state = loadDemo();
    assertDemoPin(state, pin);
    const row = state.assignments.find((a) => a.id === assignmentId);
    if (row) {
      row.completed = Boolean(completed);
      row.completed_at = row.completed ? new Date().toISOString() : null;
      saveDemo(state);
    }
    return buildDemoDashboard(state);
  },

  async adminResetProgress(pin, clearAliases = false) {
    if (isSupabaseConfigured()) {
      return callRpc('admin_reset_progress', {
        p_pin: pin,
        p_clear_aliases: clearAliases,
      });
    }
    const state = loadDemo();
    assertDemoPin(state, pin);
    state.assignments.forEach((a) => {
      a.completed = false;
      a.completed_at = null;
    });
    if (clearAliases) {
      state.players.forEach((p) => {
        p.alias = null;
        p.accepted_rules = false;
        p.last_seen_at = null;
      });
    }
    saveDemo(state);
    return buildDemoDashboard(state);
  },

  async adminUpdateSettings(
    pin,
    { target_percent, surprise_text, new_pin = null, missions_per_player = null }
  ) {
    if (isSupabaseConfigured()) {
      return callRpc('admin_update_settings', {
        p_pin: pin,
        p_target_percent: target_percent,
        p_surprise_text: surprise_text,
        p_new_pin: new_pin || null,
        p_missions_per_player: missions_per_player,
      });
    }
    const state = loadDemo();
    assertDemoPin(state, pin);
    state.settings.target_percent = Math.max(1, Math.min(100, Number(target_percent) || 95));
    if (missions_per_player != null) {
      state.settings.missions_per_player = Math.max(1, Math.min(10, Number(missions_per_player) || 3));
    }
    if (String(surprise_text || '').trim()) {
      state.settings.surprise_text = String(surprise_text).trim();
    }
    if (String(new_pin || '').trim()) {
      state.settings.admin_pin = String(new_pin).trim();
    }
    saveDemo(state);
    return buildDemoDashboard(state);
  },
};
