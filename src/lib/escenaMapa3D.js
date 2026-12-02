// ============================================================
//  escenaMapa3D.js — Motor del mapa en relieve (Canvas 2D, sin librerías)
//
//  JS puro, sin React: recibe un <canvas> y el GeoJSON y devuelve una
//  escena con métodos. El componente React es components/Mapa3D.jsx.
//  Color: la MISMA escala del mapa actual (escalaColor.js).
//  Referencia visual: docs/referencia/maqueta-mapa-3d.html
// ============================================================
import { puntajeARgb } from './escalaColor';

// ── Parámetros de la vista ───────────────────────────────────
const ROT_INICIAL  = -0.32;   // giro (rad)
const TILT_INICIAL = 0.95;    // inclinación (rad) ≈ 54°
const TILT_MIN = 0.35;        // ≈ 20°
const TILT_MAX = 1.15;        // ≈ 66°
const UMBRAL_ARRASTRE = 6;    // px: menos que esto es un toque
const ALTURA_BASE  = 8;       // en unidades del lienzo (ancho = 1000)
const ALTURA_MAX   = 78;
const ALTURA_SIN_DATOS = 3;
const VEL_ALTURA = 9;         // velocidades de las animaciones (1/s)
const VEL_TILT   = 8;
const VEL_LIFT   = 13;
const LIFT_SELECCION = 14;    // elevación extra del seleccionado
const ATENUADO = 0.5;         // cuánto color conservan los no seleccionados
const PASO_PARED = 1.4;       // px entre capas de las paredes
const PASO_PARED_LIGERO = 3;  // ídem al arrastrar en un equipo lento
const CUADRO_LENTO = 30;      // ms por cuadro a partir de los que se aligera
const FONDO_RGB = [247, 245, 242];
const TOLERANCIA_SIMPLIFICACION = 0.6; // ≈ 90 m

// Alturas: base + (puntaje / 5) × máx. La escala del sitio es 0–5.
function alturaDe(puntaje) {
  if (!puntaje) return ALTURA_SIN_DATOS;
  return ALTURA_BASE + Math.min(Math.max(puntaje / 5, 0), 1) * ALTURA_MAX;
}

// Quita tildes y normaliza para comparar nombres (igual que MapaPoligonos)
export function normalizar(str) {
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
    return { nombreGeo, clave: normalizar(nombreGeo), rings, area, cx, cy, h: ALTURA_SIN_DATOS, ht: ALTURA_SIN_DATOS, lift: 0, liftT: 0 };
  });
  return { W, H, munis };
}

// Acerca `actual` a `objetivo` con frenado suave, igual a 60 o 120 fps.
function acercar(actual, objetivo, vel, dt, eps) {
  const d = objetivo - actual;
  return Math.abs(d) <= eps ? objetivo : actual + d * (1 - Math.exp(-vel * dt));
}

