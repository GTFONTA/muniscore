// ============================================================
//  PanelMapa3D.jsx — Panel del municipio para el mapa 3D
//
//  Celular: hoja fija desde abajo. Desde 820 px: columna al costado del mapa.
//  No calcula puntajes: muestra las columnas ya agregadas de `municipios`.
//  El botón "Calificar" lo pasa App en `accion` (el flujo de voto no cambia).
// ============================================================
import { useEffect, useRef, useState } from 'react';
import { getDocumentos } from '../lib/supabase';
import { puntajeAColor } from '../lib/escalaColor';
import { CATEGORIAS, COLUMNA_PUNTAJE } from '../lib/puntajeV8';
import FlorDimensiones from './FlorDimensiones';

const C = { text: '#1A1A1A', textMid: '#6B6560', border: '#E8E4DF', bgWarm: '#F7F5F2', orange: '#E8612A', orangeSoft: '#FDF1EC' };

const ESTILOS = `
  .panel3d {
    position: fixed; left: 0; bottom: 0; width: 100vw; z-index: 1200;
    max-height: 58vh; display: flex; flex-direction: column; background: #FFFFFF;
    border-radius: 20px 20px 0 0; box-shadow: 0 -8px 32px rgba(0,0,0,0.14);
    animation: fadeUp 0.22s ease;
  }
  .panel3d .flor { width: 100%; max-width: 340px; margin: 0 auto; }
  @media (min-width: 820px) {
    .panel3d {
      position: absolute; top: 0; left: auto; right: 0; width: 380px; max-height: none; z-index: 10;
      border-radius: 0; border-left: 1px solid #E8E4DF; box-shadow: none;
      animation-name: slideIn;
    }
  }
  .flor-petalo { transition: d 0.5s, opacity 0.2s; }
  @media (prefers-reduced-motion: reduce) {
    .panel3d { animation: none; }
    .flor-petalo { transition: none; }
  }
`;

// Promedio simple de los municipios con datos en esa columna
function promedioZona(municipios, campo) {
  const v = municipios.map(m => Number(m[campo]) || 0).filter(x => x > 0);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

// Los archivos de Supabase Storage se descargan directo con `?download`
function urlDescarga(url) {
  if (!url?.includes('/storage/v1/object/public/')) return url;
  return url + (url.includes('?') ? '&' : '?') + 'download';
}

function Normativa({ municipioId }) {
  const [estado, setEstado] = useState({ cargando: true, docs: [], error: false });
  useEffect(() => {
    let vivo = true;
    getDocumentos(municipioId).then(({ data, error }) => {
      if (vivo) setEstado({ cargando: false, docs: data || [], error: !!error });
    });
    return () => { vivo = false; };
  }, [municipioId]);

  const aviso = estado.cargando ? 'Cargando…'
    : estado.error ? 'No se pudieron cargar los documentos.'
    : estado.docs.length === 0 ? 'Aún no hay documentos cargados para este municipio.'
    : null;
  if (aviso) return <p style={{ fontSize: 14, color: C.textMid, textAlign: 'center', margin: '24px 0' }}>{aviso}</p>;

  return estado.docs.map(d => (
    <a key={d.id} href={urlDescarga(d.archivo_url)} target="_blank" rel="noopener noreferrer"
      style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', background: C.bgWarm, borderRadius: 16, marginBottom: 10, border: `1px solid ${C.border}`, textDecoration: 'none' }}>
      <span style={{ width: 40, height: 40, borderRadius: 10, background: C.orangeSoft, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 800, color: C.text, flexShrink: 0 }}>{d.formato}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 13, fontWeight: 600, color: C.text }}>{d.nombre}</span>
        <span style={{ display: 'block', fontSize: 12, color: C.textMid }}>{[d.tipo, d.anio].filter(Boolean).join(' · ')}</span>
      </span>
      <span aria-hidden="true" style={{ color: C.orange, fontWeight: 700, fontSize: 18 }}>↓</span>
    </a>
  ));
}

