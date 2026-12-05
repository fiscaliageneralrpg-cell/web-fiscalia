const {
    SlashCommandBuilder,
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    MediaGalleryBuilder,
    MediaGalleryItemBuilder,
    AttachmentBuilder,
    MessageFlags,
} = require('discord.js');
const crypto = require('crypto');
const { pool } = require('../mysql-helper');
const { generarMapaEntorno } = require('../utils/mapa-entorno');

const NOMBRE_SERVIDOR = '「ME:RP」Medellín RP︱ER:LC';
const CANAL_USO = '1561032121123086447';
const CANAL_DESTINO = '1539309558441320489';
const ERLC_API = 'https://api.erlc.gg/v2/server';

function bloquearMarkdown(valor) {
    return String(valor ?? 'No especificado').trim().replace(/```/g, '``\u200b`');
}

function containerReporte(datos, reporteId) {
    return new ContainerBuilder()
        .setAccentColor(0x6f42c1)
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`## 🚨 NUEVO ENTORNO REGISTRADO\n### ${NOMBRE_SERVIDOR}`),
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                `> **ID:** \`${reporteId}\`\n` +
                `> **Ciudadano:** \`${bloquearMarkdown(datos.roblox)}\`\n` +
                `> **Código postal:** \`${bloquearMarkdown(datos.postal)}\`\n` +
                `> **Categoría:** \`${bloquearMarkdown(datos.categoria)}\`\n` +
                `> **Equipo ER:LC:** \`${bloquearMarkdown(datos.equipo)}\``,
            ),
        )
        .addSeparatorComponents(new SeparatorBuilder().setSpacing(1).setDivider(true))
        .addTextDisplayComponents(new TextDisplayBuilder().setContent('**__ACCIÓN__**'))
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(`\`\`\`${bloquearMarkdown(datos.accion)}\`\`\``))
        .addTextDisplayComponents(new TextDisplayBuilder().setContent('**__DESCRIPCIÓN__**'))
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(`\`\`\`${bloquearMarkdown(datos.descripcion)}\`\`\``))
        .addSeparatorComponents(new SeparatorBuilder().setSpacing(1).setDivider(true))
        .addMediaGalleryComponents(
            new MediaGalleryBuilder().addItems(
                new MediaGalleryItemBuilder()
                    .setURL('attachment://mapa-entorno.png')
                    .setDescription('Ubicación del entorno en el mapa de ER:LC'),
            ),
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                `*${NOMBRE_SERVIDOR} • Registro de entorno • <t:${Math.floor(Date.now() / 1000)}:T>*`,
            ),
        );
}

function containerSimple(titulo, texto, color) {
    return new ContainerBuilder()
        .setAccentColor(color)
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(`## ${titulo}\n### ${NOMBRE_SERVIDOR}`))
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(texto));
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('entorno')
        .setDescription('Reporta un entorno usando tu ubicación real en ER:LC.')
        .addStringOption((o) => o
            .setName('categoria').setDescription('Categoría del suceso.').setRequired(true)
            .addChoices(
                { name: '🚗 Vehículos', value: 'Vehículos' },
                { name: '🔫 Armas', value: 'Armas' },
                { name: '⛓️ Secuestros', value: 'Secuestros' },
                { name: '💰 Robos', value: 'Robos' },
                { name: '👕 Ropa', value: 'Ropa' },
                { name: '📄 Documentos', value: 'Documentos' },
                { name: '❓ Otros', value: 'Otros' },
            ))
        .addStringOption((o) => o.setName('accion').setDescription('Acción reportada.').setMaxLength(500).setRequired(true))
        .addStringOption((o) => o.setName('descripcion').setDescription('Detalles de la situación.').setMaxLength(1000).setRequired(true)),

    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});
        const fallar = (t) => interaction.editReply({
            components: [containerSimple('❌ No se pudo registrar', t, 0xe74c3c)],
            content: '', flags: MessageFlags.IsComponentsV2,
        }).catch(() => {});

        if (interaction.channelId !== CANAL_USO) {
            return fallar(`Este comando solo puede usarse en <#${CANAL_USO}>.`);
        }

        try {
            // 1) Buscar al usuario en la tabla usuarios (MySQL) por su Discord ID.
            const [filas] = await pool.execute(
                'SELECT roblox_name, roblox_id, nombre FROM usuarios WHERE discord_id = ? LIMIT 1',
                [interaction.user.id],
            );
            if (!filas.length) return fallar('No tienes una cédula registrada en la base de datos.');
            const roblox = String(filas[0].roblox_name || '').trim();
            if (!roblox) return fallar('Tu cédula no tiene un usuario de Roblox registrado.');

            // 2) Consultar la API de ER:LC y encontrar al jugador por Roblox.
            const clave = String(process.env.ERLC_SERVER_KEY || '').trim();
            if (!clave) return fallar('Falta ERLC_SERVER_KEY en el servidor.');
            const r = await fetch(`${ERLC_API}?Players=true`, {
                headers: { 'server-key': clave, Accept: 'application/json' },
                signal: AbortSignal.timeout(12000),
            });
            const datosApi = await r.json().catch(() => ({}));
            if (!r.ok) return fallar(`La API de ER:LC respondió ${r.status}.`);
            const jugadores = Array.isArray(datosApi.Players) ? datosApi.Players : [];
            const nombreBuscado = roblox.toLowerCase();
            const jugador = jugadores.find((p) => {
                const nombre = String((String(p.Player || '').split(':')[0] || '')).trim().toLowerCase();
                return nombre === nombreBuscado;
            });
            if (!jugador) return fallar(`**${roblox}** no está conectado al servidor de ER:LC en este momento.`);
            if (!jugador.Location) return fallar('El jugador está conectado pero la API no reporta su ubicación.');

            const equipo = String(jugador.Team || 'Civilian');

            // 3) Generar el mapa con el punto y el código postal.
            const mapa = await generarMapaEntorno(jugador.Location.LocationX, jugador.LocationZ);
            const reporteId = crypto.randomBytes(4).toString('hex').toUpperCase();
            const datos = {
                roblox,
                postal: mapa.postal,
                categoria: interaction.options.getString('categoria', true),
                accion: interaction.options.getString('accion', true),
                descripcion: interaction.options.getString('descripcion', true),
                equipo,
            };

            const archivo = new AttachmentBuilder(mapa.buffer, { name: 'mapa-entorno.png' });
            const canal = await interaction.client.channels.fetch(CANAL_DESTINO).catch(() => null);
            if (!canal || !canal.isTextBased?.() || typeof canal.send !== 'function') {
                return fallar(`No pude acceder al canal de destino <#${CANAL_DESTINO}>.`);
            }
            await canal.send({
                components: [containerReporte(datos, reporteId)],
                content: '',
                files: [archivo],
                flags: MessageFlags.IsComponentsV2,
                allowedMentions: { parse: [] },
            });

            return interaction.editReply({
                components: [containerSimple(
                    '✅ ENTORNO REGISTRADO',
                    `**Ciudadano:** ${roblox}\n**Código postal:** ${mapa.postal}\n**Equipo:** ${equipo}\n**ID:** \`${reporteId}\``,
                    0x2ecc71,
                )],
                content: '', flags: MessageFlags.IsComponentsV2,
            }).catch(() => {});
        } catch (error) {
            console.error('[ENTORNO]', error);
            return fallar(`Error: ${error.message}`);
        }
    },
};
