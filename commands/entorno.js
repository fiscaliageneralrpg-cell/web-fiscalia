const {
    SlashCommandBuilder,
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    MediaGalleryBuilder,
    MediaGalleryItemBuilder,
    MessageFlags,
} = require('discord.js');
const crypto = require('crypto');

const NOMBRE_SERVIDOR = '「ME:RP」Medellín RP︱ER:LC';
const CANAL_USO = '1561032121123086447';
const CANAL_DESTINO = '1539309558441320489';
const TIEMPO_COMPONENTES = 60_000;
const SEPARATOR_SPACING_SMALL = 1;

function textoSeguro(valor, valorPredeterminado = 'No especificado') {
    const texto = String(valor ?? valorPredeterminado).trim();
    return texto || valorPredeterminado;
}

function bloquearMarkdown(valor) {
    return textoSeguro(valor).replace(/```/g, '``\u200b`');
}

function crearEntornoContainer(codigoPostal, categoria, accion, descripcion, reporteId, mapaUrl) {
    const contenedor = new ContainerBuilder()
        .setAccentColor(0x6f42c1)
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`## 🚨 NUEVO ENTORNO REGISTRADO\n### ${NOMBRE_SERVIDOR}`),
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                `> **ID de reporte:** \`${reporteId}\`\n` +
                `> **Ubicación:** \`${bloquearMarkdown(codigoPostal)}\`\n` +
                `> **Categoría:** \`${bloquearMarkdown(categoria)}\``,
            ),
        )
        .addSeparatorComponents(
            new SeparatorBuilder().setSpacing(SEPARATOR_SPACING_SMALL).setDivider(true),
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent('**__ACCIÓN REPORTADA__**'),
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`\`\`\`${bloquearMarkdown(accion)}\`\`\``),
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent('**__DETALLES DE LA TRANSMISIÓN__**'),
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`\`\`\`${bloquearMarkdown(descripcion)}\`\`\``),
        )
        .addSeparatorComponents(
            new SeparatorBuilder().setSpacing(SEPARATOR_SPACING_SMALL).setDivider(true),
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                `*${NOMBRE_SERVIDOR} • Registro de entorno • <t:${Math.floor(Date.now() / 1000)}:T>*`,
            ),
        );

    if (mapaUrl) {
        contenedor.addMediaGalleryComponents(
            new MediaGalleryBuilder().addItems(
                new MediaGalleryItemBuilder().setURL(mapaUrl).setDescription("Ubicación del entorno en el mapa de ER:LC"),
            ),
        );
    }
    return contenedor;
}

function crearConfirmacionContainer(interaction, codigoPostal, categoria, reporteId, footerText) {
    return new ContainerBuilder()
        .setAccentColor(0x2ecc71)
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`## ✅ REGISTRO DE ENTORNO EXITOSO\n### ${NOMBRE_SERVIDOR}`),
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                '**El reporte fue enviado correctamente al canal de entorno.**\n' +
                `> **ID de reporte:** \`${reporteId}\``,
            ),
        )
        .addSeparatorComponents(
            new SeparatorBuilder().setSpacing(SEPARATOR_SPACING_SMALL).setDivider(true),
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                `👤 **Reportado por:** \`${bloquearMarkdown(interaction.user.tag)}\`\n` +
                `📍 **Código postal:** \`${bloquearMarkdown(codigoPostal)}\`\n` +
                `📦 **Categoría:** \`${bloquearMarkdown(categoria)}\``,
            ),
        )
        .addSeparatorComponents(
            new SeparatorBuilder().setSpacing(SEPARATOR_SPACING_SMALL).setDivider(true),
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`*${footerText}*`),
        );
}

function crearErrorContainer(mensaje) {
    return new ContainerBuilder()
        .setAccentColor(0xe74c3c)
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`## ❌ ${NOMBRE_SERVIDOR}`),
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(textoSeguro(mensaje, 'No fue posible completar el registro.')),
        );
}

function crearCargaContainer() {
    return new ContainerBuilder()
        .setAccentColor(0x5865f2)
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`## ⏳ ${NOMBRE_SERVIDOR}`),
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent('Procesando el reporte de entorno...'),
        );
}

function esRespuestaInicial(interaction) {
    return interaction.deferred || interaction.replied;
}

async function responderInicial(interaction) {
    const payload = {
        components: [crearCargaContainer()],
        content: '',
        flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
    };

    if (esRespuestaInicial(interaction)) {
        return interaction.editReply({
            components: payload.components,
            content: payload.content,
        });
    }

    return interaction.reply(payload);
}

