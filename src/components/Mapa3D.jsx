// ============================================================
//  Mapa3D.jsx — Mapa de municipios en relieve (Canvas 2D, sin librerías)
//
//  Convive con MapaPoligonos (Leaflet). Se activa con `?mapa=3d`.
//  Cada municipio es un prisma cuya altura sale del puntaje que llega en
//  `municipios[].puntaje_global` (App ya reemplaza ese campo por la
//  categoría elegida en las pills). Color: la MISMA escala del mapa actual
//  (`lib/escalaColor.js`). Sin puntaje → chato con trama gris.
//
//  Referencia visual: docs/referencia/maqueta-mapa-3d.html
// ============================================================
import { useEffect, useRef, useState } from 'react';
import { puntajeARgb } from '../lib/escalaColor';

// ── Parámetros de la vista ───────────────────────────────────
const ROT_INICIAL  = -0.32;   // giro (rad)
const TILT_INICIAL = 0.95;    // inclinación (rad) ≈ 54°
const ALTURA_BASE  = 8;       // en unidades del lienzo (ancho = 1000)
const ALTURA_MAX   = 78;
const ALTURA_SIN_DATOS = 3;
const TOLERANCIA_SIMPLIFICACION = 0.6; // ≈ 90 m

// Alturas: base + (puntaje / 5) × máx. La escala del sitio es 0–5.
function alturaDe(puntaje) {
  if (!puntaje) return ALTURA_SIN_DATOS;
  return ALTURA_BASE + Math.min(Math.max(puntaje / 5, 0), 1) * ALTURA_MAX;
}

// Quita tildes y normaliza para comparar nombres (igual que MapaPoligonos)
function normalizar(str) {
  return str?.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\./g, '').toLowerCase().trim() || '';
}

// ── Geometría ────────────────────────────────────────────────
// Douglas–Peucker iterativo sobre un anillo [[x,y],...]
function simplificar(pts, eps) {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const pila = [[0, pts.length - 1]];
  const eps2 = eps * eps;
  while (pila.length) {
    const [a, b] = pila.pop();
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    let md = 0, mi = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = pts[i];
      let t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = ax + t * dx - px, ey = ay + t * dy - py, d = ex * ex + ey * ey;
      if (d > md) { md = d; mi = i; }
    }
    if (md > eps2) { keep[mi] = 1; pila.push([a, mi], [mi, b]); }
  }
  const out = pts.filter((_, i) => keep[i]);
  return out.length >= 4 ? out : pts;
}

function areaAnillo(r) {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]);
  return Math.abs(a / 2);
}

function puntoEnAnillo(x, y, r) {
  let dentro = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

function distBorde2(x, y, r) {
  let md = Infinity;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [ax, ay] = r[j], [bx, by] = r[i];
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    let t = L ? ((x - ax) * dx + (y - ay) * dy) / L : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = ax + t * dx - x, ey = ay + t * dy - y, d = ex * ex + ey * ey;
    if (d < md) md = d;
  }
  return md;
}

// "Centro visual": el punto de una grilla, dentro del anillo, más alejado del
// borde. Evita etiquetas afuera en municipios cóncavos (Tigre, Campana…).
function centroVisual(r) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  let mejor = [(x0 + x1) / 2, (y0 + y1) / 2], md = -1;
  const N = 16;
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
    const x = x0 + ((x1 - x0) * i) / N, y = y0 + ((y1 - y0) * j) / N;
    if (!puntoEnAnillo(x, y, r)) continue;
    const d = distBorde2(x, y, r);
    if (d > md) { md = d; mejor = [x, y]; }
  }
  return mejor;
}

