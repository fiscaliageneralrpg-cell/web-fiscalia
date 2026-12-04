const {
    SlashCommandBuilder,
    EmbedBuilder,
    MessageFlags,
} = require('discord.js');
const fs = require('fs');
const path = require('path');

const ROL_TIENDA = '1561032119013351437';
const CANAL_LOGS_TIENDA = '1576771860454965428'
const EMOJI_NEQUI = '<:images:1538254836758220861>';
const EMOJI_ALERTA = '<a:1507612226654175295:1538595454034509884>';
const EMOJI_POSITIVO = '<:1507611843198451915:1538596251879219371>';
const EMOJI_TIENDA = '🛍️';
const EMOJI_VEHICULO = '🚘';
const EMOJI_OBJETO = '📦';
const EMOJI_DOCUMENTO = '📄';
const TIENDA_PATH = path.join(__dirname, '../data/tienda.json');

function asegurarArchivo(ruta, inicial) {
    if (!fs.existsSync(path.dirname(ruta))) fs.mkdirSync(path.dirname(ruta), { recursive: true });
    if (!fs.existsSync(ruta)) fs.writeFileSync(ruta, JSON.stringify(inicial, null, 2));
}

function leerJson(ruta, inicial) {
    asegurarArchivo(ruta, inicial);
    try { return JSON.parse(fs.readFileSync(ruta, 'utf8')); } catch { return inicial; }
}

function guardarJson(ruta, valor) {
    asegurarArchivo(ruta, Array.isArray(valor) ? [] : {});
    const temporal = `${ruta}.tmp`;
    fs.writeFileSync(temporal, JSON.stringify(valor, null, 2));
    fs.renameSync(temporal, ruta);
}

function leerItems() {
    const datos = leerJson(TIENDA_PATH, []);
    return Array.isArray(datos) ? datos : [];
}

function guardarItems(items) { guardarJson(TIENDA_PATH, items); }
function normalizarNombre(nombre) { return String(nombre || '').trim().toLowerCase(); }
function dinero(valor) { return `$${Number(valor || 0).toLocaleString('es-CO')}`; }
function tienePermiso(interaction) { return interaction.inGuild() && interaction.member?.roles?.cache?.has(ROL_TIENDA); }

function resolverEmoji(guild, entrada) {
    const texto = String(entrada || '').trim();
    const match = texto.match(/^<a?:([\w~+\-]+):(\d+)>$/);
    if (match) return { id: match[2], name: match[1], animated: texto.startsWith('<a:') };
    const nombre = texto.replace(/^:/, '').replace(/:$/, '');
    const emoji = guild?.emojis?.cache?.find(e => e.name === nombre);
    return emoji ? { id: emoji.id, name: emoji.name, animated: emoji.animated } : null;
}

function datosTipo(tipo) {
    const tipos = {
        vehiculo: { nombre: 'Vehículo', emoji: EMOJI_VEHICULO, color: 0x3498db },
        objeto: { nombre: 'Objeto', emoji: EMOJI_OBJETO, color: 0xf1c40f },
        documento: { nombre: 'Documento', emoji: EMOJI_DOCUMENTO, color: 0x9b59b6 },
    };
    return tipos[tipo] || tipos.objeto;
}

async function registrarLog(guild, embed) {
    const canal = await guild.channels.fetch(CANAL_LOGS_TIENDA).catch(() => null);
    if (canal?.isTextBased()) await canal.send({ embeds: [embed] }).catch(() => {});
}

