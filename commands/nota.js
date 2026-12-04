const fs = require('fs');
const path = require('path');
const {
    SlashCommandBuilder,
    EmbedBuilder,
    MessageFlags,
} = require('discord.js');

const CANAL_NOTAS_ID = '1576771860454965428';
const ROLES_NOTAS = ['1561032119013351437','1561032120015528077'];
const DATA_DIR = path.join(__dirname, '..', 'data');
const DATABASE_FILE = path.join(DATA_DIR, 'comportamiento.json');
const EMOJI_NOTA = '<:15202998040501986282:1549414463218655362>';
const EMOJI_ADMIN = '<a:1334651531206856755:1548832195400040488>';
const EMOJI_ESTADO = '<:1544326143321047112:1548832193269338213>';

function guardarNota(usuarioId, registro) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    let base = {};
    if (fs.existsSync(DATABASE_FILE)) {
        try { base = JSON.parse(fs.readFileSync(DATABASE_FILE, 'utf8')) || {}; } catch { base = {}; }
    }
    if (!Array.isArray(base[usuarioId])) base[usuarioId] = [];
    base[usuarioId].push(registro);
    const temporal = `${DATABASE_FILE}.tmp`;
    fs.writeFileSync(temporal, JSON.stringify(base, null, 2), 'utf8');
    fs.renameSync(temporal, DATABASE_FILE);
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('nota')
        .setDescription('Agrega una nota administrativa a un usuario.')
        .addUserOption((option) => option.setName('user').setDescription('Usuario al que se agregará la nota.').setRequired(true))
        .addStringOption((option) => option.setName('nota').setDescription('Contenido de la nota administrativa.').setRequired(true).setMaxLength(1000)),

    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        if (!interaction.inGuild()) return interaction.editReply({ content: '❌ Este comando solo puede usarse dentro del servidor.' });
        if (!interaction.member.roles.cache.some((r) => ROLES_NOTAS.includes(r.id))) return interaction.editReply({ content: '❌ No tienes autorización para agregar notas.' });

        const usuario = interaction.options.getUser('user', true);
        const contenidoNota = interaction.options.getString('nota', true).trim();
        const canalNotas = await interaction.client.channels.fetch(CANAL_NOTAS_ID).catch(() => null);
        if (!canalNotas || !canalNotas.isTextBased?.() || typeof canalNotas.send !== 'function') return interaction.editReply({ content: '❌ No se pudo encontrar el canal de notas.' });

        const registro = { contenido: contenidoNota, autorId: interaction.user.id, autorTag: interaction.user.tag, fecha: new Date().toISOString() };
        const embed = new EmbedBuilder()
            .setColor(0xF1C40F)
            .setAuthor({ name: '「ME:RP」Medellín RP︱ER:LC • Registro administrativo' })
            .setTitle(`${EMOJI_NOTA} Nueva nota de comportamiento`)
            .setDescription(`${EMOJI_ESTADO} Se ha registrado una observación para ${usuario}.`)
            .addFields(
                { name: `${EMOJI_ADMIN} Usuario`, value: `${usuario} \`${usuario.tag}\``, inline: true },
                { name: `${EMOJI_NOTA} Nota registrada`, value: contenidoNota, inline: false },
                { name: `${EMOJI_ADMIN} Registrada por`, value: `${interaction.user}`, inline: true },
            )
            .setThumbnail(usuario.displayAvatarURL({ extension: 'png', size: 256 }))
            .setFooter({ text: 'Registro privado de administración • 「ME:RP」Medellín RP︱ER:LC' })
            .setTimestamp();

        try {
            await canalNotas.send({ content: `${EMOJI_NOTA} **Nueva nota para** ${usuario}`, embeds: [embed], allowedMentions: { users: [usuario.id] } });
            guardarNota(usuario.id, registro);
            return interaction.editReply({ content: `✅ Nota registrada correctamente para ${usuario}.` });
        } catch (error) {
            console.error('[NOTA] Error al enviar o guardar:', error);
            return interaction.editReply({ content: '❌ No se pudo registrar la nota.' });
        }
    },
};
