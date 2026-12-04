/**
 * /arresto — Registra un arresto con evidencia fotográfica en un solo paso.
 * Escribe en expediente_arrestos y expediente_antecedentes (tablas reales).
 */
const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const { pool } = require('../mysql-helper');

const DELITOS = [
  'AC-01 — Homicidio simple', 'AC-02 — Homicidio culposo', 'AC-03 — Lesiones personales graves',
  'AC-04 — Lesiones leves', 'AC-05 — Amenazas de muerte', 'AC-2.1 — Intento de homicidio',
  'AC-06 — Hurto simple', 'AC-07 — Hurto calificado', 'AC-08 — Estafa', 'AC-09 — Daño en bien ajeno',
  'AC-10 — Extorsión', 'AC-11 — Secuestro simple', 'AC-12 — Privación ilegal de la libertad',
  'AC-13 — Amenaza', 'AC-14 — Chantaje', 'AC-15 — Acoso', 'AC-16 — Porte ilegal de armas',
  'AC-17 — Fabricación o tráfico de armas', 'AC-18 — Explosivos no autorizados',
  'AC-19 — Concierto para delinquir', 'AC-20 — Perturbación del orden público', 'AC-21 — Cohecho',
  'AC-22 — Peculado', 'AC-23 — Abuso de autoridad', 'AC-24 — Prevaricato',
  'AC-25 — Falsedad en documento público', 'AC-26 — Conducción en estado de embriaguez',
  'AC-27 — Transporte de contrabando', 'AC-28 — Conducción temeraria',
  'AC-29 — Fuga en accidente de tránsito', 'AC-29.1 — Fuga de la justicia',
  'AC-30 — Transporte ilegal de armas o drogas', 'AC-31 — Tráfico de estupefacientes',
  'AC-32 — Porte de estupefacientes', 'AC-32.1 — Porte de prendas militares',
  'AC-33 — Cultivo ilícito', 'AC-34 — Distribución de drogas', 'AC-35 — Consumo en vía pública',
  'AC-36 — Acceso no autorizado a sistemas', 'AC-37 — Hurto de datos personales',
  'AC-38 — Estafa electrónica', 'AC-39 — Daño informático', 'AC-40 — Suplantación de identidad',
  'AC-41 — Desacato a la autoridad', 'AC-42 — Fuga de presos', 'AC-43 — Obstrucción a la justicia',
  'AC-44 — Soborno a testigos', 'AC-45 — Asociación ilícita',
];

module.exports = {
  data: new SlashCommandBuilder()
    .setName('arresto')
    .setDescription('Registra un arresto con evidencia fotográfica.')
    .addUserOption(o => o.setName('ciudadano').setDescription('Ciudadano arrestado').setRequired(true))
    .addStringOption(o => {
      o.setName('delitos').setDescription('Códigos de delitos separados por coma (ej. AC-01, AC-06)').setRequired(true);
      for (const d of DELITOS) o.addChoices({ name: d, value: d.split(' — ')[0] });
      return o;
    })
    .addAttachmentOption(o => o.setName('foto').setDescription('Evidencia fotográfica del arresto').setRequired(true))
    .addStringOption(o => o.setName('tiempo').setDescription('Tiempo de prisión (ej. 30 min, 2 horas)').setRequired(false)),

  async execute(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      const ciudadano = interaction.options.getUser('ciudadano', true);
      const codigos = interaction.options.getString('delitos', true).split(',').map(x => x.trim()).filter(Boolean);
      const foto = interaction.options.getAttachment('foto', true);
      const tiempo = interaction.options.getString('tiempo') || 'Sin determinar';
      if (!foto.contentType || !foto.contentType.startsWith('image/')) {
        return interaction.editReply({ content: '❌ La evidencia debe ser una imagen.' });
      }

      const [filas] = await pool.execute('SELECT nuip, nombre FROM usuarios WHERE discord_id = ? LIMIT 1', [ciudadano.id]);
      const nuip = filas[0]?.nuip || 'S/N';
      const nombre = filas[0]?.nombre || ciudadano.username;
      const registroId = `${ciudadano.id}-${Date.now()}`;
      const fecha = new Date();
      const payload = JSON.stringify({
        id: registroId, discordId: ciudadano.id, nuip, ciudadano: nombre,
        delitos: codigos.map(c => ({ delito: c })), tiempo,
        fecha: fecha.toISOString(), fotoUrl: foto.url, agente: interaction.user.id,
      });

      for (const tabla of ['expediente_arrestos', 'expediente_antecedentes']) {
        await pool.execute(
          `INSERT INTO ${tabla} (registro_id, discord_id, nuip, ciudadano, descripcion, fecha, estado, payload)
           VALUES (?, ?, ?, ?, ?, ?, 'activo', ?)`,
          [registroId, ciudadano.id, nuip, nombre, codigos.join(', '), fecha, payload],
        );
      }

      const embed = new EmbedBuilder()
        .setColor(0xe5484d)
        .setTitle('🚔 ARRESTO REGISTRADO')
        .setDescription(`**Ciudadano:** ${ciudadano}\n**NUIP:** ${nuip}\n**Delitos:** ${codigos.join(', ')}\n**Tiempo:** ${tiempo}\n**Agente:** ${interaction.user}`)
        .setImage(foto.url)
        .setTimestamp();
      return interaction.editReply({ embeds: [embed] });
    } catch (error) {
      console.error('[ARRESTO]', error.message);
      return interaction.editReply({ content: `❌ No se pudo registrar el arresto: ${error.message}` });
    }
  },
};
