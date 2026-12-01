const {
    SlashCommandBuilder,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    AttachmentBuilder,
    MessageFlags
} = require('discord.js');
const path = require('path');
const { createCanvas, loadImage } = require('canvas');
const { pool } = require('../mysql-helper');

/**
 * COMANDO DE SALDO NEQUI — 100% MySQL
 * - Registro Civil: tabla `usuarios`
 * - Saldos: tabla `saldos`
 */

const PATHS = {
    TARJETA: path.join(__dirname, '..', 'assets', 'tarjeta-debito.png')
};


// --- LECTURAS DESDE MySQL ---
async function obtenerCiudadano(discordId) {
    const [filas] = await pool.execute(
        `SELECT discord_id, nombre, nombres, apellidos, nuip FROM usuarios WHERE discord_id = ? LIMIT 1`,
        [String(discordId)],
    );
    return filas[0] || null;
}

async function obtenerSaldo(discordId) {
    const [filas] = await pool.execute(
        `SELECT discord_id, billetera, banco, numero_tarjeta FROM saldos WHERE discord_id = ? LIMIT 1`,
        [String(discordId)],
    );
    if (!filas.length) return null;
    const f = filas[0];
    return {
        discordId: String(f.discord_id),
        billetera: Number(f.billetera || 0),
        banco: Number(f.banco || 0),
        numeroTarjeta: f.numero_tarjeta || Array.from({length:4},()=>Math.floor(1000+Math.random()*9000)).join(' '),
    };
}

async function inicializarSaldo(discordId) {
    const numeroTarjeta = Array.from({length:4},()=>Math.floor(1000+Math.random()*9000)).join(' ');
    await pool.execute(
        `INSERT INTO saldos (discord_id, billetera, banco, numero_tarjeta, actualizado_en)
         VALUES (?, 0, 0, ?, NOW())
         ON DUPLICATE KEY UPDATE numero_tarjeta = COALESCE(numero_tarjeta, VALUES(numero_tarjeta))`,
        [String(discordId), numeroTarjeta],
    );
    return obtenerSaldo(discordId);
}

const ASSETS = {
    LOGO: 'https://images-ext-1.discordapp.net/external/qCiajdFJYhtqMtSlgNAdxyew_aicx8akS9vNh92Gslk/%3Fq%3Dtbn%3AANd9GcRGNGdbqsun1jR_HaStAiMjCxRHj68WLGTl3-_5574erg%26s%3D10/https/encrypted-tbn0.gstatic.com/images',
    COLOR: 0x7000FF,
    BANNER: 'https://cms.nequi.com.co/wp-content/uploads/2023/02/Nequi-Banner-Home.jpg',
    SEPARATOR: '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
    EMOJIS: {
        APP: '<:images:1538254836758220861>',
        MANO: '<:129949money:1538254838180089866>',
        TARJETA: '<a:6337creditcard:1538254843804913715>',
        ERROR: '❌'
    }
};

const formatCOP = (val) => new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(val);

