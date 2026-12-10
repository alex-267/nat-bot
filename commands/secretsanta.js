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

const MONTHS = [
  { label: 'Janvier', value: '0' },
  { label: 'Février', value: '1' },
  { label: 'Mars', value: '2' },
  { label: 'Avril', value: '3' },
  { label: 'Mai', value: '4' },
  { label: 'Juin', value: '5' },
  { label: 'Juillet', value: '6' },
  { label: 'Août', value: '7' },
  { label: 'Septembre', value: '8' },
  { label: 'Octobre', value: '9' },
  { label: 'Novembre', value: '10' },
  { label: 'Décembre', value: '11' },
];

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
      { name: '📅 Date limite', value: event.deadline || 'Non précisée', inline: true },
      { name: '💶 Budget', value: event.budget || 'Libre', inline: true },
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
      .setCustomId(`ss:date_month:${event.id}`)
      .setLabel('📅 Date limite')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`ss:draw:${event.id}`)
      .setLabel('🎲 Lancer le tirage')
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
      sub.setName('creer').setDescription('Ouvre le formulaire pour créer un Secret Santa')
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
    )
    .addSubcommand((sub) =>
      sub
        .setName('list')
        .setDescription('Afficher tous les événements Secret Santa du serveur')
    ),

  async execute(interaction) {
    const subcommand = interaction.options.getSubcommand();

    // --- /secretsanta creer : ouvre directement le formulaire ---
    if (subcommand === 'creer') {
      const modal = new ModalBuilder()
        .setCustomId('ss:create_modal')
        .setTitle('Nouveau Secret Santa');

      const nameInput = new TextInputBuilder()
        .setCustomId('event_name')
        .setLabel("Nom de l'événement")
        .setPlaceholder('Ex: Noël entre potes 2026')
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setMaxLength(60);

      const budgetInput = new TextInputBuilder()
        .setCustomId('event_budget')
        .setLabel('Budget conseillé (optionnel)')
        .setPlaceholder('Ex: 20 € max')
        .setStyle(TextInputStyle.Short)
        .setRequired(false)
        .setMaxLength(30);

      modal.addComponents(
        new ActionRowBuilder().addComponents(nameInput),
        new ActionRowBuilder().addComponents(budgetInput)
      );

      await interaction.showModal(modal);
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
          `🎅 **Rappel — ${targetEvent.name}**\nTu dois offrir un cadeau à **${receiver.nickname}** (<@${receiver.id}>).\n📅 **Date limite :** ${targetEvent.deadline}\n💶 **Budget :** ${targetEvent.budget || 'Libre'}`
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

    // Création de l'événement après validation du modal initial
    if (action === 'create_modal') {
      const name = interaction.fields.getTextInputValue('event_name').trim();
      const budget = interaction.fields.getTextInputValue('event_budget').trim() || 'Libre';

      const event = storage.createEvent({
        name,
        deadline: 'Non précisée',
        creatorId: interaction.user.id,
        guildId: interaction.guildId,
      });
      event.budget = budget;
      storage.updateEvent(event);

      return interaction.reply({
        ...buildPanel(event),
        flags: MessageFlags.Ephemeral,
      });
    }

    // Rouvrir le panneau d'un brouillon depuis /secretsanta list
    if (action === 'resume') {
      const targetEvent = storage.getEvent(interaction.values[0]);
      if (!targetEvent) {
        return interaction.update({
          content: 'Ce brouillon n’existe plus.',
          embeds: [],
          components: [],
        });
      }
      return interaction.update(buildPanel(targetEvent));
    }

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

    // --- SÉLECTEUR DE DATE (Mois -> Jour) ---
    if (action === 'date_month') {
      const row = new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`ss:date_pick_day:${event.id}`)
          .setPlaceholder('Choisis le mois...')
          .addOptions(MONTHS)
      );
      const backRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`ss:back:${event.id}`)
          .setLabel('Retour')
          .setStyle(ButtonStyle.Secondary)
      );

      return interaction.update({
        content: '**Étape 1/2 :** Sélectionne le mois de la date limite :',
        embeds: [],
        components: [row, backRow],
      });
    }

    if (action === 'date_pick_day') {
      const monthIndex = Number.parseInt(interaction.values[0], 10);
      const monthName = MONTHS[monthIndex].label;

      // Calcul automatique de l'année (si le mois est déjà passé, on prend l'année suivante)
      const now = new Date();
      let year = now.getFullYear();
      if (monthIndex < now.getMonth()) {
        year += 1;
      }

      const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

      const firstHalf = [];
      for (let d = 1; d <= 15; d++) {
        firstHalf.push({ label: `${d} ${monthName} ${year}`, value: `${year}-${monthIndex}-${d}` });
      }

      const secondHalf = [];
      for (let d = 16; d <= daysInMonth; d++) {
        secondHalf.push({ label: `${d} ${monthName} ${year}`, value: `${year}-${monthIndex}-${d}` });
      }

      const row1 = new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`ss:date_save:${event.id}:1`)
          .setPlaceholder(`Jours 1 à 15 (${monthName})`)
          .addOptions(firstHalf)
      );
      const row2 = new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`ss:date_save:${event.id}:2`)
          .setPlaceholder(`Jours 16 à ${daysInMonth} (${monthName})`)
          .addOptions(secondHalf)
      );
      const backRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`ss:back:${event.id}`)
          .setLabel('Retour')
          .setStyle(ButtonStyle.Secondary)
      );

      return interaction.update({
        content: `**Étape 2/2 :** Sélectionne le jour en **${monthName} ${year}** :`,
        embeds: [],
        components: [row1, row2, backRow],
      });
    }

    if (action === 'date_save') {
      const [year, monthIndex, day] = interaction.values[0].split('-').map(Number);
      // Génère un timestamp Unix à midi (heure locale) pour affichage dynamique Discord
      const timestamp = Math.floor(new Date(year, monthIndex, day, 12, 0, 0).getTime() / 1000);
      event.deadline = `<t:${timestamp}:D>`;
      storage.updateEvent(event);

      return interaction.update(buildPanel(event));
    }

    // --- AJOUT PARTICIPANT + SURNOM ---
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

    // --- RETIRER PARTICIPANT ---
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

    // --- AJOUTER UN BAN ---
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

    // --- LANCER LE TIRAGE ---
    if (action === 'draw') {
      const assignments = drawSecretSanta(event.participants, event.bans);

      if (!assignments) {
        return interaction.reply({
          content:
            '❌ **Tirage impossible** avec les exclusions actuelles. Retire au moins un ban ou ajoute un participant.',
          flags: MessageFlags.Ephemeral,
        });
      }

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
            `🎅 **Secret Santa — ${event.name}**\nSalut **${giver.nickname}** ! Tu as tiré au sort : **${receiver.nickname}** (<@${receiver.id}>).\n📅 **Date limite :** ${event.deadline}\n💶 **Budget :** ${event.budget || 'Libre'}\n\n*Garde ce secret jusqu'au jour J !*`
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

    // --- /secretsanta list ---
    if (subcommand === 'list') {
      if (!interaction.guildId) {
        await interaction.reply({
          content: 'Cette commande doit être utilisée dans un serveur Discord.',
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      const guildEvents = storage.getGuildEvents(interaction.guildId) || [];

      if (guildEvents.length === 0) {
        await interaction.reply({
          content: '📭 Aucun événement Secret Santa n’est enregistré sur ce serveur pour le moment.',
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      const embed = new EmbedBuilder()
        .setColor(0xd92b2b)
        .setTitle(`🎄 Événements Secret Santa (${guildEvents.length})`)
        .setFooter({ text: 'Les tirages restent chiffrés et confidentiels' });

      for (const ev of guildEvents) {
        const statusLabel =
          ev.status === 'drawn' ? '✅ Tirage effectué' : '🛠️ En configuration (brouillon)';

        embed.addFields({
          name: `${ev.name} — ${statusLabel}`,
          value: [
            `• **Organisateur :** <@${ev.creatorId}>`,
            `• **Participants :** ${ev.participants.length} inscrit(s)`,
            `• **Date limite :** ${ev.deadline || 'Non précisée'}`,
            `• **Budget :** ${ev.budget || 'Libre'}`,
          ].join('\n'),
        });
      }

      const components = [];

      // Permet de reprendre un brouillon si l'utilisateur en a créé
      const myDrafts = guildEvents.filter(
        (ev) => ev.status === 'draft' && ev.creatorId === interaction.user.id
      );

      if (myDrafts.length > 0) {
        const row = new ActionRowBuilder().addComponents(
          new StringSelectMenuBuilder()
            .setCustomId('ss:resume')
            .setPlaceholder('Reprendre la configuration d’un brouillon...')
            .addOptions(
              myDrafts.slice(0, 25).map((ev) => ({
                label: ev.name,
                description: `${ev.participants.length} participant(s)`,
                value: ev.id,
              }))
            )
        );
        components.push(row);
      }

      await interaction.reply({
        embeds: [embed],
        components,
        flags: MessageFlags.Ephemeral,
      });
    }
  },
};