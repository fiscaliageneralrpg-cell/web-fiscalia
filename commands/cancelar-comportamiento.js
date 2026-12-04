const fs = require('fs');
const path = require('path');
const {
    SlashCommandBuilder,
    ActionRowBuilder,
    StringSelectMenuBuilder,
    EmbedBuilder,
    MessageFlags,
} = require('discord.js');

const CANAL_NOTAS_ID = '1576771860454965428';
const ROLES_AUTORIZADOS = ['1561032119013351437','1561032120015528077'];
const DATABASE_FILE = path.join(__dirname, '..', 'data', 'comportamiento.json');
const ROLES_SANCION = [
    '1549442655073865808',
    '1549442931352404039',
    '1549443013363630120',
];
const EMOJI_NOTA = '<:15202998040501986282:1549414463218655362>';
const EMOJI_SANCION = '<:1434285887977689270:1548832196863987803>';
const EMOJI_ADMIN = '<a:1334651531206856755:1548832195400040488>';
const EMOJI_MUNDO = '<:1544325897564200970:1548836183168000101>';
const EMOJI_NOTA_DECORADA = '<:1520299804050198628:1549034399905882172>';

function leerBase() {
    if (!fs.existsSync(DATABASE_FILE)) return {};
    try { return JSON.parse(fs.readFileSync(DATABASE_FILE, 'utf8')) || {}; } catch { return {}; }
}

function guardarBase(base) {
    fs.mkdirSync(path.dirname(DATABASE_FILE), { recursive: true });
    const temporal = `${DATABASE_FILE}.tmp`;
    fs.writeFileSync(temporal, JSON.stringify(base, null, 2), 'utf8');
    fs.renameSync(temporal, DATABASE_FILE);
}

async function actualizarRoles(member, cantidad) {
    for (const roleId of ROLES_SANCION) await member.roles.remove(roleId).catch(() => {});
    if (cantidad > 0) {
        const roleId = ROLES_SANCION[Math.min(cantidad, 3) - 1];
        await member.roles.add(roleId).catch(() => {});
    }
}

