const {
    SlashCommandBuilder,
    EmbedBuilder,
    MessageFlags,
} = require('discord.js');

const CANAL_MODERACION = '1576771860454965428';
const ROLES_AUTORIZADOS = ['1561032119013351437','1561032120015528077'];
const EMOJI_ADMIN = '<a:1334651531206856755:1548832195400040488>';
const EMOJI_MUNDO = '<:1544325897564200970:1548836183168000101>';
const EMOJI_NOTA = '<:1520299804050198628:1549034399905882172>';

module.exports = {
    data: new SlashCommandBuilder()
        .setName('ban')
        .setDescription('Banea a un usuario del servidor.')
        .addUserOption((option) => option
            .setName('user')
            .setDescription('Usuario que será baneado.')
            .setRequired(true))
        .addStringOption((option) => option
            .setName('razon')
            .setDescription('Razón del baneo.')
            .setRequired(true)
            .setMaxLength(1000)),

    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        if (!interaction.inGuild()) return interaction.editReply({ content: '❌ Este comando solo puede usarse dentro del servidor.' });
        if (!interaction.member.roles.cache.some((r) => ROLES_AUTORIZADOS.includes(r.id))) return interaction.editReply({ content: '❌ No tienes autorización para banear usuarios.' });

        const usuario = interaction.options.getUser('user', true);
        const razon = interaction.options.getString('razon', true).trim();
        const miembro = await interaction.guild.members.fetch(usuario.id).catch(() => null);

        if (miembro && !miembro.bannable) {
            return interaction.editReply({ content: '❌ No puedo banear a ese usuario. Revisa la jerarquía de roles y los permisos del bot.' });
        }

        try {
            await interaction.guild.members.ban(usuario.id, {
                deleteMessageSeconds: 0,
                reason: razon.slice(0, 512),
            });
        } catch (error) {
            console.error('[BAN] No se pudo banear al usuario:', error);
            return interaction.editReply({ content: '❌ Discord rechazó el baneo. Revisa que el bot tenga permiso **Banear miembros**.' });
        }

        const canal = await interaction.client.channels.fetch(CANAL_MODERACION).catch(() => null);
        if (canal?.isTextBased?.()) {
            const embed = new EmbedBuilder()
                .setColor(0x992D22)
                .setAuthor({ name: '「ME:RP」Medellín RP︱ER:LC • Moderación' })
                .setTitle(`${EMOJI_ADMIN} USUARIO BANEADO`)
                .setDescription(`${EMOJI_MUNDO} ${usuario} fue expulsado permanentemente del servidor.`)
                .addFields(
                    { name: `${EMOJI_ADMIN} Usuario`, value: `${usuario.tag}\n\`${usuario.id}\``, inline: true },
                    { name: `${EMOJI_NOTA} Razón`, value: razon, inline: false },
                    { name: `${EMOJI_ADMIN} Moderador`, value: `${interaction.user}`, inline: true },
                )
                .setThumbnail(usuario.displayAvatarURL({ extension: 'png', size: 256 }))
                .setFooter({ text: 'Registro de moderación • Baneo aplicado' })
                .setTimestamp();
            await canal.send({ embeds: [embed] }).catch((error) => console.error('[BAN] Registro:', error));
        }

        return interaction.editReply({ content: `✅ **${usuario.tag}** fue baneado correctamente.\n**Razón:** ${razon}` });
    },
};
