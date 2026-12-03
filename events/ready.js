const { Events } = require('discord.js');

module.exports = {
  name: Events.ClientReady,
  once: true, // Indique au chargeur d'utiliser client.once au lieu de client.on
  execute(readyClient) {
    console.log(`Bot connecté avec succès en tant que ${readyClient.user.tag}`);
  },
};