function embedLog(titulo, descripcion, color) {
    return new EmbedBuilder()
        .setColor(color)
        .setTitle(titulo)
        .setDescription(descripcion)
        .setFooter({ text: 'Medellín Roleplay • Registro de tienda' })
        .setTimestamp();
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('add-item')
        .setDescription('Agrega un artículo decorado a la tienda.')
        .addStringOption(option => option
            .setName('nombre')
            .setDescription('Nombre del artículo.')
            .setRequired(true)
            .setMaxLength(100))
        .addIntegerOption(option => option
            .setName('precio')
            .setDescription('Precio en pesos colombianos.')
            .setRequired(true)
            .setMinValue(0)
            .setMaxValue(2_000_000_000))
        .addStringOption(option => option
            .setName('emoji')
            .setDescription('Emoji normal o personalizado.')
            .setRequired(true)
            .setMaxLength(100))
        .addStringOption(option => option
            .setName('tipo')
            .setDescription('Clasificación obligatoria del artículo.')
            .setRequired(true)
            .addChoices(
                { name: '🚘 Vehículo', value: 'vehiculo' },
                { name: '📦 Objeto', value: 'objeto' },
                { name: '📄 Documento', value: 'documento' },
            ))
        .addStringOption(option => option
            .setName('descripcion')
            .setDescription('Descripción del artículo.')
            .setRequired(false)
            .setMaxLength(1000)),

    async execute(interaction) {
        if (!tienePermiso(interaction)) {
            return interaction.reply({ flags: MessageFlags.Ephemeral, embeds: [new EmbedBuilder()
                    .setColor(0xe74c3c)
                    .setTitle(`${EMOJI_ALERTA} Acceso denegado`)
                    .setDescription('No tienes el rol autorizado para administrar la tienda.')
                    .setFooter({ text: 'Medellín Roleplay • Sistema de tienda' })],
                flags: MessageFlags.Ephemeral,
            });
        }

        const nombre = interaction.options.getString('nombre', true).trim();
        const precio = interaction.options.getInteger('precio', true);
        const emojiEntrada = interaction.options.getString('emoji', true).trim();
        const descripcion = interaction.options.getString('descripcion')?.trim() || 'Sin descripción';
        const tipo = interaction.options.getString('tipo', true);
        const tipoInfo = datosTipo(tipo);
        const items = leerItems();

        if (items.some(item => normalizarNombre(item.nombre) === normalizarNombre(nombre))) {
            return interaction.reply({ flags: MessageFlags.Ephemeral, embeds: [new EmbedBuilder()
                    .setColor(0xe74c3c)
                    .setTitle(`${EMOJI_ALERTA} Artículo duplicado`)
                    .setDescription(`Ya existe un artículo llamado **${nombre}** en la tienda.`)],
                flags: MessageFlags.Ephemeral,
            });
        }

        const emojiDiscord = resolverEmoji(interaction.guild, emojiEntrada);
        const item = {
            id: `${Date.now()}-${interaction.user.id}`,
            nombre,
            precio,
            emoji: emojiDiscord ? `<${emojiDiscord.animated ? 'a' : ''}:${emojiDiscord.name}:${emojiDiscord.id}>` : emojiEntrada,
            descripcion,
            tipo,
            creadoPor: interaction.user.id,
            creadoEn: new Date().toISOString(),
        };

        items.push(item);
        guardarItems(items);

        const embed = new EmbedBuilder()
            .setColor(tipoInfo.color)
            .setTitle(`${EMOJI_POSITIVO} Artículo agregado a la tienda [v2]`)
            .setDescription(`${EMOJI_TIENDA} El artículo fue creado correctamente y ya está disponible para comprar.`)
            .addFields(
                { name: `${tipoInfo.emoji} Tipo`, value: `**${tipoInfo.nombre}**`, inline: true },
                { name: '🛒 Artículo', value: `${item.emoji} **${item.nombre}**`, inline: true },
                { name: `${EMOJI_NEQUI} Precio`, value: `**${dinero(item.precio)}**`, inline: true },
                { name: '📝 Descripción', value: item.descripcion, inline: false },
                { name: '👤 Administrador', value: `<@${interaction.user.id}>`, inline: true },
            )
            .setFooter({ text: 'Medellín Roleplay • Catálogo de tienda' })
            .setTimestamp();

        await registrarLog(interaction.guild, embedLog(
            `${EMOJI_POSITIVO} Nuevo artículo registrado`,
            `${tipoInfo.emoji} **Tipo:** ${tipoInfo.nombre}\n🛒 **Artículo:** ${item.emoji} ${item.nombre}\n${EMOJI_NEQUI} **Precio:** ${dinero(item.precio)}\n📝 **Descripción:** ${item.descripcion}\n👤 **Administrador:** <@${interaction.user.id}>`,
            tipoInfo.color,
        ));

        return interaction.reply({ flags: MessageFlags.Ephemeral, embeds: [embed] });
    },
};