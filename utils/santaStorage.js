const fs = require('node:fs');
const path = require('node:path');

const dataDir = path.join(__dirname, '..', 'data');
const filePath = path.join(dataDir, 'secretsanta.json');

function readStore() {
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir);
  if (!fs.existsSync(filePath)) {
    const initial = { events: {} };
    fs.writeFileSync(filePath, JSON.stringify(initial, null, 2));
    return initial;
  }

  const content = fs.readFileSync(filePath, 'utf-8').trim();
  if (!content) {
    const initial = { events: {} };
    fs.writeFileSync(filePath, JSON.stringify(initial, null, 2));
    return initial;
  }

  const parsed = JSON.parse(content);
  if (!parsed.events || typeof parsed.events !== 'object') {
    parsed.events = {};
  }
  return parsed;
}

function writeStore(store) {
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir);
  fs.writeFileSync(filePath, JSON.stringify(store, null, 2));
}

function createEvent({ name, deadline, creatorId, guildId }) {
  const store = readStore();
  const id = Date.now().toString(36);
  store.events[id] = {
    id,
    name,
    deadline: deadline || 'Non précisée',
    creatorId,
    guildId,
    status: 'draft',
    participants: [],
    bans: [],
    encryptedDraw: null,
  };
  writeStore(store);
  return store.events[id];
}

function getEvent(id) {
  return readStore().events[id] || null;
}

function getGuildEvents(guildId) {
  const store = readStore();
  return Object.values(store.events || {}).filter((e) => e.guildId === guildId);
}

function updateEvent(event) {
  const store = readStore();
  store.events[event.id] = event;
  writeStore(store);
  return event;
}

function deleteEvent(id) {
  const store = readStore();
  if (!store.events[id]) return false;
  delete store.events[id];
  writeStore(store);
  return true;
}

module.exports = {
  createEvent,
  getEvent,
  getGuildEvents,
  updateEvent,
  deleteEvent,
};