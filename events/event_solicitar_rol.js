const {
    Events,
    EmbedBuilder,
    MessageFlags,
} = require('discord.js');

const ROL_AUTORIZADO = '1561032119013351437';
const EMOJI_ADMIN = '<a:1334651531206856755:1548832195400040488>';
const EMOJI_MUNDO = '<:1544325897564200970:1548836183168000101>';
const EMOJI_NOTA = '<:1520299804050198628:1549034399905882172>';

module.exports = {
    name: Events.InteractionCreate,

    async execute(interaction) {
        if (!interaction.isButton() || !interaction.customId.startsWith('solicitud_rol_')) return;

        if (!interaction.member?.roles.cache.has(ROL_AUTORIZADO)) {
            return interaction.reply({
                content: '❌ Solo el rol autorizado puede aceptar o denegar solicitudes de roles.',
                flags: MessageFlags.Ephemeral,
            });
        }

        const partes = interaction.customId.split('_');
        // solicitud_rol_aceptar|denegar_usuarioId_roleId_agregar|remover
        const decision = partes[2];
        const userId = partes[3];
        const roleId = partes[4];
        const accion = partes[5];

        await interaction.deferUpdate().catch(() => {});

        const miembro = await interaction.guild.members.fetch(userId).catch(() => null);
        const rol = await interaction.guild.roles.fetch(roleId).catch(() => null);
        const usuario = await interaction.client.users.fetch(userId).catch(() => null);
        const accionTexto = accion === 'agregar' ? 'agregar' : 'remover';
        const aceptada = decision === 'aceptar';

        if (aceptada && (!miembro || !rol || rol.managed || roleId === interaction.guild.id)) {
            return interaction.editReply({
                content: '❌ No se pudo completar la solicitud: el usuario o el rol ya no existe, o el rol es administrado/no modificable.',
                embeds: interaction.message.embeds,
                components: [],
            }).catch(() => {});
        }

        if (aceptada) {
            try {
                if (accion === 'agregar') await miembro.roles.add(rol, `Solicitud aceptada por ${interaction.user.tag}`);
                else await miembro.roles.remove(rol, `Solicitud aceptada por ${interaction.user.tag}`);
            } catch (error) {
                console.error('[SOLICITAR ROL] No se pudo modificar el rol:', error);
                return interaction.editReply({
                    content: '❌ No se pudo modificar el rol. Revisa que el rol del bot esté por encima del rol solicitado.',
                    embeds: interaction.message.embeds,
                    components: [],
                }).catch(() => {});
            }
        }

        const embedOriginal = interaction.message.embeds[0];
        const embed = embedOriginal
            ? EmbedBuilder.from(embedOriginal)
            : new EmbedBuilder();
        embed
            .setColor(aceptada ? 0x2ECC71 : 0xE74C3C)
            .setTitle(`${aceptada ? '✅' : '❌'} SOLICITUD DE ROL ${aceptada ? 'ACEPTADA' : 'DENEGADA'}`)
            .setDescription(
                `${aceptada ? '✅' : '❌'} <@${userId}>, tu solicitud para **${accionTexto}** el rol <@&${roleId}> fue **${aceptada ? 'ACEPTADA' : 'DENEGADA'}**.\n\n` +
                `${EMOJI_ADMIN} Gestionada por: ${interaction.user}\n${EMOJI_MUNDO} Estado final: **${aceptada ? 'Aprobada y aplicada' : 'Rechazada'}**`,
            )
            .setFooter({ text: `「ME:RP」Medellín RP︱ER:LC • ${aceptada ? 'Solicitud aprobada' : 'Solicitud denegada'}` })
            .setTimestamp();

        await interaction.editReply({
            content: `${aceptada ? '✅' : '❌'} <@${userId}> tu solicitud de ${accionTexto} el rol fue ${aceptada ? 'aceptada' : 'denegada'}.`,
            embeds: [embed],
            components: [],
            allowedMentions: { users: [userId] },
        }).catch(() => {});

        if (usuario) {
            await usuario.send({
                content: `${aceptada ? '✅' : '❌'} Tu solicitud para **${accionTexto}** el rol <@&${roleId}> fue **${aceptada ? 'aceptada' : 'denegada'}** por ${interaction.user}.`,
                allowedMentions: { roles: [roleId], users: [interaction.user.id] },
            }).catch(() => {});
        }
    },
};
