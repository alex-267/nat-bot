function shuffle(array) {
  const copy = [...array];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * @param {Array<{id: string, nickname: string}>} participants
 * @param {Array<{from: string, to: string}>} bans
 * @returns {Record<string, string> | null} Map { donneurId: receveurId } ou null si impossible
 */
function drawSecretSanta(participants, bans) {
  if (participants.length < 3) return null;

  const banSet = new Set(bans.map((b) => `${b.from}->${b.to}`));
  const givers = shuffle(participants);
  const usedReceivers = new Set();
  const assignments = {};

  function backtrack(index) {
    if (index === givers.length) {
      return true;
    }

    const giver = givers[index];
    const candidates = shuffle(
      participants.filter(
        (p) =>
          p.id !== giver.id &&
          !usedReceivers.has(p.id) &&
          !banSet.has(`${giver.id}->${p.id}`)
      )
    );

    for (const candidate of candidates) {
      usedReceivers.add(candidate.id);
      assignments[giver.id] = candidate.id;

      if (backtrack(index + 1)) {
        return true;
      }

      usedReceivers.delete(candidate.id);
      delete assignments[giver.id];
    }

    return false;
  }

  return backtrack(0) ? assignments : null;
}

module.exports = { drawSecretSanta };