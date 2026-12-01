const {
    SlashCommandBuilder,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    ActionRowBuilder,
    StringSelectMenuBuilder,
    StringSelectMenuOptionBuilder,
    EmbedBuilder,
    MessageFlags,
} = require('discord.js');
const fs = require('fs');
const path = require('path');
const { sincronizarVehiculosConWeb } = require('../mysql-helper');

const VEHICULOS_PATH = path.join(__dirname, '../data/vehiculos.json');
const INVENTARIO_PATH = path.join(__dirname, '../data/inventario.json');
const pendientesVehiculo = global.__pendientesVehiculo || (global.__pendientesVehiculo = new Map());

function leerLista(ruta) {
    if (!fs.existsSync(ruta)) return [];
    const texto = fs.readFileSync(ruta, 'utf8').trim();
    if (!texto) return [];
    const datos = JSON.parse(texto);
    return Array.isArray(datos) ? datos : Object.values(datos);
}

function normalizarPlaca(valor) {
    return String(valor || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function leerInventarios() {
    if (!fs.existsSync(INVENTARIO_PATH)) return {};
    try {
        const datos = JSON.parse(fs.readFileSync(INVENTARIO_PATH, 'utf8'));
        return datos && typeof datos === 'object' && !Array.isArray(datos) ? datos : {};
    } catch {
        return {};
    }
}

function vehiculosCompradosDe(discordId) {
    const inventarios = leerInventarios();
    const compras = Array.isArray(inventarios[String(discordId)]) ? inventarios[String(discordId)] : [];
    return compras.filter(compra => String(compra.tipo || '').toLowerCase() === 'vehiculo');
}

function descripcionVehiculo(compra) {
    const d = compra.detalles || {};
    const partes = [];
    if (d.clase) partes.push(d.clase);
    if (d.modelo) partes.push(String(d.modelo));
    if (d.combustible) partes.push(d.combustible);
    return partes.join(' • ').slice(0, 100) || 'Vehículo comprado en la tienda';
}

function guardarVehiculo(vehiculo) {
    const vehiculos = leerLista(VEHICULOS_PATH);
    if (vehiculos.some(item => normalizarPlaca(item.placa) === vehiculo.placa)) {
        throw new Error('La placa ya está registrada.');
    }
    vehiculos.push(vehiculo);
    fs.mkdirSync(path.dirname(VEHICULOS_PATH), { recursive: true });
    fs.writeFileSync(VEHICULOS_PATH, JSON.stringify(vehiculos, null, 2));
    return vehiculo;
}

function crearMenuVehiculos(interactionId, vehiculosComprados, inicio) {
    const opciones = vehiculosComprados.slice(inicio, inicio + 25).map((compra, indice) => new StringSelectMenuOptionBuilder()
        .setLabel(`${compra.emoji && !compra.emoji.startsWith('<') ? compra.emoji : '🚗'} ${compra.nombre}`.slice(0, 100))
        .setDescription(descripcionVehiculo(compra))
        .setValue(String(inicio + indice)));
    return new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
            .setCustomId(`registrar_vehiculo_modelo_${interactionId}_${inicio}`)
            .setPlaceholder(`👇 ELIGE EL VEHÍCULO (${inicio + 1}-${Math.min(inicio + 25, vehiculosComprados.length)})`)
            .addOptions(opciones),
    );
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('registrar-vehiculo')
        .setDescription('Registra una placa para uno de los vehículos que compraste en la tienda.'),

    async execute(interaction) {
        if (!interaction.inGuild()) {
            return interaction.reply({ content: '❌ Este comando solo puede usarse dentro del servidor.', flags: [MessageFlags.Ephemeral] });
        }

        const vehiculosComprados = vehiculosCompradosDe(interaction.user.id);
        if (!vehiculosComprados.length) {
            return interaction.reply({ content: '❌ No tienes vehículos comprados en la tienda. Compra uno con `/tienda` antes de registrar una placa.', flags: [MessageFlags.Ephemeral] });
        }

        const modal = new ModalBuilder()
            .setCustomId(`registrar_vehiculo_placa_${interaction.id}`)
            .setTitle('Registrar vehículo');
        const placa = new TextInputBuilder()
            .setCustomId('placa')
            .setLabel('Placa del vehículo')
            .setPlaceholder('Ejemplo: ABC123')
            .setStyle(TextInputStyle.Short)
            .setMinLength(3)
            .setMaxLength(8)
            .setRequired(true);
        modal.addComponents(new ActionRowBuilder().addComponents(placa));
        await interaction.showModal(modal);

        const enviado = await interaction.awaitModalSubmit({
            time: 120000,
            filter: modalInteraction => modalInteraction.customId === `registrar_vehiculo_placa_${interaction.id}` && modalInteraction.user.id === interaction.user.id,
        }).catch(() => null);
        if (!enviado) return;

        const placaNormalizada = normalizarPlaca(enviado.fields.getTextInputValue('placa'));
        if (!/^[A-Z0-9]{3,8}$/.test(placaNormalizada)) {
            return enviado.reply({ content: '❌ La placa debe tener entre 3 y 8 caracteres alfanuméricos.', flags: [MessageFlags.Ephemeral] });
        }

        if (leerLista(VEHICULOS_PATH).some(item => normalizarPlaca(item.placa) === placaNormalizada)) {
            return enviado.reply({ content: `❌ La placa **${placaNormalizada}** ya está registrada.`, flags: [MessageFlags.Ephemeral] });
        }

        pendientesVehiculo.set(enviado.id, {
            discordId: interaction.user.id,
            placa: placaNormalizada,
            vehiculosComprados,
            creadoEn: Date.now(),
        });

        const embed = new EmbedBuilder()
            .setColor(0x1976D2)
            .setTitle('🚗 Registrar vehículo')
            .setDescription(`**PASO 1 — PLACA:** ${placaNormalizada}\n\n**PASO 2 — VEHÍCULO:** selecciona ahora cuál de tus vehículos comprados en la tienda quieres asociar a esta placa. La placa no se guardará hasta que elijas uno.`)
            .setFooter({ text: 'Registro vehicular • Datos administrativos' });
        const filas = [];
        for (let inicio = 0; inicio < vehiculosComprados.length && filas.length < 5; inicio += 25) {
            filas.push(crearMenuVehiculos(enviado.id, vehiculosComprados, inicio));
        }
        const respuesta = await enviado.reply({ embeds: [embed], components: filas, flags: [MessageFlags.Ephemeral], fetchReply: true });
        const collector = respuesta.createMessageComponentCollector({ time: 120000 });
        collector.on('collect', async componente => {
            if (componente.user.id !== interaction.user.id || !componente.customId.startsWith(`registrar_vehiculo_modelo_${enviado.id}_`)) return;
            const pendiente = pendientesVehiculo.get(enviado.id);
            if (!pendiente || Date.now() - pendiente.creadoEn > 120000) {
                pendientesVehiculo.delete(enviado.id);
                return componente.reply({ content: '❌ El registro expiró. Ejecuta nuevamente el comando.', flags: [MessageFlags.Ephemeral] });
            }
            const compraElegida = pendiente.vehiculosComprados[Number(componente.values[0])];
            if (!compraElegida) return componente.reply({ content: '❌ Ese vehículo no está disponible.', flags: [MessageFlags.Ephemeral] });
            try {
                const vehiculo = guardarVehiculo({
                    id: `VEH-${Date.now()}`,
                    discordId: pendiente.discordId,
                    placa: pendiente.placa,
                    modelo: compraElegida.nombre,
                    itemId: compraElegida.itemId || null,
                    detalles: compraElegida.detalles || {},
                    registradoEn: new Date().toISOString(),
                });
                await sincronizarVehiculosConWeb(
                    pendiente.discordId,
                    leerLista(VEHICULOS_PATH).filter(item => String(item.discordId) === String(pendiente.discordId)),
                );
                pendientesVehiculo.delete(enviado.id);
                const confirmado = new EmbedBuilder()
                    .setColor(0x2E7D32)
                    .setTitle('✅ Vehículo registrado')
                    .setDescription('El vehículo quedó asociado a tu cédula y podrá ser validado al generar un comparendo.')
                    .addFields(
                        { name: 'Placa', value: vehiculo.placa, inline: true },
                        { name: 'Modelo', value: vehiculo.modelo, inline: true },
                    )
                    .setFooter({ text: 'Base de datos vehicular' });
                await componente.update({ embeds: [confirmado], components: [] });
                collector.stop('registrado');
            } catch (error) {
                console.error('[REGISTRAR VEHICULO]', error);
                await componente.reply({ content: '❌ No se pudo guardar el vehículo.', flags: [MessageFlags.Ephemeral] });
            }
        });
        collector.on('end', () => pendientesVehiculo.delete(enviado.id));
    },
};
