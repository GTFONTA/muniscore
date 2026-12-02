// ============================================================
//  FlorDimensiones.jsx — "Flor" de las 6 dimensiones de un municipio (SVG)
//
//  Un pétalo por dimensión: el ÁNGULO es su peso y el LARGO su puntaje (0–5).
//  Pesos y nombres salen de `lib/puntajeV8.js`; el color, de la escala del mapa.
//  Arco punteado = promedio de la zona. Al centro, el Índice Municipal.
// ============================================================
import { CATEGORIAS, PESOS, COLUMNA_PUNTAJE } from '../lib/puntajeV8';
import { puntajeAColor } from '../lib/escalaColor';

const R0 = 24, R1 = 128, MAX = 5;

// Mayor peso primero (a igual peso, el orden del formulario)
const DIMENSIONES = [...CATEGORIAS].sort((a, b) => PESOS[b.key] - PESOS[a.key]);

const radio = v => R0 + (R1 - R0) * Math.min(Math.max(v / MAX, 0), 1);
const punto = (ang, r) => [Math.cos(ang - Math.PI / 2) * r, Math.sin(ang - Math.PI / 2) * r];

function petalo(a0, a1, r) {
  const A0 = a0 + 0.035, A1 = a1 - 0.035;
  const [x0, y0] = punto(A0, R0), [x1, y1] = punto(A1, R0);
  const [xa, ya] = punto(A0, r),  [xb, yb] = punto(A1, r);
  const [xm, ym] = punto((a0 + a1) / 2, r * 1.08);
  return `M${x0},${y0} L${xa},${ya} Q${xm},${ym} ${xb},${yb} L${x1},${y1} A${R0},${R0} 0 0 0 ${x0},${y0}Z`;
}

// `promedios`: { [columna]: promedio de la zona o null }
// `campoActivo`: columna de la pill elegida (resalta su pétalo)
export default function FlorDimensiones({ mun, promedios, campoActivo }) {
  const hayActiva = DIMENSIONES.some(d => COLUMNA_PUNTAJE[d.key] === campoActivo);
  const petalos = DIMENSIONES.map((d, i) => {
    const campo = COLUMNA_PUNTAJE[d.key];
    const a0 = DIMENSIONES.slice(0, i).reduce((s, x) => s + PESOS[x.key], 0) * Math.PI * 2;
    return { ...d, campo, a0, a1: a0 + PESOS[d.key] * Math.PI * 2, valor: Number(mun[campo]) || 0, prom: promedios[campo] };
  });
  const indice = Number(mun.puntaje_global) || 0;

  return (
    <svg
      viewBox="-205 -160 410 320"
      role="img"
      aria-label={`Índice Municipal ${indice.toFixed(1)} de ${MAX}. ${petalos.map(p => `${p.label}: ${p.valor.toFixed(1)}${p.prom ? ` (promedio de la zona ${p.prom.toFixed(1)})` : ''}`).join('. ')}.`}
      style={{ display: 'block', width: '100%', height: 'auto', fontFamily: 'inherit' }}
    >
      <circle r={radio(MAX / 2)} fill="none" stroke="#E8E4DF" strokeDasharray="2 4" />
      <circle r={R1} fill="none" stroke="#E8E4DF" />
      {petalos.map(p => {
        const activo = p.campo === campoActivo;
        const [lx, ly] = punto((p.a0 + p.a1) / 2, R1 + 18);
        const ancla = Math.abs(lx) < 12 ? 'middle' : lx > 0 ? 'start' : 'end';
        const rp = p.prom ? radio(p.prom) : 0;
        const [ax, ay] = punto(p.a0 + 0.07, rp), [bx, by] = punto(p.a1 - 0.07, rp);
        return (
          <g key={p.key}>
            <path d={petalo(p.a0, p.a1, R1)} fill="#F7F5F2" />
            <path
              className="flor-petalo"
              d={petalo(p.a0, p.a1, radio(p.valor))}
              fill={puntajeAColor(p.valor)}
              opacity={hayActiva && !activo ? 0.4 : 1}
              stroke="#FFFFFF"
              strokeWidth="1.5"
            />
            {p.prom > 0 && (
              <path d={`M${ax},${ay} A${rp},${rp} 0 0 1 ${bx},${by}`} fill="none" stroke="#1A1A1A" strokeWidth="1.6" strokeDasharray="3 3" opacity="0.75" />
            )}
            <text x={lx} y={ly - 5} textAnchor={ancla} fontSize="12" fontWeight={activo ? 700 : 500} fill={activo ? '#1A1A1A' : '#6B6560'}>{p.labelCorto}</text>
            <text x={lx} y={ly + 10} textAnchor={ancla} fontSize="14" fontWeight="700" fill="#1A1A1A">{p.valor.toFixed(1)}</text>
          </g>
        );
      })}
      <circle r={R0 - 2} fill="#FFFFFF" />
      <text y="6" textAnchor="middle" fontSize="17" fontWeight="800" fill="#1A1A1A">{indice.toFixed(1)}</text>
    </svg>
  );
}