async function editarRespuesta(interaction, componentes) {
    return interaction.editReply({
        components: [componentes],
        content: '',
        flags: MessageFlags.IsComponentsV2,
    });
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('entorno')
        .setDescription('Informa de un evento o situación en el entorno de Medellín RP.')
        .addStringOption((option) => option
            .setName('codigo_postal')
            .setDescription('Código postal de la ubicación, por ejemplo 200.')
            .setMaxLength(20)
            .setRequired(true))
        .addStringOption((option) => option
            .setName('categoria')
            .setDescription('Categoría del suceso.')
            .setRequired(true)
            .addChoices(
                { name: '🚗 Vehículos', value: 'Vehículos' },
                { name: '🔫 Armas', value: 'Armas' },
                { name: '⛓️ Secuestros', value: 'Secuestros' },
                { name: '💰 Robos', value: 'Robos' },
                { name: '👕 Ropa', value: 'Ropa' },
                { name: '📄 Documentos', value: 'Documentos' },
                { name: '❓ Otros', value: 'Otros' },
            ))
        .addStringOption((option) => option
            .setName('accion')
            .setDescription('Acción reportada, por ejemplo se busca o se avista.')
            .setMaxLength(500)
            .setRequired(true))
        .addStringOption((option) => option
            .setName('descripcion')
            .setDescription('Detalles del sujeto o de la situación.')
            .setMaxLength(1_000)
            .setRequired(true))
        .addAttachmentOption((option) => option
            .setName('mapa')
            .setDescription('Foto del mapa de ER:LC con la ubicación del entorno (obligatoria).')
            .setRequired(true)),

    async execute(interaction) {
        // Respuesta inmediata para evitar interacciones expiradas y dobles deferReply().
        await responderInicial(interaction).catch((error) => {
            console.error('[ENTORNO] No se pudo responder la interacción:', error);
        });

        if (interaction.channelId !== CANAL_USO) {
            return editarRespuesta(
                interaction,
                crearErrorContainer(`Este comando solo puede utilizarse en el canal <#${CANAL_USO}>.`),
            ).catch(() => {});
        }

        const codigoPostal = interaction.options.getString('codigo_postal', true);
        const categoria = interaction.options.getString('categoria', true);
        const accion = interaction.options.getString('accion', true);
        const descripcion = interaction.options.getString('descripcion', true);
        const mapa = interaction.options.getAttachment('mapa', true);
        const mapaUrl = mapa.url;
        if (!/^image\//.test(String(mapa.contentType || ''))) {
            return editarRespuesta(
                interaction,
                crearErrorContainer('El archivo del mapa debe ser una imagen (PNG, JPG o WEBP).'),
            ).catch(() => {});
        }
        const reporteId = crypto.randomBytes(4).toString('hex').toUpperCase();

        let canalDestino;

        try {
            canalDestino = await interaction.client.channels.fetch(CANAL_DESTINO);
        } catch (error) {
            console.error('[ENTORNO] No se pudo obtener el canal de destino:', error);
            return editarRespuesta(
                interaction,
                crearErrorContainer(`No pude acceder al canal de destino <#${CANAL_DESTINO}>. Revisa que el ID sea correcto y que el bot tenga acceso.`),
            ).catch(() => {});
        }

        if (!canalDestino?.isTextBased() || typeof canalDestino.send !== 'function') {
            return editarRespuesta(
                interaction,
                crearErrorContainer(`El canal <#${CANAL_DESTINO}> no es un canal de texto válido para recibir reportes.`),
            ).catch(() => {});
        }

        try {
            await canalDestino.send({
                components: [crearEntornoContainer(codigoPostal, categoria, accion, descripcion, reporteId, mapaUrl)],
                content: '',
                flags: MessageFlags.IsComponentsV2,
                allowedMentions: { parse: [] },
            });
        } catch (error) {
            console.error('[ENTORNO] Error al enviar el reporte:', error);
            return editarRespuesta(
                interaction,
                crearErrorContainer('No fue posible enviar el reporte al canal de destino. Revisa los permisos **Ver canal**, **Enviar mensajes** y **Usar componentes externos**.'),
            ).catch(() => {});
        }

        const confirmacion = crearConfirmacionContainer(
            interaction,
            codigoPostal,
            categoria,
            reporteId,
            `Transmisión completada • ${NOMBRE_SERVIDOR}`,
        );

        interaction.user.send({
            components: [crearConfirmacionContainer(
                interaction,
                codigoPostal,
                categoria,
                reporteId,
                `Copia de seguridad • ${NOMBRE_SERVIDOR}`,
            )],
            content: '',
            flags: MessageFlags.IsComponentsV2,
        }).catch(async () => {
            await interaction.followUp({
                content: '⚠️ El reporte sí fue enviado al canal de destino, pero no pude enviar la copia a tus mensajes directos. Revisa tu configuración de privacidad.',
                flags: MessageFlags.Ephemeral,
            }).catch(() => {});
        });

        return editarRespuesta(interaction, confirmacion).catch((error) => {
            console.error('[ENTORNO] No se pudo confirmar la operación:', error);
        });
    },
};