module.exports = {
    data: new SlashCommandBuilder()
        .setName('saldo')
        .setDescription('Consulta el balance y tarjeta Nequi.')
        .addUserOption(option => option.setName('usuario').setDescription('Usuario a consultar.')),

    async execute(interaction) {
        const target = interaction.options.getUser('usuario') || interaction.user;
        const executor = interaction.user;

        // 1) REGISTRO CIVIL: leer de MySQL (tabla usuarios)
        const userData = await obtenerCiudadano(target.id);

        if (!userData) {
            if (target.id === executor.id) {
                return interaction.reply({
                    content: `${ASSETS.EMOJIS.ERROR} **No tienes una cuenta Nequi activa.** Para usar este comando, es obligatorio contar con una cédula registrada en el sistema de Registro Civil.`,
                    flags: [MessageFlags.Ephemeral]
                });
            } else {
                return interaction.reply({
                    content: `${ASSETS.EMOJIS.ERROR} El usuario **${target.username}** no tiene una cuenta Nequi activa en el Registro Civil.`,
                    flags: [MessageFlags.Ephemeral]
                });
            }
        }

        // 2) SALDOS: tabla `saldos` en MySQL
        let userBalance = await obtenerSaldo(target.id);
        if (!userBalance) {
            if (target.id === executor.id) {
                userBalance = await inicializarSaldo(target.id);
            } else {
                return interaction.reply({
                    content: `${ASSETS.EMOJIS.ERROR} El usuario tiene cédula registrada, pero aún no ha inicializado su cuenta Nequi. Debe ejecutar \`/saldo\` una vez.`,
                    flags: [MessageFlags.Ephemeral]
                });
            }
        }

        const total = userBalance.billetera + userBalance.banco;
        
        // 3. EXTRACCIÓN DEL NOMBRE DE LA CÉDULA DE FORMA AGRESIVA
        let nombreReal = userData.nombre || userData.nombres || 
                         (userData.data && (userData.data.nombre || userData.data.nombres));

        if (!nombreReal) {
            nombreReal = target.username; // Fallback extremo por si la propiedad se guarda con otro nombre inesperado
        }

        const nombreDisplay = nombreReal.toUpperCase();

        const mainEmbed = new EmbedBuilder()
            .setColor(ASSETS.COLOR)
            .setAuthor({ name: 'NEQUI | GESTIÓN DIGITAL', iconURL: ASSETS.LOGO })
            .setTitle(`${ASSETS.EMOJIS.APP} PANEL: ${nombreDisplay.split(' ')[0]}`) // Muestra tu nombre real (EMMANUEL)
            .setThumbnail(ASSETS.LOGO)
            .setImage(ASSETS.BANNER)
            .setDescription(
                `*${ASSETS.SEPARATOR}*\n\n` +
                `**💰 DISPONIBLE**\n` +
                `> ${ASSETS.EMOJIS.MANO} **Mano:** \`${formatCOP(userBalance.billetera)}\`\n` +
                `> ${ASSETS.EMOJIS.APP} **Nequi:** \`${formatCOP(userBalance.banco)}\`\n\n` +
                `**📊 TOTAL**\n` +
                `## ${formatCOP(total)}\n\n` +
                `**💳 PRODUCTO**\n` +
                `> ${ASSETS.EMOJIS.TARJETA} **Tarjeta:** \`VISA • ${userBalance.numeroTarjeta.slice(-4)}\`\n` +
                `*${ASSETS.SEPARATOR}*`
            )
            .setFooter({ text: `Consultado por: ${executor.tag}` })
            .setTimestamp();

        const actionRow = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId(`card_view_${target.id}`)
                .setLabel('Gestionar Tarjeta')
                .setEmoji(ASSETS.EMOJIS.TARJETA)
                .setStyle(ButtonStyle.Primary)
        );

        const response = await interaction.reply({ embeds: [mainEmbed], components: [actionRow], fetchReply: true });

        const collector = response.createMessageComponentCollector({ time: 60000 });

        collector.on('collect', async i => {
            if (i.user.id !== target.id && i.user.id !== executor.id) {
                return i.reply({ content: `❌ Solo **${nombreDisplay}** o el consultor (**${executor.username}**) pueden ver esta tarjeta.`, flags: [MessageFlags.Ephemeral] });
            }

            await i.deferReply({ flags: [MessageFlags.Ephemeral] });
            
            try {
                const canvas = createCanvas(2304, 1536);
                const ctx = canvas.getContext('2d');
                const baseImg = await loadImage(PATHS.TARJETA);
                ctx.drawImage(baseImg, 0, 0, 2304, 1536);
                
                ctx.font = 'bold 75px sans-serif';
                ctx.fillStyle = '#FFFFFF';
                ctx.fillText(nombreDisplay, 420, 1170); 

                ctx.font = 'bold 90px Courier New';
                ctx.fillStyle = '#FFFFFF';
                ctx.shadowColor = "black"; ctx.shadowBlur = 15;
                ctx.fillText(userBalance.numeroTarjeta, 420, 1000);

                const buffer = await canvas.toBuffer();
                const file = new AttachmentBuilder(buffer, { name: 'tarjeta.png' });

                const cardEmbed = new EmbedBuilder()
                    .setColor(ASSETS.COLOR)
                    .setTitle(`${ASSETS.EMOJIS.TARJETA} TU TARJETA DIGITAL`)
                    .setImage('attachment://tarjeta.png');

                await i.editReply({ embeds: [cardEmbed], files: [file] });
            } catch {
                await i.editReply({ content: '⚠️ Error al generar tarjeta.' });
            }
        });

        collector.on('end', () => {
            const disabledRow = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId('exp').setLabel('Sesión Finalizada').setEmoji('⏰').setStyle(ButtonStyle.Secondary).setDisabled(true)
            );
            interaction.editReply({ components: [disabledRow] }).catch(() => {});
        });
    }
};