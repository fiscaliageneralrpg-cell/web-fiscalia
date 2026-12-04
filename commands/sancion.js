const fs = require('fs');
const path = require('path');
const {
    SlashCommandBuilder,
    EmbedBuilder,
    PermissionFlagsBits,
    MessageFlags,
} = require('discord.js');

const CANAL_REGISTRO = '1576771860454965428';
const ROLES_AUTORIZADOS = ['1561032119013351437','1561032120015528077'];
const ROLES_SANCION = [
    '1549442655073865808',
    '1549442931352404039',
    '1549443013363630120',
];
const DURACION_AISLAMIENTO = 11 * 60 * 60 * 1000;
const DATABASE_FILE = path.join(__dirname, '..', 'data', 'comportamiento.json');
const EMOJI_SANCION = '<a:1452402736787099648:1548837600876560414>';
const EMOJI_ADMIN = '<a:1334651531206856755:1548832195400040488>';
const EMOJI_MUNDO = '<:1544325897564200970:1548836183168000101>';
const EMOJI_NOTA = '<:15202998040501986282:1549414463218655362>';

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

function obtenerSanciones(base, userId) {
    if (!base.sanciones || typeof base.sanciones !== 'object') base.sanciones = {};
    if (!Array.isArray(base.sanciones[userId])) base.sanciones[userId] = [];
    return base.sanciones[userId];
}

async function actualizarRoles(member, cantidad) {
    for (const roleId of ROLES_SANCION) await member.roles.remove(roleId).catch(() => {});
    if (cantidad >= 1) {
        const roleId = ROLES_SANCION[Math.min(cantidad, 3) - 1];
        await member.roles.add(roleId).catch(() => {});
    }
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('sancion')
        .setDescription('Aplica una sanción y aislamiento temporal a un usuario.')
        .addUserOption((option) => option.setName('user').setDescription('Usuario que recibirá la sanción.').setRequired(true))
        .addStringOption((option) => option.setName('motivo').setDescription('Motivo de la sanción.').setRequired(true).setMaxLength(1000)),

    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        if (!interaction.inGuild()) return interaction.editReply({ content: '❌ Solo puedes usar este comando dentro del servidor.' });
        if (!interaction.member.roles.cache.some((r) => ROLES_AUTORIZADOS.includes(r.id))) return interaction.editReply({ content: '❌ No tienes autorización para aplicar sanciones.' });
        const botMember = interaction.guild.members.me || await interaction.guild.members.fetchMe().catch(() => null);
        if (!botMember?.permissions.has(PermissionFlagsBits.ModerateMembers)) {
            return interaction.editReply({ content: '❌ No puedo aislar usuarios porque al bot le falta el permiso **Moderar miembros**.' });
        }

        const usuario = interaction.options.getUser('user', true);
        const miembro = await interaction.guild.members.fetch(usuario.id).catch(() => null);
        if (!miembro) return interaction.editReply({ content: '❌ No encontré a ese usuario dentro del servidor.' });
        if (!miembro.moderatable) return interaction.editReply({ content: '❌ No puedo aislar a ese usuario. Revisa la jerarquía y permisos del bot.' });

        const base = leerBase();
        const sanciones = obtenerSanciones(base, usuario.id);
        const sancion = {
            motivo: interaction.options.getString('motivo', true).trim(),
            autorId: interaction.user.id,
            autorTag: interaction.user.tag,
            fecha: new Date().toISOString(),
        };
        sanciones.push(sancion);
        try {
            await miembro.timeout(DURACION_AISLAMIENTO, `Sanción: ${sancion.motivo.slice(0, 400)}`);
        } catch (error) {
            console.error('[SANCION] Discord rechazó el aislamiento:', error);
            return interaction.editReply({ content: '❌ Discord no permitió aislar a ese usuario. Puede ser el dueño del servidor, tener permisos iguales/superiores al bot o el bot no tiene la jerarquía adecuada.' });
        }
        await actualizarRoles(miembro, sanciones.length);
        guardarBase(base);

        const canal = await interaction.client.channels.fetch(CANAL_REGISTRO).catch(() => null);
        if (canal?.isTextBased?.()) {
            const embed = new EmbedBuilder()
                .setColor(0xE74C3C)
                .setAuthor({ name: '「ME:RP」Medellín RP︱ER:LC • Sistema disciplinario' })
                .setTitle(`${EMOJI_SANCION} NUEVA SANCIÓN REGISTRADA`)
                .setDescription(`${EMOJI_ADMIN} **Acción administrativa aplicada**\n${EMOJI_MUNDO} Usuario sancionado: ${usuario}`)
                .addFields(
                    { name: `${EMOJI_SANCION} Nivel actual`, value: `**${sanciones.length}**`, inline: true },
                    { name: `${EMOJI_MUNDO} Aislamiento`, value: '**11 horas** mediante timeout de Discord', inline: true },
                    { name: `${EMOJI_NOTA} Motivo`, value: sancion.motivo, inline: false },
                    { name: `${EMOJI_ADMIN} Registrada por`, value: `${interaction.user}`, inline: true },
                )
                .setThumbnail(usuario.displayAvatarURL({ extension: 'png', size: 256 }))
                .setFooter({ text: '「ME:RP」Medellín RP︱ER:LC • Registro administrativo' })
                .setTimestamp();
            await canal.send({ embeds: [embed] }).catch((error) => console.error('[SANCION] Registro:', error));
        }

        return interaction.editReply({ content: `✅ ${usuario} recibió la sanción **#${sanciones.length}** y quedó aislado durante **11 horas**.` });
    },

    actualizarRoles,
    leerBase,
    guardarBase,
    ROLES_SANCION,
};
