/**
 * Genera un mapa de ER:LC (tiles de erlc-tools) con un punto marcando la
 * posición del jugador y el código postal más cercano.
 * No depende de archivos locales: descarga tiles y datos a petición (cache en memoria).
 */
const { createCanvas, loadImage } = require("canvas");

const BASE = "https://erlc-tools.com";
const MAP_PX = 29700;
const TILE = 990; // z5 = resolución máxima
const GRID = 30;
const CROP = 900; // tamaño de la imagen final

let cacheMapa = null;      // mapdata-summer.json
let cacheMeta = null;      // meta.json
const cacheTiles = new Map();

async function cargarJSON(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`No se pudo cargar ${url}: ${r.status}`);
  return r.json();
}

async function obtenerMapa() {
  if (!cacheMapa) cacheMapa = await cargarJSON(`${BASE}/mapdata-summer.json`);
  return cacheMapa;
}

async function obtenerMeta() {
  if (!cacheMeta) cacheMeta = await cargarJSON(`${BASE}/map-tiles/summer/meta.json`);
  return cacheMeta;
}

/** Convertir posición de la API de ER:LC a píxeles del mapa summer. */
function posicionAPIaPx(locationX, locationZ) {
  return {
    X: 5.5 * Number(locationX) + 125.9,
    Y: 5.5 * Number(locationZ) + 126.9,
  };
}

/** Código postal más cercano al punto (distancia euclidiana en px del mapa). */
async function codigoPostalCercano(X, Y) {
  const mapa = await obtenerMapa();
  let mejor = null, dist = Infinity;
  for (const p of (mapa.postal || [])) {
    const px = p.p && p.p[0], py = p.p && p.p[1];
    if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
    const d = Math.hypot(px - X, py - Y);
    if (d < dist) { dist = d; mejor = p.t; }
  }
  return mejor || "S/N";
}

async function cargarTile(z, x, y) {
  const clave = `${z}/${x}_${y}`;
  if (cacheTiles.has(clave)) return cacheTiles.get(clave);
  const url = `${BASE}/map-tiles/summer/z${z}/${x}_${y}.webp`;
  const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!r.ok) return null;
  const img = await loadImage(Buffer.from(await r.arrayBuffer()));
  if (cacheTiles.size > 120) cacheTiles.clear();
  cacheTiles.set(clave, img);
  return img;
}

/** Genera un PNG con el mapa recortado alrededor del punto y un marcador rojo. */
async function generarMapaEntorno(locationX, locationZ) {
  const { X, Y } = posicionAPIaPx(locationX, locationZ);
  const postal = await codigoPostalCercano(X, Y);

  const canvas = createCanvas(CROP, CROP);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#0b1b23";
  ctx.fillRect(0, 0, CROP, CROP);

  // Centro del recorte = posición del jugador
  const izq = Math.max(0, Math.min(MAP_PX - CROP, Math.round(X - CROP / 2)));
  const arr = Math.max(0, Math.min(MAP_PX - CROP, Math.round(Y - CROP / 2)));

  // Tiles que intersectan el recorte (z5: 990 px por tile)
  const x0 = Math.floor(izq / TILE), x1 = Math.floor((izq + CROP) / TILE);
  const y0 = Math.floor(arr / TILE), y1 = Math.floor((arr + CROP) / TILE);

  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (tx < 0 || ty < 0 || tx >= GRID || ty >= GRID) continue;
      const img = await cargarTile(5, tx, ty).catch(() => null);
      if (!img) continue;
      const dx = tx * TILE - izq;
      const dy = ty * TILE - arr;
      ctx.drawImage(img, dx, dy, TILE, TILE);
    }
  }

  // Punto rojo en el centro
  const cx = X - izq, cy = Y - arr;
  ctx.beginPath();
  ctx.arc(cx, cy, 18, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(229,72,77,0.95)";
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 5, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();

  // Etiqueta del código postal
  ctx.font = "bold 26px sans-serif";
  const texto = `CP ${postal}`;
  const w = ctx.measureText(texto).width;
  ctx.fillStyle = "rgba(0,0,0,0.75)";
  ctx.fillRect(Math.min(CROP - w - 24, Math.max(8, cx + 22)), Math.max(8, cy - 34), w + 16, 34);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(texto, Math.min(CROP - w - 16, Math.max(16, cx + 30)), Math.max(32, cy - 10));

  return { buffer: canvas.toBuffer("image/png"), postal, X, Y };
}

module.exports = { generarMapaEntorno, posicionAPIaPx, codigoPostalCercano };