// GeoJSON (lon/lat WGS84) → anillos en un lienzo de 1000 de ancho, con
// corrección de latitud (equirectangular centrada en el AMBA).
function prepararGeometria(geojson) {
  const k = Math.cos((-34.6 * Math.PI) / 180);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const crudos = geojson.features.map(f => {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    const anillos = polys.map(p => p[0].map(([lon, lat]) => {
      const x = lon * k, y = -lat;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      return [x, y];
    }));
    return { nombreGeo: f.properties.departamento, anillos };
  });
  const s = 1000 / (x1 - x0);
  const W = 1000, H = (y1 - y0) * s;
  const munis = crudos.map(({ nombreGeo, anillos }) => {
    const rings = anillos.map(r => simplificar(r.map(([x, y]) => [(x - x0) * s, (y - y0) * s]), TOLERANCIA_SIMPLIFICACION));
    let area = 0, mayor = rings[0];
    for (const r of rings) { const a = areaAnillo(r); area += a; if (a > areaAnillo(mayor)) mayor = r; }
    const [cx, cy] = centroVisual(mayor);
    return { nombreGeo, clave: normalizar(nombreGeo), rings, area, cx, cy, h: ALTURA_SIN_DATOS, ht: ALTURA_SIN_DATOS };
  });
  return { W, H, munis };
}

