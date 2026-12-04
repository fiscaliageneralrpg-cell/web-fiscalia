const {
    SlashCommandBuilder,
    EmbedBuilder,
    ActionRowBuilder,
    StringSelectMenuBuilder,
    MessageFlags,
} = require('discord.js');
const fs = require('fs');
const path = require('path');
const ROL_TIENDA = '1561032119013351437';
const CANAL_LOGS_TIENDA = '1576771860454965428';
const EMOJI_ALERTA = '<a:1507612226654175295:1538595454034509884>';
const EMOJI_POSITIVO = '<:1507611843198451915:1538596251879219371>';
const TIENDA_PATH = path.join(__dirname, '../data/tienda.json');
function asegurarArchivo(ruta, inicial) { if (!fs.existsSync(path.dirname(ruta))) fs.mkdirSync(path.dirname(ruta), { recursive: true }); if (!fs.existsSync(ruta)) fs.writeFileSync(ruta, JSON.stringify(inicial, null, 2)); }
function leerJson(ruta, inicial) { asegurarArchivo(ruta, inicial); try { return JSON.parse(fs.readFileSync(ruta, 'utf8')); } catch { return inicial; } }
function guardarJson(ruta, valor) { asegurarArchivo(ruta, Array.isArray(valor) ? [] : {}); const tmp = `${ruta}.tmp`; fs.writeFileSync(tmp, JSON.stringify(valor, null, 2)); fs.renameSync(tmp, ruta); }
function leerItems() { const datos = leerJson(TIENDA_PATH, []); return Array.isArray(datos) ? datos : []; }
function guardarItems(items) { guardarJson(TIENDA_PATH, items); }
function dinero(valor) { return `$${Number(valor || 0).toLocaleString('es-CO')}`; }
function tienePermiso(interaction) { return interaction.inGuild() && interaction.member?.roles?.cache?.has(ROL_TIENDA); }
async function registrarLog(guild, embed) { const canal = await guild.channels.fetch(CANAL_LOGS_TIENDA).catch(() => null); if (canal?.isTextBased()) await canal.send({ embeds: [embed] }).catch(() => {}); }
function embedLog(titulo, descripcion, color) { return new EmbedBuilder().setColor(color).setTitle(titulo).setDescription(descripcion).setFooter({ text: 'Medellín Roleplay • Registro de tienda' }).setTimestamp(); }

module.exports = {
    data: new SlashCommandBuilder()
        .setName('remove')
        .setDescription('Administración de la tienda.')
        .addSubcommand(subcommand => subcommand.setName('item').setDescription('Elimina un artículo de la tienda.')),

    async execute(interaction) {
        if (!tienePermiso(interaction)) return interaction.reply({ flags: MessageFlags.Ephemeral, content: `${EMOJI_ALERTA} No tienes permiso para administrar la tienda.`, flags: MessageFlags.Ephemeral });
        const items = leerItems();
        if (!items.length) return interaction.reply({ flags: MessageFlags.Ephemeral, embeds: [new EmbedBuilder().setColor(0xf1c40f).setTitle(`${EMOJI_ALERTA} Tienda vacía`).setDescription('No hay artículos para eliminar.')], flags: MessageFlags.Ephemeral });

        const menu = new StringSelectMenuBuilder()
            .setCustomId(`remove_item_${interaction.user.id}`)
            .setPlaceholder('Selecciona el artículo que deseas eliminar')
            .addOptions(items.slice(0, 25).map(item => ({
                label: String(item.nombre).slice(0, 100),
                value: String(item.id),
                description: `${dinero(item.precio)} • Eliminar artículo`.slice(0, 100),
            })));
        const mensaje = await interaction.reply({ flags: MessageFlags.Ephemeral, embeds: [new EmbedBuilder().setColor(0xe67e22).setTitle(`${EMOJI_ALERTA} Eliminar artículo`).setDescription('Selecciona en el menú el artículo que deseas quitar de la tienda.\n\nLa selección solo estará disponible durante un minuto.')],
            components: [new ActionRowBuilder().addComponents(menu)],
            flags: MessageFlags.Ephemeral,
            withResponse: true,
        });
        const mensajeReal = mensaje?.resource?.message ?? await interaction.fetchReply().catch(() => null);
        if (!mensajeReal) return;
        const collector = mensajeReal.createMessageComponentCollector({ time: 60_000 });
        collector.on('collect', async componente => {
            if (componente.user.id !== interaction.user.id) return componente.reply({ content: 'Solo quien abrió este menú puede utilizarlo.', flags: MessageFlags.Ephemeral });
            await componente.deferUpdate();
            const actualizados = leerItems();
            const indice = actualizados.findIndex(item => String(item.id) === String(componente.values[0]));
            if (indice === -1) return componente.editReply({ content: `${EMOJI_ALERTA} El artículo ya no existe.`, embeds: [], components: [] }).catch(() => {});
            const [eliminado] = actualizados.splice(indice, 1);
            guardarItems(actualizados);
            await registrarLog(interaction.guild, embedLog(`${EMOJI_POSITIVO} Artículo eliminado`, `**Artículo:** ${eliminado.emoji || '🛒'} ${eliminado.nombre}\n**Precio:** ${dinero(eliminado.precio)}\n**Administrador:** <@${interaction.user.id}>`, 0xe74c3c));
            await componente.editReply({ embeds: [new EmbedBuilder().setColor(0x2ecc71).setTitle(`${EMOJI_POSITIVO} Artículo eliminado`).setDescription(`El artículo **${eliminado.nombre}** fue eliminado correctamente de la tienda.`)], components: [] }).catch(() => {});
            collector.stop('eliminado');
        });
        collector.on('end', async () => {
            if (collector.endReason !== 'eliminado') await mensajeReal.edit({ components: mensajeReal.components.map(row => { row.components.forEach(component => component.setDisabled(true)); return row; }) }).catch(() => {});
        });
    },
};
