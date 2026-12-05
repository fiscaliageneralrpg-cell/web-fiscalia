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
const { createCanvas, loadImage } = require('canvas');
const crypto = require('crypto');
const { pool } = require('../mysql-helper');

const NOMBRE_SERVIDOR = '「ME:RP」Medellín RP︱ER:LC';
const CANAL_USO = '1561032120531419206';
const CANAL_DESTINO = '1561032121123086447';
const ERLC_API = 'https://api.erlc.gg/v2/server';
const MAP_BASE = 'https://erlc-tools.com';
const MAP_PX = 29700;
const CROP = 900;
// Mismos tiles que el rastreador de policial.html (erlc-tools summer).
// Se elige el nivel más detallado donde el tile exista (meta.json present).
const NIVELES = [5, 4, 3, 2, 1, 0];
const GRID = { 0:1, 1:2, 2:4, 3:8, 4:15, 5:30 };

let cacheMapa = null;
let cacheMeta = null;
const cacheTiles = new Map();

async function cargarJSON(url) {
    const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error(`No se pudo cargar ${url}: ${r.status}`);
    return r.json();
}

/** Sacar coordenadas de cualquier forma en que vengan en la API. */
function extraerCoords(jugador) {
    const loc = jugador.Location || jugador;
    const lx = Number(loc.LocationX ?? loc.locationX ?? loc.x ?? jugador.LocationX);
    const lz = Number(loc.LocationZ ?? loc.locationZ ?? loc.z ?? jugador.LocationZ);
    if (!Number.isFinite(lx) || !Number.isFinite(lz)) return null;
    return { lx, lz };
}

function posicionAPIaPx(lx, lz) {
    // Misma conversión del rastreador de policial.html (erlc-tools.com/map-api).
    const mundoZ = -5426.232 + 2 * Number(lx || 0);
    const mundoX = 4641.842 - 2 * Number(lz || 0);
    return {
        X: (mundoZ + 5472) * 2.75,
        Y: 29700 - (mundoX + 6112) * 2.75,
    };
}

async function codigoPostalCercano(X, Y) {
    if (!cacheMapa) cacheMapa = await cargarJSON(`${MAP_BASE}/mapdata-summer.json`);
    let mejor = null, dist = Infinity;
    for (const p of (cacheMapa.postal || [])) {
        const px = p.p && p.p[0], py = p.p && p.p[1];
        if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
        const d = Math.hypot(px - X, py - Y);
        if (d < dist) { dist = d; mejor = p.t; }
    }
    return mejor || 'S/N';
}

async function cargarMeta() {
    if (!cacheMeta) cacheMeta = await cargarJSON(MAP_BASE + '/map-tiles/summer/meta.json');
    return cacheMeta;
}

function tileExiste(meta, z, x, y) {
    const grid = GRID[z];
    if (x < 0 || y < 0 || x >= grid || y >= grid) return false;
    const bitmap = meta.present && meta.present[String(z)];
    if (!bitmap) return true;
    return bitmap[y * grid + x] === '1';
}

async function cargarTile(z, x, y) {
    const clave = z + '/' + x + '_' + y;
    if (cacheTiles.has(clave)) return cacheTiles.get(clave);
    const url = MAP_BASE + '/map-tiles/summer/z' + z + '/' + x + '_' + y + '.webp';
    const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (!r.ok) { console.warn('[ENTORNO] HTTP', r.status, url); return null; }
    const buf = Buffer.from(await r.arrayBuffer());
    const img = await loadImage(buf);
    if (cacheTiles.size > 40) cacheTiles.clear();
    cacheTiles.set(clave, img);
    return img;
}

