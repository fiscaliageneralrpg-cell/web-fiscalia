const { 
    SlashCommandBuilder, 
    EmbedBuilder, 
    MessageFlags 
} = require('discord.js');
const fs = require('fs');
const path = require('path');

const ADMIN_ROLE_ID = '1510018366964891829';
const LOG_CHANNEL_ID = '1576771860454965428';

const PATHS = {
    SALDO: path.join(__dirname, '..', 'data', 'saldo.json')
};

const UI = {
    LOGO: 'https://images-ext-1.discordapp.net/external/qCiajdFJYhtqMtSlgNAdxyew_aicx8akS9vNh92Gslk/%3Fq%3Dtbn%3AANd9GcRGNGdbqsun1jR_HaStAiMjCxRHj68WLGTl3-_5574erg%26s%3D10/https/encrypted-tbn0.gstatic.com/images',
    COLOR: 0xFF0000,
    BAR: '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
    EMOJIS: {
        APP: '<:images2:1517323694773370901>',
        MANO: '<:1512526174033805523:1517323397301010645>',
        SUCCESS: '✅',
        ERROR: '❌',
        NOTIFY: '🔔'
    }
};

function loadDB(f) {
    try {
        if (!fs.existsSync(f)) return [];
        const d = JSON.parse(fs.readFileSync(f, 'utf8'));
        return Array.isArray(d) ? d : [];
    } catch { return []; }
}

const fCOP = (n) => new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(n);

module.exports = {
    data: new SlashCommandBuilder()
        .setName('remove-money')
        .setDescription('Retira fondos a un usuario (Solo Staff).')
        .addUserOption(opt => opt.setName('usuario').setDescription('Usuario objetivo.').setRequired(true))
        .addStringOption(opt => opt.setName('tipo').setDescription('¿De dónde retirar?').setRequired(true).addChoices(
            { name: 'Mano (Billetera)', value: 'billetera' },
            { name: 'Nequi (Banco)', value: 'banco' }
        ))
        .addIntegerOption(opt => opt.setName('monto').setDescription('Cantidad a retirar.').setRequired(true).setMinValue(1)),

    async execute(interaction) {
        if (!interaction.member.roles.cache.has(ADMIN_ROLE_ID)) {
            return interaction.reply({ content: `${UI.EMOJIS.ERROR} **ACCESO DENEGADO.**`, flags: [MessageFlags.Ephemeral] });
        }

        const target = interaction.options.getUser('usuario');
        const type = interaction.options.getString('tipo');
        const amount = interaction.options.getInteger('monto');

        let balances = loadDB(PATHS.SALDO);
        let idx = balances.findIndex(b => b.discordId === target.id || b.id === target.id || b._id === target.id);

        // Bloqueo si el usuario objetivo no existe en la base de datos
        if (idx === -1) {
            return interaction.reply({ 
                content: `${UI.EMOJIS.ERROR} No puedes removerle dinero a **${target.username}** ya que no tiene una cuenta Nequi activa. Dile que cree su cuenta usando el comando \`/saldo\`.`, 
                flags: [MessageFlags.Ephemeral] 
            });
        }

        if (balances[idx][type] < amount) {
            return interaction.reply({ content: `${UI.EMOJIS.ERROR} **Error:** Fondos insuficientes en la cuenta del usuario.`, flags: [MessageFlags.Ephemeral] });
        }

        balances[idx][type] -= amount;
        fs.writeFileSync(PATHS.SALDO, JSON.stringify(balances, null, 4));

        const mainEmbed = new EmbedBuilder()
            .setColor(UI.COLOR)
            .setAuthor({ name: 'SISTEMA CENTRAL | RETIRO DE FONDOS', iconURL: UI.LOGO })
            .setTitle(`${UI.EMOJIS.SUCCESS} Transacción Completada`)
            .setDescription(`Se han descontado \`${fCOP(amount)}\` de la cuenta de **${target.username}**.`)
            .setFooter({ text: `Admin: ${interaction.user.tag}` })
            .setTimestamp();

        await interaction.reply({ embeds: [mainEmbed] });

        const dmEmbed = new EmbedBuilder()
            .setColor(UI.COLOR)
            .setAuthor({ name: 'NEQUI | NOTIFICACIÓN DE SALDO', iconURL: UI.LOGO })
            .setThumbnail(UI.LOGO)
            .setTitle(`${UI.EMOJIS.NOTIFY} Actualización de Fondos`)
            .setDescription(
                `Un administrador ha realizado un descuento en tu cuenta.\n` +
                `*${UI.BAR}*\n\n` +
                `**DETALLES**\n` +
                `> **Monto Descontado:** \`${fCOP(amount)}\`\n` +
                `> **Origen:** ${type === 'billetera' ? UI.EMOJIS.MANO + ' Mano' : UI.EMOJIS.APP + ' Nequi'}\n\n` +
                `**TU NUEVO BALANCE**\n` +
                `\`\`\`ansi\n` +
                `\u001b[1;35mMano:\u001b[0m   ${fCOP(balances[idx].billetera)}\n` +
                `\u001b[1;34mNequi:\u001b[0m  ${fCOP(balances[idx].banco)}\n` +
                `\`\`\`\n` +
                `*${UI.BAR}*`
            )
            .setFooter({ text: 'Seguridad Nequi • Tu plata a tu ritmo' });

        try {
            await target.send({ embeds: [dmEmbed] });
        } catch {
            console.log(`No se pudo enviar MD a ${target.tag}`);
        }

        const logChannel = interaction.guild.channels.cache.get(LOG_CHANNEL_ID);
        if (logChannel) {
            const logEmbed = new EmbedBuilder()
                .setColor(UI.COLOR)
                .setAuthor({ name: 'LOGS | ADMINISTRACIÓN FINANCIERA', iconURL: UI.LOGO })
                .setTitle('🛡️ Registro de Deducción de Fondos')
                .addFields(
                    { name: '👤 Administrador', value: `${interaction.user.tag} (\`${interaction.user.id}\`)`, inline: true },
                    { name: '👤 Usuario Objetivo', value: `${target.tag} (\`${target.id}\`)`, inline: true },
                    { name: '💰 Monto', value: `\`${fCOP(amount)}\``, inline: true },
                    { name: '📍 Origen', value: type.toUpperCase(), inline: true }
                )
                .setTimestamp();
            
            await logChannel.send({ embeds: [logEmbed] });
        }
    }
};