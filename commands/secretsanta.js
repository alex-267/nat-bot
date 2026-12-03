const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  UserSelectMenuBuilder,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
} = require('discord.js');

const storage = require('../utils/santaStorage');
const { drawSecretSanta } = require('../utils/draw');
const { encrypt, decrypt } = require('../utils/crypto');

// Construit l'embed et les boutons du panneau de configuration
function buildPanel(event) {
  const participantsList =
    event.participants.length > 0
      ? event.participants.map((p, i) => `${i + 1}. <@${p.id}> — **${p.nickname}**`).join('\n')
      : '*Aucun participant ajouté (minimum 3 requis)*';

  const bansList =
    event.bans.length > 0
      ? event.bans.map((b) => `• <@${b.from}> 🚫 <@${b.to}>`).join('\n')
      : '*Aucune exclusion*';

  const embed = new EmbedBuilder()
    .setColor(0xd92b2b)
    .setTitle(`🎅 Configuration : ${event.name}`)
    .addFields(
      { name: '📅 Date limite', value: event.deadline, inline: true },
      { name: '👥 Participants', value: `${event.participants.length}`, inline: true },
      { name: 'Liste des inscrits', value: participantsList },
      { name: 'Exclusions (Bans)', value: bansList }
    )
    .setFooter({ text: `ID événement : ${event.id} • Visible uniquement par toi` });

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`ss:add_user:${event.id}`)
      .setLabel('Ajouter participant')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`ss:rem_user:${event.id}`)
      .setLabel('Retirer participant')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(event.participants.length === 0),
    new ButtonBuilder()
      .setCustomId(`ss:add_ban:${event.id}`)
      .setLabel('Ajouter un ban')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(event.participants.length < 2)
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`ss:draw:${event.id}`)
      .setLabel('🎲 Lancer le tirage et envoyer les MP')
      .setStyle(ButtonStyle.Success)
      .setDisabled(event.participants.length < 3),
    new ButtonBuilder()
      .setCustomId(`ss:cancel:${event.id}`)
      .setLabel('Annuler')
      .setStyle(ButtonStyle.Danger)
  );

  return { content: '', embeds: [embed], components: [row1, row2] };
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('secretsanta')
    .setDescription('Gérer un événement Secret Santa')
    .addSubcommand((sub) =>
      sub
        .setName('creer')
        .setDescription('Créer et configurer un nouveau Secret Santa')
        .addStringOption((opt) =>
          opt.setName('nom').setDescription("Nom de l'événement").setRequired(true)
        )
        .addStringOption((opt) =>
          opt
            .setName('date_limite')
            .setDescription('Date limite pour offrir le cadeau (ex: 24 décembre)')
            .setRequired(false)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName('rappel')
        .setDescription('Recevoir à nouveau en MP la personne que tu dois gâter')
        .addStringOption((opt) =>
          opt.setName('nom').setDescription("Nom de l'événement (optionnel)").setRequired(false)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName('supprimer')
        .setDescription('Supprimer un événement Secret Santa')
        .addStringOption((opt) =>
          opt.setName('nom').setDescription("Nom exact de l'événement").setRequired(true)
        )
    ),

  async execute(interaction) {
    const subcommand = interaction.options.getSubcommand();

    // --- /secretsanta creer ---
    if (subcommand === 'creer') {
      const name = interaction.options.getString('nom');
      const deadline = interaction.options.getString('date_limite');

      const event = storage.createEvent({
        name,
        deadline,
        creatorId: interaction.user.id,
        guildId: interaction.guildId,
      });

      await interaction.reply({
        ...buildPanel(event),
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    // --- /secretsanta rappel ---
    if (subcommand === 'rappel') {
      const searchName = interaction.options.getString('nom')?.toLowerCase();
      const guildEvents = storage
        .getGuildEvents(interaction.guildId)
        .filter((e) => e.status === 'drawn');

      const targetEvent = guildEvents.find(
        (e) =>
          (!searchName || e.name.toLowerCase() === searchName) &&
          e.participants.some((p) => p.id === interaction.user.id)
      );

      if (!targetEvent) {
        await interaction.reply({
          content: 'Aucun Secret Santa tiré au sort trouvé avec ton profil sur ce serveur.',
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      const drawMap = JSON.parse(decrypt(targetEvent.encryptedDraw));
      const receiverId = drawMap[interaction.user.id];
      const receiver = targetEvent.participants.find((p) => p.id === receiverId);

      try {
        await interaction.user.send(
          `🎅 **Rappel — ${targetEvent.name}**\nTu dois offrir un cadeau à **${receiver.nickname}** (<@${receiver.id}>).\n📅 **Date limite :** ${targetEvent.deadline}`
        );
        await interaction.reply({
          content: 'Je viens de te renvoyer ton tirage en message privé !',
          flags: MessageFlags.Ephemeral,
        });
      } catch {
        await interaction.reply({
          content:
            'Impossible de t’envoyer un MP. Active les messages privés des membres du serveur dans tes paramètres Discord puis réessaie.',
          flags: MessageFlags.Ephemeral,
        });
      }
      return;
    }

    // --- /secretsanta supprimer ---
    if (subcommand === 'supprimer') {
      const name = interaction.options.getString('nom').toLowerCase();
      const event = storage
        .getGuildEvents(interaction.guildId)
        .find((e) => e.name.toLowerCase() === name && e.creatorId === interaction.user.id);

      if (!event) {
        await interaction.reply({
          content: 'Événement introuvable (ou tu n’en es pas le créateur).',
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      storage.deleteEvent(event.id);
      await interaction.reply({
        content: `L'événement **${event.name}** a bien été supprimé.`,
        flags: MessageFlags.Ephemeral,
      });
    }
  },

  // Gestion des boutons, menus et modals
  async handleComponent(interaction) {
    const [, action, eventId, extra] = interaction.customId.split(':');
    const event = storage.getEvent(eventId);

    if (!event) {
      return interaction.update({
        content: 'Cet événement n’existe plus.',
        embeds: [],
        components: [],
      });
    }

    if (interaction.user.id !== event.creatorId) {
      return interaction.reply({
        content: 'Seul le créateur de cet événement peut le modifier.',
        flags: MessageFlags.Ephemeral,
      });
    }

    // Retour au panneau principal
    if (action === 'back') {
      return interaction.update(buildPanel(event));
    }

    // Annuler et supprimer le brouillon
    if (action === 'cancel') {
      storage.deleteEvent(event.id);
      return interaction.update({
        content: `❌ Création de **${event.name}** annulée.`,
        embeds: [],
        components: [],
      });
    }

    // 1. Afficher le menu de sélection d'un membre
    if (action === 'add_user') {
      const row = new ActionRowBuilder().addComponents(
        new UserSelectMenuBuilder()
          .setCustomId(`ss:sel_user:${event.id}`)
          .setPlaceholder('Sélectionne un membre du serveur')
      );
      const backRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`ss:back:${event.id}`)
          .setLabel('Retour')
          .setStyle(ButtonStyle.Secondary)
      );

      return interaction.update({
        content: 'Choisis le participant à ajouter :',
        embeds: [],
        components: [row, backRow],
      });
    }

    // 2. Ouvrir le modal pour saisir son surnom
    if (action === 'sel_user') {
      const targetUserId = interaction.values[0];
      const member = await interaction.guild.members.fetch(targetUserId).catch(() => null);

      const modal = new ModalBuilder()
        .setCustomId(`ss:mod_nick:${event.id}:${targetUserId}`)
        .setTitle('Définir le surnom du participant');

      const nickInput = new TextInputBuilder()
        .setCustomId('nickname')
        .setLabel('Surnom affiché lors du tirage')
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setMaxLength(40);

      if (member) {
        nickInput.setValue(member.displayName);
      }

      modal.addComponents(new ActionRowBuilder().addComponents(nickInput));
      return interaction.showModal(modal);
    }

    // 3. Enregistrer le participant + surnom après validation du modal
    if (action === 'mod_nick') {
      const targetUserId = extra;
      const nickname = interaction.fields.getTextInputValue('nickname').trim();

      const existing = event.participants.find((p) => p.id === targetUserId);
      if (existing) {
        existing.nickname = nickname;
      } else {
        event.participants.push({ id: targetUserId, nickname });
      }

      storage.updateEvent(event);
      return interaction.update(buildPanel(event));
    }

    // 4. Retirer un participant
    if (action === 'rem_user') {
      const options = event.participants.map((p) => ({
        label: p.nickname,
        description: `ID: ${p.id}`,
        value: p.id,
      }));

      const row = new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`ss:do_rem:${event.id}`)
          .setPlaceholder('Choisis le participant à retirer')
          .addOptions(options)
      );
      const backRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`ss:back:${event.id}`)
          .setLabel('Retour')
          .setStyle(ButtonStyle.Secondary)
      );

      return interaction.update({
        content: 'Qui veux-tu retirer de la liste ?',
        embeds: [],
        components: [row, backRow],
      });
    }

    if (action === 'do_rem') {
      const removedId = interaction.values[0];
      event.participants = event.participants.filter((p) => p.id !== removedId);
      event.bans = event.bans.filter((b) => b.from !== removedId && b.to !== removedId);
      storage.updateEvent(event);
      return interaction.update(buildPanel(event));
    }

    // 5. Étape 1 du Ban : choisir qui a la restriction
    if (action === 'add_ban') {
      const options = event.participants.map((p) => ({
        label: p.nickname,
        value: p.id,
      }));

      const row = new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`ss:ban_from:${event.id}`)
          .setPlaceholder('Ce participant...')
          .addOptions(options)
      );
      const backRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`ss:back:${event.id}`)
          .setLabel('Retour')
          .setStyle(ButtonStyle.Secondary)
      );

      return interaction.update({
        content: '**Étape 1/2 :** Choisis le participant concerné par la restriction :',
        embeds: [],
        components: [row, backRow],
      });
    }

    // 6. Étape 2 du Ban : choisir qui il ne doit pas tirer
    if (action === 'ban_from') {
      const fromId = interaction.values[0];
      const options = event.participants
        .filter((p) => p.id !== fromId)
        .map((p) => ({
          label: p.nickname,
          value: p.id,
        }));

      const row = new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`ss:ban_to:${event.id}:${fromId}`)
          .setPlaceholder('...ne doit pas tomber sur :')
          .addOptions(options)
      );
      const backRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`ss:back:${event.id}`)
          .setLabel('Retour')
          .setStyle(ButtonStyle.Secondary)
      );

      return interaction.update({
        content: `**Étape 2/2 :** <@${fromId}> ne doit pas tomber sur :`,
        embeds: [],
        components: [row, backRow],
      });
    }

    if (action === 'ban_to') {
      const fromId = extra;
      const toId = interaction.values[0];

      const alreadyExists = event.bans.some((b) => b.from === fromId && b.to === toId);
      if (!alreadyExists) {
        event.bans.push({ from: fromId, to: toId });
        storage.updateEvent(event);
      }
      return interaction.update(buildPanel(event));
    }

    // 7. Lancer le tirage, chiffrer et envoyer les MP
    if (action === 'draw') {
      const assignments = drawSecretSanta(event.participants, event.bans);

      if (!assignments) {
        return interaction.reply({
          content:
            '❌ **Tirage impossible** avec les exclusions actuelles. Retire au moins un ban ou ajoute un participant.',
          flags: MessageFlags.Ephemeral,
        });
      }

      // Chiffrement immédiat avant sauvegarde
      event.encryptedDraw = encrypt(JSON.stringify(assignments));
      event.status = 'drawn';
      storage.updateEvent(event);

      await interaction.update({
        content: '⏳ Tirage effectué et chiffré ! Envoi des messages privés en cours...',
        embeds: [],
        components: [],
      });

      const failedUsers = [];

      for (const giver of event.participants) {
        const receiverId = assignments[giver.id];
        const receiver = event.participants.find((p) => p.id === receiverId);

        try {
          const discordUser = await interaction.client.users.fetch(giver.id);
          await discordUser.send(
            `🎅 **Secret Santa — ${event.name}**\nSalut **${giver.nickname}** ! Tu as tiré au sort : **${receiver.nickname}** (<@${receiver.id}>).\n📅 **Date limite :** ${event.deadline}\n\n*Garde ce secret jusqu'au jour J !*`
          );
        } catch {
          failedUsers.push(`<@${giver.id}> (${giver.nickname})`);
        }
      }

      let summary = `✅ **Le tirage pour "${event.name}" est terminé !**\nLes attributions ont été chiffrées dans la sauvegarde.`;
      if (failedUsers.length > 0) {
        summary += `\n\n⚠️ **MP fermés détectés pour :** ${failedUsers.join(', ')}.\nDemande-leur d'activer leurs MP sur ce serveur puis de taper \`/secretsanta rappel\`.`;
      }

      await interaction.editReply({ content: summary });
    }
  },
};