function crearOpciones(registros, tipo) {
    return registros.slice(0, 25).map((registro, indice) => ({
        label: `${indice + 1}. ${registro.motivo || registro.contenido}`.slice(0, 100),
        description: `${tipo === 'sancion' ? 'Sanción' : 'Nota'} registrada por ${registro.autorTag || 'Administración'}`.slice(0, 100),
        value: String(indice),
    }));
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('cancelar')
        .setDescription('Cancela una nota o sanción registrada.')
        .addSubcommand((subcommand) => subcommand
            .setName('nota')
            .setDescription('Selecciona una nota para cancelarla.')
            .addUserOption((option) => option.setName('user').setDescription('Usuario cuyas notas quieres consultar.').setRequired(true)))
        .addSubcommand((subcommand) => subcommand
            .setName('sancion')
            .setDescription('Selecciona una sanción para cancelarla.')
            .addUserOption((option) => option.setName('user').setDescription('Usuario cuyas sanciones quieres consultar.').setRequired(true))),

    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        if (!interaction.inGuild()) return interaction.editReply({ content: '❌ Solo puedes usar este comando dentro del servidor.' });
        if (!interaction.member.roles.cache.some((r) => ROLES_AUTORIZADOS.includes(r.id))) return interaction.editReply({ content: '❌ No tienes autorización para cancelar registros.' });

        const tipo = interaction.options.getSubcommand();
        const usuario = interaction.options.getUser('user', true);
        const base = leerBase();
        const clave = tipo === 'sancion' ? 'sanciones' : null;
        const registros = clave
            ? (Array.isArray(base.sanciones?.[usuario.id]) ? base.sanciones[usuario.id] : [])
            : (Array.isArray(base[usuario.id]) ? base[usuario.id] : []);

        if (!registros.length) return interaction.editReply({ content: `ℹ️ ${usuario} no tiene ${tipo === 'sancion' ? 'sanciones' : 'notas'} registradas.` });

        const menu = new StringSelectMenuBuilder()
            .setCustomId(`cancelar_${tipo}_${interaction.user.id}_${usuario.id}`)
            .setPlaceholder(`Selecciona la ${tipo} que deseas cancelar`)
            .addOptions(crearOpciones(registros, tipo));
        const fila = new ActionRowBuilder().addComponents(menu);
        const respuesta = await interaction.editReply({
            content: `${EMOJI_ADMIN} **GESTIÓN DE REGISTROS**\n${EMOJI_MUNDO} Selecciona ${tipo === 'sancion' ? 'una sanción' : 'una nota'} de ${usuario}:`,
            components: [fila],
            fetchReply: true,
        });
        const collector = respuesta.createMessageComponentCollector({
            time: 120000,
            filter: (component) => component.user.id === interaction.user.id,
            max: 1,
        });

        collector.on('collect', async (select) => {
            // El menú debe confirmarse dentro de los 3 segundos de Discord.
            await select.deferUpdate().catch(() => {});
            const indice = Number(select.values[0]);
            const actual = leerBase();
            const listaActual = tipo === 'sancion'
                ? (Array.isArray(actual.sanciones?.[usuario.id]) ? actual.sanciones[usuario.id] : [])
                : (Array.isArray(actual[usuario.id]) ? actual[usuario.id] : []);
            if (!listaActual[indice]) return interaction.editReply({ content: '❌ Ese registro ya no existe.', components: [] }).catch(() => {});

            const [cancelado] = listaActual.splice(indice, 1);
            if (tipo === 'sancion') {
                if (!actual.sanciones) actual.sanciones = {};
                if (listaActual.length) actual.sanciones[usuario.id] = listaActual;
                else delete actual.sanciones[usuario.id];
            } else if (listaActual.length) actual[usuario.id] = listaActual;
            else delete actual[usuario.id];
            guardarBase(actual);

            if (tipo === 'sancion') {
                const miembro = await interaction.guild.members.fetch(usuario.id).catch(() => null);
                if (miembro) {
                    await actualizarRoles(miembro, listaActual.length);
                    await miembro.timeout(null, 'Sanción cancelada por administración').catch(() => {});
                }
            }

            const canal = await interaction.client.channels.fetch(CANAL_NOTAS_ID).catch(() => null);
            if (canal?.isTextBased?.()) {
                const aviso = new EmbedBuilder()
                    .setColor(tipo === 'sancion' ? 0x2ECC71 : 0x3498DB)
                    .setAuthor({ name: '「ME:RP」Medellín RP︱ER:LC • Gestión administrativa' })
                    .setTitle(`${EMOJI_ADMIN} ${tipo === 'sancion' ? 'SANCIÓN CANCELADA' : 'NOTA CANCELADA'}`)
                    .setDescription(`${EMOJI_MUNDO} Se canceló un registro de ${usuario}.`)
                    .addFields(
                        { name: `${EMOJI_NOTA_DECORADA} ${tipo === 'sancion' ? 'Motivo de la sanción' : 'Nota cancelada'}`, value: cancelado.motivo || cancelado.contenido, inline: false },
                        { name: `${EMOJI_MUNDO} Registros restantes`, value: String(listaActual.length), inline: true },
                        { name: `${EMOJI_ADMIN} Cancelada por`, value: `${interaction.user}`, inline: true },
                    )
                    .setThumbnail(usuario.displayAvatarURL({ extension: 'png', size: 256 }))
                    .setFooter({ text: '「ME:RP」Medellín RP︱ER:LC • Registro administrativo' })
                    .setTimestamp();
                await canal.send({ embeds: [aviso] }).catch((error) => console.error('[CANCELAR] Aviso:', error));
            }

            const mensaje = tipo === 'sancion'
                ? `✅ Sanción cancelada. ${usuario} queda con **${listaActual.length}** sanción(es), se actualizaron sus roles y se retiró el aislamiento.`
                : `✅ Nota cancelada correctamente para ${usuario}.`;
            await interaction.editReply({ content: mensaje, components: [] }).catch(() => {});
        });

        collector.on('end', (coleccion) => {
            if (!coleccion.size) interaction.editReply({ content: '⌛ El menú de cancelación expiró.', components: [] }).catch(() => {});
        });
    },
};
