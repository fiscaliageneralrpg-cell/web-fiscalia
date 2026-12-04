/**
 * @file commands/agregar-trabajo.js
 * @description Configura un nuevo rol laboral con pagos automatizados bajo la estética Nequi.
 */

const { 
    SlashCommandBuilder, 
    EmbedBuilder, 
    MessageFlags 
} = require('discord.js');
const fs = require('fs');
const path = require('path');

const TRABAJOS_PATH = path.join(__dirname, '..', 'data', 'trabajos.json');
const LOG_CHANNEL_ID = '1576771860454965428';
const ADMIN_ROLE = '1561032119013351437';

const ASSETS = {
    LOGO: 'https://images-ext-1.discordapp.net/external/qCiajdFJYhtqMtSlgNAdxyew_aicx8akS9vNh92Gslk/%3Fq%3Dtbn%3AANd9GcRGNGdbqsun1jR_HaStAiMjCxRHj68WLGTl3-_5574erg%26s%3D10/https/encrypted-tbn0.gstatic.com/images',
    COLOR: 0x7000FF,
    SEPARATOR: '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
    EMOJIS: { APP: '<:images2:1517323694773370901>' }
};

function leerTrabajos() {
    try {
        if (!fs.existsSync(TRABAJOS_PATH)) {
            const dir = path.dirname(TRABAJOS_PATH);
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(TRABAJOS_PATH, '[]');
            return [];
        }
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
        .setName('agregar-trabajo')
        .setDescription('Configura un nuevo convenio laboral (Solo Staff).')
        .addRoleOption(opt => opt.setName('rol').setDescription('Rol asignado a la plaza de trabajo').setRequired(true))
        .addIntegerOption(opt => opt.setName('pago').setDescription('Monto del salario en COP').setRequired(true).setMinValue(1))
        .addIntegerOption(opt => opt.setName('tiempo').setDescription('Intervalo de tiempo').setRequired(true).setMinValue(1))
        .addStringOption(opt => opt.setName('unidad').setDescription('Unidad temporal del ciclo de nómina').setRequired(true)
            .addChoices(
                { name: 'Minutos', value: 'minutos' },
                { name: 'Horas', value: 'horas' },
                { name: 'Días', value: 'dias' }
            )),

    async execute(interaction) {
        if (!interaction.member.roles.cache.has(ADMIN_ROLE)) {
            return interaction.reply({ flags: MessageFlags.Ephemeral, content: '❌ **Acceso Denegado:** No posees las credenciales administrativas necesarias.', flags: [MessageFlags.Ephemeral] });
        }

        const rol = interaction.options.getRole('rol');
        const pago = interaction.options.getInteger('pago');
        const tiempo = interaction.options.getInteger('tiempo');
        const unidad = interaction.options.getString('unidad');

        let trabajos = leerTrabajos();
        const index = trabajos.findIndex(t => t.rolId === rol.id);
        
        const nuevoTrabajo = {
            rolId: rol.id,
            rolNombre: rol.name,
            pago: pago,
            tiempo: tiempo,
            unidad: unidad,
            ultimaEjecucion: Date.now()
        };

        if (index !== -1) trabajos[index] = nuevoTrabajo;
        else trabajos.push(nuevoTrabajo);

        guardarTrabajos(trabajos);

        const embed = new EmbedBuilder()
            .setColor(ASSETS.COLOR)
            .setAuthor({ name: 'NEQUI EMPRESAS | CONVENIOS', iconURL: ASSETS.LOGO })
            .setTitle(`${ASSETS.EMOJIS.APP} Plaza Laboral Vinculada`)
            .setThumbnail(ASSETS.LOGO)
            .setDescription(
                `*${ASSETS.SEPARATOR}*\n\n` +
                `Se ha estructurado y guardado exitosamente el ciclo de nómina digital para el rol corporativo **${rol.name}**.\n\n` +
                `💼 **Puesto:** <@&${rol.id}>\n` +
                `💰 **Asignación Salarial:** \`${formatCOP(pago)}\`\n` +
                `⏳ **Ciclo de Dispersión:** Cada \`${tiempo} ${unidad}\`\n\n` +
                `*${ASSETS.SEPARATOR}*`
            )
            .setTimestamp();

        await interaction.reply({ flags: MessageFlags.Ephemeral, embeds: [embed] });

        const logChannel = interaction.guild.channels.cache.get(LOG_CHANNEL_ID);
        if (logChannel) {
            const logEmbed = new EmbedBuilder()
                .setColor(ASSETS.COLOR)
                .setTitle('📝 Log: Nómina Configurada')
                .addFields(
                    { name: 'Staff Responsable', value: `<@${interaction.user.id}>`, inline: true },
                    { name: 'Plaza Laboral', value: `${rol.name}`, inline: true },
                    { name: 'Dispersión', value: `${formatCOP(pago)} / ${tiempo} ${unidad}`, inline: true }
                )
                .setTimestamp();
            logChannel.send({ embeds: [logEmbed] });
        }
    }
};