// ── Componente ───────────────────────────────────────────────
export default function Mapa3D({ municipios, onSeleccionar }) {
  const canvasRef = useRef(null);
  const geoRef    = useRef(null);   // { W, H, munis }
  const vistaRef  = useRef({ rot: ROT_INICIAL, tilt: TILT_INICIAL, W: 0, H: 0, DPR: 1, S: 1, OX: 0, OY: 0 });
  const topsRef   = useRef([]);     // para detectar qué municipio se toca
  const datosRef  = useRef(new Map()); // clave normalizada → fila de `municipios`
  const hatchRef  = useRef(null);
  const [listo, setListo] = useState(false);

  // 📥 GeoJSON
  useEffect(() => {
    let vivo = true;
    fetch('/municipios-amba.geojson')
      .then(res => res.json())
      .then(data => { if (vivo) { geoRef.current = prepararGeometria(data); setListo(true); } })
      .catch(err => console.error('Error al cargar el GeoJSON:', err));
    return () => { vivo = false; };
  }, []);

  // ── Proyección ──
  function encuadrar() {
    const v = vistaRef.current, g = geoRef.current;
    if (!g || !v.W) return;
    const CX = g.W / 2, CY = g.H / 2;
    const c = Math.cos(v.rot), s = Math.sin(v.rot), ct = Math.cos(v.tilt);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const m of g.munis) for (const r of m.rings) for (let i = 0; i < r.length; i += 2) {
      const x = r[i][0] - CX, y = r[i][1] - CY;
      const xr = x * c - y * s, yr = (x * s + y * c) * ct;
      if (xr < x0) x0 = xr; if (xr > x1) x1 = xr; if (yr < y0) y0 = yr; if (yr > y1) y1 = yr;
    }
    const pad = v.W < 600 ? 8 : 32;
    const topPad = Math.sin(v.tilt) * (ALTURA_BASE + ALTURA_MAX);
    v.S  = Math.min((v.W - pad * 2) / (x1 - x0), (v.H - pad * 2) / (y1 - y0 + topPad));
    v.OX = v.W / 2 - ((x0 + x1) / 2) * v.S;
    v.OY = v.H / 2 - ((y0 + y1) / 2) * v.S + (topPad * v.S) / 2;
  }

  // Proyecta un punto del lienzo a pantalla en z = 0. La altura solo
  // desplaza en vertical (−z·S·sen(tilt)), así que un mismo Path2D sirve
  // para el piso, las paredes y la tapa con un translate.
  function caminoPiso(m) {
    const v = vistaRef.current, g = geoRef.current;
    const CX = g.W / 2, CY = g.H / 2;
    const c = Math.cos(v.rot), s = Math.sin(v.rot), ct = Math.cos(v.tilt);
    const p = new Path2D();
    for (const r of m.rings) {
      for (let i = 0; i < r.length; i++) {
        const x = r[i][0] - CX, y = r[i][1] - CY;
        const X = v.OX + (x * c - y * s) * v.S;
        const Y = v.OY + (x * s + y * c) * v.S * ct;
        if (i) p.lineTo(X, Y); else p.moveTo(X, Y);
      }
      p.closePath();
    }
    return p;
  }

  function proyectar(x, y, z) {
    const v = vistaRef.current, g = geoRef.current;
    const c = Math.cos(v.rot), s = Math.sin(v.rot);
    x -= g.W / 2; y -= g.H / 2;
    return [v.OX + (x * c - y * s) * v.S, v.OY + (x * s + y * c) * v.S * Math.cos(v.tilt) - z * v.S * Math.sin(v.tilt)];
  }

  function trama(ctx) {
    if (hatchRef.current) return hatchRef.current;
    const c = document.createElement('canvas');
    c.width = c.height = 8;
    const g = c.getContext('2d');
    g.fillStyle = '#E9E6E2'; g.fillRect(0, 0, 8, 8);
    g.strokeStyle = '#CCCCCC'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, 8); g.lineTo(8, 0); g.moveTo(-2, 2); g.lineTo(2, -2); g.moveTo(6, 10); g.lineTo(10, 6); g.stroke();
    return (hatchRef.current = ctx.createPattern(c, 'repeat'));
  }

  // ── Dibujo ──
  function dibujar() {
    const cv = canvasRef.current, g = geoRef.current, v = vistaRef.current;
    if (!cv || !g || !v.W) return;
    const ctx = cv.getContext('2d');
    const { DPR, W, H, S } = v;
    const sinT = Math.sin(v.tilt);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // Fondo claro (tonos del sitio)
    const fondo = ctx.createRadialGradient(W / 2, H * 0.55, 10, W / 2, H * 0.55, Math.max(W, H) * 0.75);
    fondo.addColorStop(0, '#FFFFFF');
    fondo.addColorStop(1, '#F3F0EC');
    ctx.fillStyle = fondo;
    ctx.fillRect(0, 0, W, H);

    const pisos = new Map();
    for (const m of g.munis) pisos.set(m, caminoPiso(m));

    // Sombra suave en el piso: un solo fill fuera de pantalla cuyo shadow
    // cae en su lugar (no usa ctx.filter, que Safari iOS no soporta bien).
    const todo = new Path2D();
    for (const p of pisos.values()) todo.addPath(p);
    const LEJOS = 20000;
    ctx.save();
    ctx.translate(-LEJOS, 0);
    ctx.shadowColor   = 'rgba(60, 45, 30, 0.22)';
    ctx.shadowBlur    = 14 * DPR;
    ctx.shadowOffsetX = (LEJOS + 8) * DPR;
    ctx.shadowOffsetY = 12 * DPR;
    ctx.fillStyle = '#000';
    ctx.fill(todo);
    ctx.restore();

    // Orden de atrás hacia adelante según la rotación
    const c = Math.cos(v.rot), s = Math.sin(v.rot);
    const CX = g.W / 2, CY = g.H / 2;
    const orden = [...g.munis].sort((a, b) => ((a.cx - CX) * s + (a.cy - CY) * c) - ((b.cx - CX) * s + (b.cy - CY) * c));

    const tops = [];
    ctx.lineJoin = 'round';
    for (const m of orden) {
      const fila = datosRef.current.get(m.clave);
      const rgb  = puntajeARgb(fila?.puntaje_global);
      const piso = pisos.get(m);
      const dyTop = -m.h * S * sinT;

      // Paredes: capas apiladas, más oscuras abajo (degradado hacia la tapa)
      const pxH = -dyTop;
      const pasos = Math.max(1, Math.ceil(pxH / 1.4));
      for (let i = 0; i < pasos; i++) {
        const t = i / pasos;
        const k = 0.55 + 0.3 * t;
        ctx.setTransform(DPR, 0, 0, DPR, 0, (dyTop * t) * DPR);
        ctx.fillStyle = rgb
          ? `rgb(${Math.round(rgb[0] * k)},${Math.round(rgb[1] * k)},${Math.round(rgb[2] * k)})`
          : `rgb(${Math.round(204 * k)},${Math.round(204 * k)},${Math.round(204 * k)})`;
        ctx.fill(piso);
      }

      // Tapa
      ctx.setTransform(DPR, 0, 0, DPR, 0, dyTop * DPR);
      ctx.fillStyle = rgb ? `rgb(${Math.round(rgb[0])},${Math.round(rgb[1])},${Math.round(rgb[2])})` : trama(ctx);
      ctx.fill(piso);
      if (rgb) { ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fill(piso); }
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 1;
      ctx.stroke(piso);
      tops.push({ m, piso, dyTop });
    }
    topsRef.current = tops;

    // Etiquetas: solo si el nombre entra holgado en la tapa proyectada
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fs = W < 600 ? 10 : 11.5;
    ctx.font = `600 ${fs}px Manrope, -apple-system, "Segoe UI", Roboto, sans-serif`;
    const areaEscala = S * S * Math.cos(v.tilt);
    for (const { m } of tops) {
      const fila = datosRef.current.get(m.clave);
      const nombre = fila?.nombre || (m.nombreGeo.charAt(0) + m.nombreGeo.slice(1).toLowerCase());
      const ancho = ctx.measureText(nombre).width;
      if (m.area * areaEscala < ancho * fs * 5) continue;
      const [x, y] = proyectar(m.cx, m.cy, m.h);
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.strokeText(nombre, x, y);
      ctx.fillStyle = '#1A1A1A';
      ctx.fillText(nombre, x, y);
    }
  }

  // ── Tamaño del canvas ──
  useEffect(() => {
    if (!listo) return;
    const cv = canvasRef.current;
    const ajustar = () => {
      const r = cv.getBoundingClientRect(), v = vistaRef.current;
      v.DPR = Math.min(2, window.devicePixelRatio || 1);
      v.W = r.width; v.H = r.height;
      cv.width = Math.round(r.width * v.DPR);
      cv.height = Math.round(r.height * v.DPR);
      encuadrar();
      dibujar();
    };
    const ro = new ResizeObserver(ajustar);
    ro.observe(cv);
    ajustar();
    return () => ro.disconnect();
  }, [listo]);

  // ── Datos → alturas (al cambiar de pill se repinta) ──
  useEffect(() => {
    const mapa = new Map();
    for (const f of municipios || []) mapa.set(normalizar(f.nombre), f);
    datosRef.current = mapa;
    const g = geoRef.current;
    if (!g) return;
    for (const m of g.munis) { m.ht = alturaDe(mapa.get(m.clave)?.puntaje_global); m.h = m.ht; }
    dibujar();
  }, [municipios, listo]);

  // ── Click → abre el panel del municipio (la interacción completa es Etapa 2) ──
  function alClick(e) {
    const cv = canvasRef.current, v = vistaRef.current;
    const r = cv.getBoundingClientRect();
    const x = (e.clientX - r.left) * v.DPR, y = (e.clientY - r.top) * v.DPR;
    const ctx = cv.getContext('2d');
    const tops = topsRef.current;
    for (let i = tops.length - 1; i >= 0; i--) {
      ctx.setTransform(v.DPR, 0, 0, v.DPR, 0, tops[i].dyTop * v.DPR);
      if (ctx.isPointInPath(tops[i].piso, x, y)) {
        const fila = datosRef.current.get(tops[i].m.clave);
        if (fila && onSeleccionar) onSeleccionar(fila);
        break;
      }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  return (
    <div style={{ position: 'relative' }}>
      <canvas
        ref={canvasRef}
        onClick={alClick}
        role="img"
        aria-label="Mapa en relieve de los municipios del AMBA: la altura y el color de cada municipio indican su puntaje"
        style={{ display: 'block', width: '100%', height: 'clamp(340px, 88vw, max(500px, 65vh))', cursor: 'pointer', touchAction: 'pan-y' }}
      />
      {!listo && (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#A09890', fontSize: 14 }}>
          Cargando mapa…
        </div>
      )}
    </div>
  );
}
