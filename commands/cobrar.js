/**
 * /cobrar — lee trabajos de la tabla `trabajos` y acredita en `saldos`.
 * Sin archivos ni bot_data_archivos: tablas reales compartidas con la web.
 */
const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const { pool } = require('../mysql-helper');

const ASSETS = {
  LOGO: 'https://images-ext-1.discordapp.net/external/qCiajdFJYhtqMtSlgNAdxyew_aicx8akS9vNh92Gslk/%3Fq%3Dtbn%3AANd9GcRGNGdbqsun1jR_HaStAiMjCxRHj68WLGTl3-_5574erg%26s%3D10/https/encrypted-tbn0.gstatic.com/images',
  COLOR: 0x7000FF,
  SEPARATOR: '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
  EMOJIS: { APP: '<:1098078918344450058:1549031700154286153>', MANO: '<:1507414692992127118:1549032826328850493>' }
};

const formatCOP = (v) => new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(v);
const tiempoAMS = (tiempo, unidad) => {
  switch (unidad) {
    case 'minutos': return tiempo * 60 * 1000;
    case 'horas': return tiempo * 60 * 60 * 1000;
    case 'dias': return tiempo * 24 * 60 * 60 * 1000;
    default: return 0;
  }
};

module.exports = {
  data: new SlashCommandBuilder()
    .setName('cobrar')
    .setDescription('Reclama los honorarios acumulados de tus puestos de trabajo activos.'),

  async execute(interaction) {
    await interaction.deferReply();
    const userId = interaction.user.id;

    try {
      const [trabajos] = await pool.execute('SELECT * FROM trabajos');
      const misTrabajos = trabajos.filter(t => interaction.member.roles.cache.has(String(t.rol_id)));

      if (!misTrabajos.length) {
        return interaction.editReply({ content: '❌ **Transferencia Fallida:** No cuentas con ningún rol de contratación vinculado a la red central de nóminas.' });
      }

      const [cooldownsFilas] = await pool.execute('SELECT id, time FROM bot_cooldowns_trabajo');
      const cooldowns = new Map(cooldownsFilas.map(c => [String(c.id), Number(c.time)]));

      let total = 0;
      const pagados = [];
      const espera = [];
      const ahora = Date.now();

      for (const job of misTrabajos) {
        const key = `${userId}_${job.rol_id}`;
        const last = cooldowns.get(key) || 0;
        const wait = tiempoAMS(Number(job.tiempo) || 0, job.unidad);
        if (last && last + wait > ahora) {
          const seg = Math.floor((last + wait - ahora) / 1000);
          const h = Math.floor(seg / 3600), m = Math.floor((seg % 3600) / 60), s = seg % 60;
          espera.push(`• **${job.rol_nombre}**: \`⏳ En espera por ${h}h ${m}m ${s}s\``);
          continue;
        }
        total += Number(job.pago) || 0;
        pagados.push(`• **${job.rol_nombre}**: \`+ ${formatCOP(Number(job.pago) || 0)}\``);
        cooldowns.set(key, ahora);
        await pool.execute(
          `INSERT INTO bot_cooldowns_trabajo (id, time) VALUES (?, ?)
           ON DUPLICATE KEY UPDATE time = VALUES(time)`,
          [key, ahora],
        );
      }

      if (total > 0) {
        await pool.execute(
          `INSERT INTO saldos (discord_id, billetera, banco, actualizado_en)
           VALUES (?, 0, ?, NOW())
           ON DUPLICATE KEY UPDATE banco = banco + VALUES(banco), actualizado_en = NOW()`,
          [String(userId), total],
        );
      }

      const color = total > 0 ? ASSETS.COLOR : 0xE74C3C;
      const embed = new EmbedBuilder()
        .setColor(color)
        .setAuthor({ name: 'NEQUI BANCO | EXTRACTO DIGITAL', iconURL: ASSETS.LOGO })
        .setTitle(`${ASSETS.EMOJIS.APP} COMPROBANTE DE DISPERSIÓN`)
        .setThumbnail(ASSETS.LOGO)
        .setDescription(`*${ASSETS.SEPARATOR}*\n**Beneficiario:** ${interaction.user.toString()}\n*${ASSETS.SEPARATOR}*`)
        .setTimestamp()
        .setFooter({ text: 'Certificación de Fondos Digitales • Medellín RP' });
      if (pagados.length) embed.addFields({ name: '✅ MOVIMIENTOS ACREDITADOS', value: pagados.join('\n'), inline: false });
      if (espera.length) embed.addFields({ name: '⏳ EN COOLDOWN', value: espera.join('\n'), inline: false });
      embed.addFields({ name: '💰 TOTAL ACREDITADO', value: `\`${formatCOP(total)}\``, inline: false });

      return interaction.editReply({ embeds: [embed] });
    } catch (error) {
      console.error('[COBRAR]', error.message);
      return interaction.editReply({ content: `❌ No se pudo procesar el cobro: ${error.message}` });
    }
  },
};