/** Busca el mejor nivel: z5 (más detalle) primero, baja hasta z0. */
async function elegirNivel(izq, arr) {
    const meta = await cargarMeta().catch((e) => { console.warn('[ENTORNO] meta:', e.message); return null; });
    for (const z of NIVELES) {
        const tam = 990 * Math.pow(2, 5 - z);
        const grid = GRID[z];
        const x0 = Math.floor(izq / tam), x1 = Math.floor((izq + CROP) / tam);
        const y0 = Math.floor(arr / tam), y1 = Math.floor((arr + CROP) / tam);
        if (x0 < 0 || y0 < 0 || x1 >= grid || y1 >= grid) continue;
        let ok = true;
        for (let ty = y0; ty <= y1 && ok; ty++) {
            for (let tx = x0; tx <= x1; tx++) {
                if (!meta || tileExiste(meta, z, tx, ty)) continue;
                ok = false; break;
            }
        }
        if (ok) {
            console.log('[ENTORNO] nivel elegido z' + z + ' tilePx=' + tam + ' tiles=' + ((x1-x0+1)*(y1-y0+1)));
            return { z, tam, grid };
        }
    }
    return null;
}

async function generarMapaEntorno(lx, lz) {
    const { X, Y } = posicionAPIaPx(lx, lz);
    const postal = await codigoPostalCercano(X, Y);
    const canvas = createCanvas(CROP, CROP);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#0b1b23';
    ctx.fillRect(0, 0, CROP, CROP);
    const izq = Math.max(0, Math.min(MAP_PX - CROP, Math.round(X - CROP / 2)));
    const arr = Math.max(0, Math.min(MAP_PX - CROP, Math.round(Y - CROP / 2)));
    const nivel = await elegirNivel(izq, arr);
    let dibujados = 0;
    if (nivel) {
        const { tam, grid } = nivel;
        const x0 = Math.floor(izq / tam), x1 = Math.floor((izq + CROP) / tam);
        const y0 = Math.floor(arr / tam), y1 = Math.floor((arr + CROP) / tam);
        for (let ty = y0; ty <= y1; ty++) {
            for (let tx = x0; tx <= x1; tx++) {
                const img = await cargarTile(nivel.z, tx, ty).catch(() => null);
                if (!img) continue;
                ctx.drawImage(img, tx * tam - izq, ty * tam - arr, tam, tam);
                dibujados++;
            }
        }
    }
    console.log('[ENTORNO] mapa X=' + Math.round(X) + ' Y=' + Math.round(Y) + ' postal=' + postal + ' tiles=' + dibujados);
    const cx = X - izq, cy = Y - arr;
    ctx.beginPath(); ctx.arc(cx, cy, 18, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(229,72,77,0.95)'; ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = '#ffffff'; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.font = 'bold 26px sans-serif';
    const texto = 'CP ' + postal;
    const w = ctx.measureText(texto).width;
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillRect(Math.min(CROP - w - 24, Math.max(8, cx + 22)), Math.max(8, cy - 34), w + 16, 34);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(texto, Math.min(CROP - w - 16, Math.max(16, cx + 30)), Math.max(32, cy - 10));
    return { buffer: canvas.toBuffer('image/png'), postal };
}

function bloquearMarkdown(valor) {
    return String(valor ?? 'No especificado').trim().replace(/```/g, '``\u200b`');
}

function containerReporte(datos, reporteId) {
    return new ContainerBuilder()
        .setAccentColor(0x6f42c1)
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(`## 🚨 NUEVO ENTORNO REGISTRADO\n### ${NOMBRE_SERVIDOR}`))
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(
            `> **ID:** \`${reporteId}\`\n> **Ciudadano:** \`${bloquearMarkdown(datos.roblox)}\`\n` +
            `> **Código postal:** \`${bloquearMarkdown(datos.postal)}\`\n> **Categoría:** \`${bloquearMarkdown(datos.categoria)}\`\n> **Equipo ER:LC:** \`${bloquearMarkdown(datos.equipo)}\``,
        ))
        .addSeparatorComponents(new SeparatorBuilder().setSpacing(1).setDivider(true))
        .addTextDisplayComponents(new TextDisplayBuilder().setContent('**__ACCIÓN__**'))
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(`\`\`\`${bloquearMarkdown(datos.accion)}\`\`\``))
        .addTextDisplayComponents(new TextDisplayBuilder().setContent('**__DESCRIPCIÓN__**'))
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(`\`\`\`${bloquearMarkdown(datos.descripcion)}\`\`\``))
        .addSeparatorComponents(new SeparatorBuilder().setSpacing(1).setDivider(true))
        .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(
            new MediaGalleryItemBuilder().setURL('attachment://mapa-entorno.png').setDescription('Ubicación en el mapa de ER:LC'),
        ))
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(
            `*${NOMBRE_SERVIDOR} • Registro de entorno • <t:${Math.floor(Date.now() / 1000)}:T>*`,
        ));
}

