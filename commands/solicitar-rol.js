const {
    SlashCommandBuilder,
    EmbedBuilder,
    PermissionFlagsBits,
    MessageFlags,
} = require('discord.js');

const CANAL_SOLICITUDES = '1575239398713467091';
const ROL_AUTORIZADO = '1510018366964891829';
const EMOJI_ADMIN = '<a:1334651531206856755:1548832195400040488>';
const EMOJI_MUNDO = '<:1544325897564200970:1548836183168000101>';
const EMOJI_NOTA = '<:1520299804050198628:1549034399905882172>';

module.exports = {
    data: new SlashCommandBuilder()
        .setName('solicitar')
        .setDescription('Gestiona solicitudes administrativas del servidor.')
        .addSubcommand((subcommand) => subcommand
            .setName('rol')
            .setDescription('Solicita agregar o remover un rol.')
            .addRoleOption((option) => option
                .setName('rol')
                .setDescription('Rol que deseas solicitar.')
                .setRequired(true))
            .addStringOption((option) => option
                .setName('accion')
                .setDescription('Acción que deseas solicitar.')
                .setRequired(true)
                .addChoices(
                    { name: 'Agregar rol', value: 'agregar' },
                    { name: 'Remover rol', value: 'remover' },
                ))
            .addAttachmentOption((option) => option
                .setName('pruebas')
                .setDescription('Prueba de la solicitud.')
                .setRequired(true))),

    async execute(interaction) {
        if (interaction.options.getSubcommand() !== 'rol') return;

        const rol = interaction.options.getRole('rol', true);
        const accion = interaction.options.getString('accion', true);
        const prueba = interaction.options.getAttachment('pruebas', true);
        const canal = await interaction.client.channels.fetch(CANAL_SOLICITUDES).catch(() => null);

        if (!canal?.isTextBased?.()) {
            return interaction.reply({ content: '❌ No se encontró el canal de solicitudes.', flags: MessageFlags.Ephemeral });
        }

        const verbo = accion === 'agregar' ? 'agregar' : 'remover';
        const embed = new EmbedBuilder()
            .setColor(0xF1C40F)
            .setAuthor({ name: '「ME:RP」Medellín RP︱ER:LC • Solicitudes administrativas' })
            .setTitle(`${EMOJI_ADMIN} SOLICITUD DE ${accion.toUpperCase()} ROL`)
            .setDescription(
                `${EMOJI_MUNDO} **Usuario solicitante:** ${interaction.user}\n` +
                `${EMOJI_NOTA} **Solicitud:** ${verbo} el rol ${rol}\n\n` +
                'Revisa la prueba y selecciona una acción administrativa.',
            )
            .addFields(
                { name: `${EMOJI_ADMIN} Usuario`, value: `${interaction.user} (\`${interaction.user.id}\`)`, inline: false },
                { name: `${EMOJI_MUNDO} Rol solicitado`, value: `${rol} (\`${rol.id}\`)`, inline: true },
                { name: `${EMOJI_NOTA} Acción`, value: `**${accion.toUpperCase()}**`, inline: true },
            )
            .setImage(prueba.url)
            .setFooter({ text: 'Pendiente de revisión por el equipo autorizado' })
            .setTimestamp();

        const solicitud = await canal.send({
            content: `${EMOJI_ADMIN} Nueva solicitud de ${interaction.user}: <@&${ROL_AUTORIZADO}>`,
            embeds: [embed],
            components: [crearBotones(interaction.user.id, rol.id, accion)],
            allowedMentions: { roles: [ROL_AUTORIZADO], users: [interaction.user.id] },
        }).catch((error) => {
            console.error('[SOLICITAR ROL] No se pudo enviar la solicitud:', error);
            return null;
        });

        if (!solicitud) return interaction.reply({ content: '❌ No se pudo enviar tu solicitud.', flags: MessageFlags.Ephemeral });
        return interaction.reply({ content: `✅ Tu solicitud para **${verbo}** el rol ${rol} fue enviada para revisión.`, flags: MessageFlags.Ephemeral });
    },
};

function crearBotones(userId, roleId, accion) {
    const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
    return new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(`solicitud_rol_aceptar_${userId}_${roleId}_${accion}`)
            .setLabel('ACEPTAR')
            .setEmoji('✅')
            .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
            .setCustomId(`solicitud_rol_denegar_${userId}_${roleId}_${accion}`)
            .setLabel('DENEGAR')
            .setEmoji('❌')
            .setStyle(ButtonStyle.Danger),
    );
}

module.exports.crearBotones = crearBotones;
