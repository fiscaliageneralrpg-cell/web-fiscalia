/**
 * @file commands/eliminar-trabajo.js
 * @description Da de baja un convenio de trabajo mediante menús desplegables estilizados.
 */

const { 
    SlashCommandBuilder, 
    EmbedBuilder, 
    ActionRowBuilder, 
    StringSelectMenuBuilder, 
    ComponentType,
    MessageFlags
} = require('discord.js');
const fs = require('fs');
const path = require('path');

const TRABAJOS_PATH = path.join(__dirname, '..', 'data', 'trabajos.json');
const LOG_CHANNEL_ID = '1576771860454965428';
const ADMIN_ROLE = '1561032119013351437';

const ASSETS = {
    LOGO: 'https://images-ext-1.discordapp.net/external/qCiajdFJYhtqMtSlgNAdxyew_aicx8akS9vNh92Gslk/%3Fq%3Dtbn%3AANd9GcRGNGdbqsun1jR_HaStAiMjCxRHj68WLGTl3-_5574erg%26s%3D10/https/encrypted-tbn0.gstatic.com/images',
    COLOR: 0x7000FF
};

function leerTrabajos() {
    try {
        if (!fs.existsSync(TRABAJOS_PATH)) return [];
        const contenido = fs.readFileSync(TRABAJOS_PATH, 'utf8');
        return contenido ? JSON.parse(contenido) : [];
    } catch { return []; }
}

function guardarTrabajos(trabajos) {
    fs.writeFileSync(TRABAJOS_PATH, JSON.stringify(trabajos, null, 4));
}

const formatCOP = (val) => new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(val);

module.exports = {
    data: new SlashCommandBuilder()
        .setName('eliminar-trabajo')
        .setDescription('Remueve de forma definitiva una plaza laboral del catálogo (Solo Staff).'),

    async execute(interaction) {
        if (!interaction.member.roles.cache.has(ADMIN_ROLE)) {
            return interaction.reply({ flags: MessageFlags.Ephemeral, content: '❌ No posees permisos para dar de baja convenios laborales.', flags: [MessageFlags.Ephemeral] });
        }

        const trabajos = leerTrabajos();
        if (trabajos.length === 0) {
            return interaction.reply({ flags: MessageFlags.Ephemeral, content: '❌ No se detectaron plazas de trabajo activas dentro del registro central.', flags: [MessageFlags.Ephemeral] });
        }

        const selectMenu = new StringSelectMenuBuilder()
            .setCustomId('select_eliminar_trabajo')
            .setPlaceholder('Seleccione el convenio a rescindir...')
            .addOptions(
                trabajos.map(t => ({
                    label: t.rolNombre,
                    description: `Salario: ${formatCOP(t.pago)} por cada ${t.tiempo} ${t.unidad}`,
                    value: t.rolId
                }))
            );

        const row = new ActionRowBuilder().addComponents(selectMenu);

        const response = await interaction.reply({ flags: MessageFlags.Ephemeral, content: '⚠️ **SISTEMA DE GESTIÓN:** Elija el convenio laboral que desea revocar permanentemente de la base de datos:',
            components: [row],
            flags: [MessageFlags.Ephemeral]
        });

        const collector = response.createMessageComponentCollector({
            componentType: ComponentType.StringSelect,
            time: 30000
        });

        collector.on('collect', async i => {
            const rolIdAEliminar = i.values[0];
            const trabajosActualizados = leerTrabajos();
            const index = trabajosActualizados.findIndex(t => t.rolId === rolIdAEliminar);

            if (index !== -1) {
                const eliminado = trabajosActualizados.splice(index, 1)[0];
                guardarTrabajos(trabajosActualizados);

                const embedExito = new EmbedBuilder()
                    .setColor(ASSETS.COLOR)
                    .setAuthor({ name: 'NEQUI MAESTRO', iconURL: ASSETS.LOGO })
                    .setTitle('🗑️ Convenio Cancelado')
                    .setDescription(`El plan de dispersión automática de nómina para el rol corporativo **${eliminado.rolNombre}** ha sido desvinculado con éxito.`)
                    .setTimestamp();

                await i.update({ content: null, embeds: [embedExito], components: [] });

                const logChannel = interaction.guild.channels.cache.get(LOG_CHANNEL_ID);
                if (logChannel) {
                    const logEmbed = new EmbedBuilder()
                        .setColor(0xE74C3C)
                        .setTitle('⚠️ Log: Convenio Disuelto')
                        .addFields(
                            { name: 'Administrador', value: `<@${interaction.user.id}>`, inline: true },
                            { name: 'Plaza Removida', value: `${eliminado.rolNombre}`, inline: true },
                            { name: 'ID del Rol', value: `\`${eliminado.rolId}\``, inline: true }
                        )
                        .setTimestamp();
                    logChannel.send({ embeds: [logEmbed] });
                }
            } else {
                await i.update({ content: '❌ Error: Este convenio laboral ya fue revocado previamente.', components: [] });
            }
        });

        collector.on('end', (collected, reason) => {
            if (reason === 'time' && collected.size === 0) {
                interaction.editReply({ content: '⏰ Sesión de administración expirada por inactividad.', components: [] }).catch(() => {});
            }
        });
    }
};