// `mun` y `municipios` son las filas originales (no las de la pill activa).
export default function PanelMapa3D({ mun, municipios, categoria, accion, onClose }) {
  const [tab, setTab] = useState('datos');
  const tituloRef = useRef(null);

  // Al abrirse, el foco va al título: el lector de pantalla anuncia el municipio
  useEffect(() => { tituloRef.current?.focus({ preventScroll: true }); }, []);

  // Esc cierra el panel. La encuesta es un portal y sus teclas también llegan
  // acá por React: se ignoran para no cerrar el panel con un voto a medio hacer.
  function alTeclear(e) {
    if (e.key === 'Escape' && e.currentTarget.contains(e.target)) onClose();
  }

  const campo  = categoria.campo;
  const valor  = Number(mun[campo]) || 0;
  const votos  = mun.total_votos || 0;
  const hayDatos = (Number(mun.puntaje_global) || 0) > 0;
  const prom   = promedioZona(municipios, campo);
  const diff   = prom === null ? null : Math.round((valor - prom) * 10) / 10;
  const promedios = Object.fromEntries(CATEGORIAS.map(c => [COLUMNA_PUNTAJE[c.key], promedioZona(municipios, COLUMNA_PUNTAJE[c.key])]));

  return (
    <section className="panel3d" onKeyDown={alTeclear} aria-label={`Datos de ${mun.nombre}`}>
      <style>{ESTILOS}</style>

      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '16px 18px 10px' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 ref={tituloRef} tabIndex={-1} style={{ outline: 'none', margin: 0, fontSize: 20, fontWeight: 800, color: C.text, lineHeight: 1.15 }}>{mun.nombre}</h2>
          <p style={{ margin: '4px 0 0', fontSize: 12, color: C.textMid }}>
            {categoria.label} · {votos} {votos === 1 ? 'evaluación' : 'evaluaciones'}
          </p>
        </div>
        {valor > 0 && (
          <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6 }}>
              <span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: '50%', background: puntajeAColor(valor) }} />
              <span style={{ fontSize: 28, lineHeight: 1, fontWeight: 800, color: C.text }}>{valor.toFixed(1)}</span>
              <span style={{ fontSize: 13, color: C.textMid }}>/5</span>
            </div>
            {diff !== null && (
              <div style={{ marginTop: 4, fontSize: 12, color: C.textMid }}>
                {diff === 0 ? 'Igual que la zona' : (
                  <>
                    <span aria-hidden="true">{diff > 0 ? '▲' : '▼'} {Math.abs(diff).toFixed(1)} vs. zona</span>
                    <span className="solo-lector">{Math.abs(diff).toFixed(1)} puntos {diff > 0 ? 'por encima' : 'por debajo'} del promedio de la zona</span>
                  </>
                )}
              </div>
            )}
          </div>
        )}
        <button type="button" onClick={onClose} aria-label="Cerrar panel"
          style={{ width: 44, height: 44, flexShrink: 0, borderRadius: '50%', border: `1.5px solid ${C.border}`, background: '#FFFFFF', color: C.textMid, cursor: 'pointer', fontSize: 14 }}>✕</button>
      </div>

      <div style={{ display: 'flex', padding: '0 10px', borderBottom: `1px solid ${C.border}` }}>
        {[['datos', 'Datos'], ['normativa', 'Normativa']].map(([t, l]) => (
          <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)}
            style={{ flex: 1, minHeight: 44, background: 'none', border: 'none', borderBottom: `2px solid ${tab === t ? C.orange : 'transparent'}`, color: tab === t ? C.text : C.textMid, fontWeight: tab === t ? 700 : 500, cursor: 'pointer', fontSize: 13, fontFamily: 'inherit' }}>{l}</button>
        ))}
      </div>

      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '8px 18px' }}>
        {tab === 'normativa' ? <Normativa municipioId={mun.id} />
          : hayDatos ? (
            <>
              <div className="flor"><FlorDimensiones mun={mun} promedios={promedios} campoActivo={campo} /></div>
              <p style={{ margin: '10px 0 0', fontSize: 12, color: C.textMid, textAlign: 'center', lineHeight: 1.45 }}>
                Línea punteada = promedio de la zona. El ancho de cada pétalo es el peso de la dimensión.
              </p>
            </>
          ) : (
            <p style={{ fontSize: 14, color: C.textMid, textAlign: 'center', margin: '24px 0', lineHeight: 1.5 }}>
              Todavía no hay evaluaciones de este municipio.
            </p>
          )}
      </div>

      <div style={{ padding: '10px 18px 14px', borderTop: `1px solid ${C.border}` }}>{accion}</div>
    </section>
  );
}