// ── Escena ───────────────────────────────────────────────────
// `alTocar(fila | null)`: se llama al tocar un municipio, o null si se toca afuera.
export function crearEscena(canvas, geojson, alTocar) {
  const ctx = canvas.getContext('2d');
  const geo = prepararGeometria(geojson);
  const CX = geo.W / 2, CY = geo.H / 2;
  const v = { rot: ROT_INICIAL, tilt: TILT_INICIAL, tiltObj: TILT_INICIAL, plana: false, W: 0, H: 0, DPR: 1, S: 1, OX: 0, OY: 0 };
  const reducido = window.matchMedia('(prefers-reduced-motion: reduce)');
  let datos = new Map();   // clave normalizada → fila de `municipios`
  let tops = [];           // lo dibujado, de atrás hacia adelante (para el toque)
  let sel = null;          // clave normalizada del municipio seleccionado
  let patron = null;
  let raf = null, ultimo = 0, destruida = false;
  let pisos = null;        // Path2D por municipio; se rehace solo si cambia la vista
  let sucio = true;        // hay algo nuevo para dibujar
  let ligero = false;      // dibujo simplificado (arrastre en un equipo lento)
  let msCuadro = 16;       // promedio móvil de ms por cuadro al arrastrar
  let dibujoPrevio = 0;    // hora del cuadro anterior, si dibujó durante el arrastre

  // ── Proyección ──
  function encuadrar() {
    if (!v.W) return;
    pisos = null;
    const c = Math.cos(v.rot), s = Math.sin(v.rot), ct = Math.cos(v.tilt);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const m of geo.munis) for (const r of m.rings) for (let i = 0; i < r.length; i += 2) {
      const x = r[i][0] - CX, y = r[i][1] - CY;
      const xr = x * c - y * s, yr = (x * s + y * c) * ct;
      x0 = Math.min(x0, xr); x1 = Math.max(x1, xr);
      y0 = Math.min(y0, yr); y1 = Math.max(y1, yr);
    }
    const pad = v.W < 600 ? 8 : 32;
    const topPad = Math.sin(v.tilt) * (ALTURA_BASE + ALTURA_MAX);
    v.S  = Math.min((v.W - pad * 2) / (x1 - x0), (v.H - pad * 2) / (y1 - y0 + topPad));
    v.OX = v.W / 2 - ((x0 + x1) / 2) * v.S;
    v.OY = v.H / 2 - ((y0 + y1) / 2) * v.S + (topPad * v.S) / 2;
  }

  function proyectar(x, y, z) {
    const c = Math.cos(v.rot), s = Math.sin(v.rot);
    x -= CX; y -= CY;
    return [v.OX + (x * c - y * s) * v.S, v.OY + (x * s + y * c) * v.S * Math.cos(v.tilt) - z * v.S * Math.sin(v.tilt)];
  }

  // Contorno en z = 0. La altura solo desplaza en vertical, así que el mismo
  // Path2D sirve para el piso, las paredes y la tapa con un translate.
  function caminoPiso(m) {
    const p = new Path2D();
    for (const r of m.rings) {
      r.forEach(([x, y], i) => {
        const [X, Y] = proyectar(x, y, 0);
        if (i) p.lineTo(X, Y); else p.moveTo(X, Y);
      });
      p.closePath();
    }
    return p;
  }

  function trama() {
    if (patron) return patron;
    const c = document.createElement('canvas');
    c.width = c.height = 8;
    const g = c.getContext('2d');
    g.fillStyle = '#E9E6E2'; g.fillRect(0, 0, 8, 8);
    g.strokeStyle = '#CCCCCC'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, 8); g.lineTo(8, 0); g.moveTo(-2, 2); g.lineTo(2, -2); g.moveTo(6, 10); g.lineTo(10, 6); g.stroke();
    return (patron = ctx.createPattern(c, 'repeat'));
  }

  // k oscurece (paredes); a < 1 lo funde con el fondo claro (no seleccionados)
  const css = (rgb, k, a) => `rgb(${rgb.map((x, i) => Math.round(x * k * a + FONDO_RGB[i] * (1 - a))).join(',')})`;

  // ── Dibujo ──
  function dibujar() {
    if (!v.W) return;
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

    pisos ||= new Map(geo.munis.map(m => [m, caminoPiso(m)]));

    // Sombra suave en el piso: un solo fill fuera de pantalla cuyo shadow
    // cae en su lugar (evita depender de ctx.filter).
    const todo = new Path2D();
    for (const p of pisos.values()) todo.addPath(p);
    const LEJOS = 20000;
    ctx.save();
    ctx.translate(-LEJOS, 0);
    ctx.shadowColor   = 'rgba(60, 45, 30, 0.22)';
    ctx.shadowBlur    = ligero ? 0 : 14 * DPR;   // el difuminado es caro sin placa de video
    ctx.shadowOffsetX = (LEJOS + 8) * DPR;
    ctx.shadowOffsetY = 12 * DPR;
    ctx.fillStyle = '#000';
    ctx.fill(todo);
    ctx.restore();

    // Orden de atrás hacia adelante según la rotación
    const c = Math.cos(v.rot), s = Math.sin(v.rot);
    const prof = m => (m.cx - CX) * s + (m.cy - CY) * c;
    const orden = [...geo.munis].sort((a, b) => prof(a) - prof(b));

    tops = [];
    ctx.lineJoin = 'round';
    for (const m of orden) {
      const rgb  = puntajeARgb(datos.get(m.clave)?.puntaje_global);
      const piso = pisos.get(m);
      const dyTop = -(m.h + m.lift) * S * sinT;
      const esSel = m.clave === sel;
      const a = sel && !esSel ? ATENUADO : 1;

      // Paredes: capas apiladas, más oscuras abajo (degradado hacia la tapa)
      const pasos = Math.max(1, Math.ceil(-dyTop / (ligero ? PASO_PARED_LIGERO : PASO_PARED)));
      for (let i = 0; i < pasos; i++) {
        const t = i / pasos;
        ctx.setTransform(DPR, 0, 0, DPR, 0, dyTop * t * DPR);
        ctx.fillStyle = css(rgb || [204, 204, 204], 0.55 + 0.3 * t, a);
        ctx.fill(piso);
      }

      // Tapa
      ctx.setTransform(DPR, 0, 0, DPR, 0, dyTop * DPR);
      ctx.fillStyle = rgb ? css(rgb, 1, a) : trama();
      ctx.fill(piso);
      if (rgb) { ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fill(piso); }
      ctx.strokeStyle = esSel ? '#FFFFFF' : 'rgba(255,255,255,0.9)';
      ctx.lineWidth = esSel ? 2.4 : 1;
      ctx.stroke(piso);
      tops.push({ m, piso, dyTop });
    }

    // Etiquetas: donde el nombre entra holgado, y siempre la del seleccionado
    // (se dibuja última para que quede encima de las demás)
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fsBase = W < 600 ? 10 : 11.5;
    const areaEscala = S * S * Math.cos(v.tilt);
    const etiquetas = [...tops].sort((p, q) => (p.m.clave === sel) - (q.m.clave === sel));
    for (const { m } of etiquetas) {
      const esSel = m.clave === sel;
      const fs = esSel ? 13 : fsBase;
      const nombre = datos.get(m.clave)?.nombre || (m.nombreGeo.charAt(0) + m.nombreGeo.slice(1).toLowerCase());
      ctx.font = `${esSel ? 800 : 600} ${fs}px Manrope, -apple-system, "Segoe UI", Roboto, sans-serif`;
      if (!esSel && m.area * areaEscala < ctx.measureText(nombre).width * fs * 5) continue;
      const [x, y] = proyectar(m.cx, m.cy, m.h + m.lift);
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.strokeText(nombre, x, y);
      ctx.fillStyle = sel && !esSel ? '#6B6560' : '#1A1A1A';
      ctx.fillText(nombre, x, y);
    }
  }

  // ── Animación: solo corre mientras algo se mueve ──
  function cuadro(t) {
    raf = null;
    const dt = ultimo ? Math.min((t - ultimo) / 1000, 0.064) : 0.016;
    const directo = reducido.matches;   // prefers-reduced-motion: cambio directo
    let moviendo = false;
    for (const m of geo.munis) {
      m.h = directo ? m.ht : acercar(m.h, m.ht, VEL_ALTURA, dt, 0.2);
      m.lift = directo ? m.liftT : acercar(m.lift, m.liftT, VEL_LIFT, dt, 0.2);
      if (m.h !== m.ht || m.lift !== m.liftT) moviendo = true;
    }
    if (v.tilt !== v.tiltObj) {
      v.tilt = directo ? v.tiltObj : acercar(v.tilt, v.tiltObj, VEL_TILT, dt, 0.002);
      if (v.tilt !== v.tiltObj) moviendo = true;
      encuadrar();
    }
    // Al arrastrar mide lo que tarda cada cuadro dibujado; si el equipo no
    // llega a ~30 fps, aligera el dibujo hasta que se suelta.
    const arrastrando = !!arrastre?.movido;
    if (arrastrando && dibujoPrevio) msCuadro += (Math.min(t - dibujoPrevio, 100) - msCuadro) * 0.2;
    const antes = ligero;
    ligero = arrastrando && (ligero || msCuadro > CUADRO_LENTO);
    if (ligero !== antes) { ajustarLienzo(); sucio = true; }
    const dibuja = sucio;
    sucio = moviendo;   // el cuadro que sigue también se dibuja (incluido el último)
    if (dibuja) dibujar();
    dibujoPrevio = arrastrando && dibuja ? t : 0;
    ultimo = moviendo ? t : 0;
    if (moviendo || arrastrando) raf = requestAnimationFrame(cuadro);
  }
  function pedirCuadro() {
    sucio = true;
    if (!raf && !destruida) raf = requestAnimationFrame(cuadro);
  }

  // ── Tamaño ──
  function ajustarLienzo() {
    v.DPR = Math.min(ligero ? 1 : 2, window.devicePixelRatio || 1);
    canvas.width = Math.round(v.W * v.DPR);
    canvas.height = Math.round(v.H * v.DPR);
  }
  function redimensionar() {
    const r = canvas.getBoundingClientRect();
    v.W = r.width; v.H = r.height;
    ajustarLienzo();
    encuadrar();
    dibujar();
  }
  const ro = new ResizeObserver(redimensionar);
  ro.observe(canvas);
  document.fonts?.ready.then(pedirCuadro);   // redibuja cuando carga Manrope

  // Municipio bajo un punto de la pantalla (tapa o pared), de adelante hacia atrás
  function municipioEn(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    const x = (clientX - r.left) * v.DPR, y = (clientY - r.top) * v.DPR;
    ctx.save();
    try {
      for (let i = tops.length - 1; i >= 0; i--) {
        const { m, piso, dyTop } = tops[i];
        const n = Math.max(1, Math.ceil(-dyTop / 4));
        for (let k = 0; k <= n; k++) {
          ctx.setTransform(v.DPR, 0, 0, v.DPR, 0, dyTop * (k / n) * v.DPR);
          if (ctx.isPointInPath(piso, x, y)) return datos.get(m.clave) || null;
        }
      }
      return null;
    } finally {
      ctx.restore();
    }
  }

  // ── Arrastre (girar / inclinar) y toque ──
  let arrastre = null;
  function alBajar(e) {
    if (!e.isPrimary || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    arrastre = { id: e.pointerId, x: e.clientX, y: e.clientY, rot: v.rot, tilt: v.tiltObj, movido: false };
  }
  function alMover(e) {
    if (!arrastre || e.pointerId !== arrastre.id) return;
    const dx = e.clientX - arrastre.x, dy = e.clientY - arrastre.y;
    if (!arrastre.movido && Math.hypot(dx, dy) <= UMBRAL_ARRASTRE) return;
    arrastre.movido = true;
    canvas.style.cursor = 'grabbing';
    v.rot = arrastre.rot + dx * 0.006;
    if (!v.plana) v.tilt = v.tiltObj = Math.min(Math.max(arrastre.tilt - dy * 0.004, TILT_MIN), TILT_MAX);
    encuadrar();
    pedirCuadro();
  }
  function alSoltar(e) {
    if (!arrastre || e.pointerId !== arrastre.id) return;
    const fueToque = e.type === 'pointerup' && !arrastre.movido;
    arrastre = null;
    canvas.style.cursor = 'grab';
    if (ligero) pedirCuadro();   // vuelve al dibujo completo
    if (fueToque) alTocar?.(municipioEn(e.clientX, e.clientY));
  }
  canvas.style.cursor = 'grab';
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', alBajar);
  canvas.addEventListener('pointermove', alMover);
  canvas.addEventListener('pointerup', alSoltar);
  canvas.addEventListener('pointercancel', alSoltar);

  return {
    setDatos(municipios) {
      datos = new Map((municipios || []).map(f => [normalizar(f.nombre), f]));
      for (const m of geo.munis) m.ht = alturaDe(datos.get(m.clave)?.puntaje_global);
      pedirCuadro();
    },
    setSeleccion(nombre) {
      const clave = normalizar(nombre);
      sel = geo.munis.some(m => m.clave === clave) ? clave : null;
      for (const m of geo.munis) m.liftT = m.clave === sel ? LIFT_SELECCION : 0;
      pedirCuadro();
    },
    // Vista en planta (desde arriba) o en 3D, con transición animada
    setPlana(plana) {
      if (plana === v.plana) return;
      v.plana = plana;
      v.tiltObj = plana ? 0 : TILT_INICIAL;
      arrastre = null;
      // En planta no se inclina: el dedo en vertical puede scrollear la página
      canvas.style.touchAction = plana ? 'pan-y' : 'none';
      pedirCuadro();
    },
    destruir() {
      destruida = true;
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', alBajar);
      canvas.removeEventListener('pointermove', alMover);
      canvas.removeEventListener('pointerup', alSoltar);
      canvas.removeEventListener('pointercancel', alSoltar);
    },
  };
}