function containerSimple(titulo, texto, color) {
    return new ContainerBuilder().setAccentColor(color)
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(`## ${titulo}\n### ${NOMBRE_SERVIDOR}`))
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(texto));
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('entorno')
        .setDescription('Reporta un entorno usando tu ubicación real en ER:LC.')
        .addStringOption((o) => o.setName('categoria').setDescription('Categoría del suceso.').setRequired(true)
            .addChoices(
                { name: '🚗 Vehículos', value: 'Vehículos' }, { name: '🔫 Armas', value: 'Armas' },
                { name: '⛓️ Secuestros', value: 'Secuestros' }, { name: '💰 Robos', value: 'Robos' },
                { name: '👕 Ropa', value: 'Ropa' }, { name: '📄 Documentos', value: 'Documentos' },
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

        if (interaction.channelId !== CANAL_USO) return fallar(`Este comando solo puede usarse en <#${CANAL_USO}>.`);
        try {
            const [filas] = await pool.execute('SELECT roblox_name FROM usuarios WHERE discord_id = ? LIMIT 1', [interaction.user.id]);
            if (!filas.length) return fallar('No tienes una cédula registrada en la base de datos.');
            const roblox = String(filas[0].roblox_name || '').trim();
            if (!roblox) return fallar('Tu cédula no tiene un usuario de Roblox registrado.');

            const clave = String(process.env.ERLC_SERVER_KEY || '').trim();
            if (!clave) return fallar('Falta ERLC_SERVER_KEY en el servidor.');
            const r = await fetch(`${ERLC_API}?Players=true`, {
                headers: { 'server-key': clave, Accept: 'application/json' },
                signal: AbortSignal.timeout(12000),
            });
            const datosApi = await r.json().catch(() => ({}));
            if (!r.ok) return fallar(`La API de ER:LC respondió ${r.status}.`);
            const jugadores = Array.isArray(datosApi.Players) ? datosApi.Players : [];
            const buscado = roblox.toLowerCase();
            const jugador = jugadores.find((p) => String(String(p.Player || '').split(':')[0] || '').trim().toLowerCase() === buscado);
            if (!jugador) return fallar(`**${roblox}** no está conectado al servidor de ER:LC.`);
            console.log('[ENTORNO] Location cruda:', JSON.stringify(jugador.Location));
            const coords = extraerCoords(jugador);
            if (!coords) return fallar('La API no reporta coordenadas válidas para tu jugador. Revisa la consola.');

            const mapa = await generarMapaEntorno(coords.lx, coords.lz);
            const reporteId = crypto.randomBytes(4).toString('hex').toUpperCase();
            const datos = {
                roblox, postal: mapa.postal,
                categoria: interaction.options.getString('categoria', true),
                accion: interaction.options.getString('accion', true),
                descripcion: interaction.options.getString('descripcion', true),
                equipo: String(jugador.Team || 'Civilian'),
            };
            const canal = await interaction.client.channels.fetch(CANAL_DESTINO).catch(() => null);
            if (!canal || !canal.isTextBased?.() || typeof canal.send !== 'function') return fallar(`No pude acceder a <#${CANAL_DESTINO}>.`);
            await canal.send({
                components: [containerReporte(datos, reporteId)], content: '',
                files: [new AttachmentBuilder(mapa.buffer, { name: 'mapa-entorno.png' })],
                flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] },
            });
            return interaction.editReply({
                components: [containerSimple('✅ ENTORNO REGISTRADO',
                    `**Ciudadano:** ${roblox}\n**Código postal:** ${mapa.postal}\n**Equipo:** ${datos.equipo}\n**ID:** \`${reporteId}\``, 0x2ecc71)],
                content: '', flags: MessageFlags.IsComponentsV2,
            }).catch(() => {});
        } catch (error) {
            console.error('[ENTORNO]', error);
            return fallar(`Error: ${error.message}`);
        }
    },
};
