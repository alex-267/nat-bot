const { Events, MessageFlags } = require('discord.js');

module.exports = {
  name: Events.InteractionCreate,
  once: false,
  async execute(interaction) {
    try {
      // 1. Commandes slash (/ping, /secretsanta...)
      if (interaction.isChatInputCommand()) {
        const command = interaction.client.commands.get(interaction.commandName);
        if (!command) return;
        await command.execute(interaction);
        return;
      }

      // 2. Boutons, menus et modals du Secret Santa (préfixés par "ss:")
      if (
        (interaction.isButton() ||
          interaction.isAnySelectMenu() ||
          interaction.isModalSubmit()) &&
        interaction.customId.startsWith('ss:')
      ) {
        const santaCommand = interaction.client.commands.get('secretsanta');
        if (santaCommand?.handleComponent) {
          await santaCommand.handleComponent(interaction);
        }
      }
    } catch (error) {
      console.error(error);
      const replyOptions = {
        content: 'Une erreur est survenue lors du traitement de cette action.',
        flags: MessageFlags.Ephemeral,
      };

      if (interaction.replied || interaction.deferred) {
        await interaction.followUp(replyOptions);
      } else {
        await interaction.reply(replyOptions);
      }
    }
  },
};