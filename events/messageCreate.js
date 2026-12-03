const { Events } = require('discord.js');

module.exports = {
  name: Events.MessageCreate,
  once: false,
  async execute(message) {
    if (message.author.bot) return;

    // 1. Réaction à une mention directe (fonctionne avec ou sans MessageContent)
    if (message.mentions.has(message.client.user, { ignoreEveryone: true, ignoreRoles: true })) {
      await message.reply('hello world');
      return;
    }

    // 2. Réaction à un mot précis dans le chat (nécessite MessageContent)
    if (message.content.toLowerCase() === 'salut') {
      await message.reply('Salut à toi !');
    }
  },
};