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
        .setName('unban')
        .setDescription('Quita el baneo de un usuario usando su ID.')
        .addStringOption((option) => option
            .setName('id')
            .setDescription('ID de Discord del usuario baneado.')
            .setRequired(true)
            .setMinLength(17)
            .setMaxLength(20))
        .addStringOption((option) => option
            .setName('razon')
            .setDescription('Razón para quitar el baneo.')
            .setRequired(true)
            .setMaxLength(1000)),

    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        if (!interaction.inGuild()) return interaction.editReply({ content: '❌ Este comando solo puede usarse dentro del servidor.' });
        if (!interaction.member.roles.cache.some((r) => ROLES_AUTORIZADOS.includes(r.id))) return interaction.editReply({ content: '❌ No tienes autorización para quitar baneos.' });

        const userId = interaction.options.getString('id', true).trim();
        const razon = interaction.options.getString('razon', true).trim();
        if (!/^\d{17,20}$/.test(userId)) return interaction.editReply({ content: '❌ El ID de Discord no es válido.' });

        const banInfo = await interaction.guild.bans.fetch(userId).catch(() => null);
        if (!banInfo) return interaction.editReply({ content: '❌ Ese usuario no está baneado o el ID no existe en la lista de baneos.' });

        try {
            await interaction.guild.members.unban(userId, razon.slice(0, 512));
        } catch (error) {
            console.error('[UNBAN] No se pudo quitar el baneo:', error);
            return interaction.editReply({ content: '❌ Discord rechazó el unban. Revisa que el bot tenga permiso **Banear miembros**.' });
        }

        const usuario = banInfo.user;
        const canal = await interaction.client.channels.fetch(CANAL_MODERACION).catch(() => null);
        if (canal?.isTextBased?.()) {
            const embed = new EmbedBuilder()
                .setColor(0x2ECC71)
                .setAuthor({ name: '「ME:RP」Medellín RP︱ER:LC • Moderación' })
                .setTitle(`${EMOJI_ADMIN} USUARIO DESBANEADO`)
                .setDescription(`${EMOJI_MUNDO} ${usuario} ya puede volver a ingresar al servidor.`)
                .addFields(
                    { name: `${EMOJI_ADMIN} Usuario`, value: `${usuario.tag}\n\`${usuario.id}\``, inline: true },
                    { name: `${EMOJI_NOTA} Razón`, value: razon, inline: false },
                    { name: `${EMOJI_ADMIN} Moderador`, value: `${interaction.user}`, inline: true },
                )
                .setThumbnail(usuario.displayAvatarURL({ extension: 'png', size: 256 }))
                .setFooter({ text: 'Registro de moderación • Baneo retirado' })
                .setTimestamp();
            await canal.send({ embeds: [embed] }).catch((error) => console.error('[UNBAN] Registro:', error));
        }

        return interaction.editReply({ content: `✅ **${usuario.tag}** fue desbaneado correctamente.\n**Razón:** ${razon}` });
    },
};
