// ============================================================
//  escalaColor.js — Escala de color del mapa (0–5)
//
//  Copia EXACTA de `puntajeAColor` de `MapaPoligonos.jsx` (y de App.jsx).
//  NO cambiar la fórmula: es la escala vigente del sitio. La usa el mapa 3D
//  (`Mapa3D.jsx`). Unificar las copias queda para la limpieza final (Etapa 5),
//  con OK del usuario.
// ============================================================

// 🎨 Escala de color continua rojo → amarillo → verde según puntaje (0–5)
// Usa curva cuadrática para que los puntajes bajos permanezcan rojos más tiempo.
export function puntajeAColor(puntaje) {
  if (!puntaje || puntaje === 0) return '#CCCCCC';
  const t    = Math.min(Math.max(puntaje / 5, 0), 1);
  const tc   = t * t;               // curva cuadrática: rojos dominan el rango bajo
  const hue  = tc * 152;            // 0° rojo → 45° amarillo → 152° verde
  const sat  = 88 - tc * 28;        // 88% → 60%
  const lit  = 44 - tc * 8;         // 44% → 36%
  return `hsl(${hue.toFixed(1)}, ${sat.toFixed(0)}%, ${lit.toFixed(0)}%)`;
}

// Mismo color que `puntajeAColor`, pero como [r, g, b] (0–255), para poder
// oscurecer las paredes del 3D sin alterar el tono. Devuelve null si no hay
// puntaje (el 3D lo dibuja con trama gris).
export function puntajeARgb(puntaje) {
  if (!puntaje || puntaje === 0) return null;
  const t   = Math.min(Math.max(puntaje / 5, 0), 1);
  const tc  = t * t;
  const h   = +(tc * 152).toFixed(1);
  const s   = Math.round(88 - tc * 28) / 100;
  const l   = Math.round(44 - tc * 8) / 100;
  // HSL → RGB (fórmula estándar CSS)
  const a = s * Math.min(l, 1 - l);
  const f = n => {
    const k = (n + h / 30) % 12;
    return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return [f(0), f(8), f(4)];
}
