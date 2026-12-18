/**
 * Reparteix missions (N per comensal entre els comensals existents):
 * 1) Col·loca primer les missions actives amb repeat_count > 0 exactament aquell nombre de vegades
 *    en comensals diferents (mai dues vegades la mateixa missió al mateix comensal).
 * 2) Omple els buits restants aleatòriament amb les missions actives disponibles, equilibrant per
 *    minimitzar repeticions innecessàries i evitar duplicats dins la mateixa targeta.
 */
export function buildDistribution(players, missions, slotsPerPlayer = 3) {
  const SLOTS_PER_PLAYER = Math.max(1, Math.min(10, Number(slotsPerPlayer) || 3));
  const activeMissions = missions.filter((m) => m.active);

  if (activeMissions.length === 0) {
    throw new Error('Cal tenir com a mínim 1 missió activa per poder repartir.');
  }

  const totalSlots = players.length * SLOTS_PER_PLAYER;
  const fixedTotal = activeMissions.reduce((acc, m) => acc + Math.max(0, Number(m.repeat_count) || 0), 0);

  if (fixedTotal > totalSlots) {
    throw new Error(
      `La suma de vegades fixes (${fixedTotal}) supera el total de places (${totalSlots}). Redueix algun comptador.`
    );
  }

  for (const m of activeMissions) {
    const count = Math.max(0, Number(m.repeat_count) || 0);
    if (count > players.length) {
      throw new Error(
        `La missió "${m.title}" demana ${count} aparicions, però només hi ha ${players.length} comensals (màxim 1 per persona).`
      );
    }
  }

  // Buckets per cada comensal: array de missions assignades
  const buckets = new Map(players.map((p) => [p.id, []]));

  const shuffle = (arr) => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  // 1. Missions amb comptador fix (ordenades de més repeticions a menys per encaixar millor)
  const fixedMissions = shuffle(activeMissions)
    .filter((m) => (Number(m.repeat_count) || 0) > 0)
    .sort((a, b) => (Number(b.repeat_count) || 0) - (Number(a.repeat_count) || 0));

  for (const mission of fixedMissions) {
    const needed = Number(mission.repeat_count) || 0;
    const candidates = shuffle(players).sort(
      (a, b) => buckets.get(a.id).length - buckets.get(b.id).length
    );

    let placed = 0;
    for (const player of candidates) {
      if (placed >= needed) break;
      const list = buckets.get(player.id);
      if (list.length >= SLOTS_PER_PLAYER) continue;
      if (list.some((item) => item.id === mission.id)) continue;
      list.push(mission);
      placed += 1;
    }

    if (placed < needed) {
      throw new Error(
        `No s'ha pogut encaixar "${mission.title}" sense repetir-la al mateix comensal. Torna a intentar-ho.`
      );
    }
  }

  // 2. Omplim els buits restants aleatòriament
  const randomPool = activeMissions.filter((m) => (Number(m.repeat_count) || 0) === 0);
  const fillSource = randomPool.length > 0 ? randomPool : activeMissions;
  const usageCount = new Map(activeMissions.map((m) => [m.id, Number(m.repeat_count) || 0]));

  for (const player of shuffle(players)) {
    const list = buckets.get(player.id);
    while (list.length < SLOTS_PER_PLAYER) {
      // Preferim missions del pool que encara no tingui aquest comensal, i que hagin sortit menys cops
      let candidates = fillSource.filter((m) => !list.some((item) => item.id === m.id));
      if (candidates.length === 0) {
        candidates = activeMissions.filter((m) => !list.some((item) => item.id === m.id));
      }
      if (candidates.length === 0) {
        candidates = activeMissions;
      }

      const minUsage = Math.min(...candidates.map((m) => usageCount.get(m.id) ?? 0));
      const leastUsed = shuffle(candidates.filter((m) => (usageCount.get(m.id) ?? 0) === minUsage));
      const chosen = leastUsed[0];
      list.push(chosen);
      usageCount.set(chosen.id, (usageCount.get(chosen.id) ?? 0) + 1);
    }
  }

  // 3. Aplanem en 30 assignacions ordenades
  const items = [];
  for (const player of [...players].sort((a, b) => a.seat_number - b.seat_number)) {
    const list = shuffle(buckets.get(player.id));
    list.forEach((mission, idx) => {
      items.push({
        player_id: player.id,
        seat_number: player.seat_number,
        slot_index: idx + 1,
        mission_id: mission.id,
        mission_text: mission.title,
      });
    });
  }

  return items;
}
