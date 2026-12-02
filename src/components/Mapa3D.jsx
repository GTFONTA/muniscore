// ============================================================
//  Mapa3D.jsx — Mapa de municipios en relieve
//
//  Es el mapa principal. El anterior (MapaPoligonos, Leaflet) sigue en `?mapa=viejo`.
//  Cada municipio es un prisma cuya altura sale del puntaje que llega en
//  `municipios[].puntaje_global` (App ya reemplaza ese campo por la
//  categoría elegida en las pills). Sin puntaje → chato con trama gris.
//  El dibujo y la animación viven en `lib/escenaMapa3D.js`.
// ============================================================
import { useEffect, useRef, useState } from 'react';
import { crearEscena } from '../lib/escenaMapa3D';
import BuscadorMunicipios from './BuscadorMunicipios';

export default function Mapa3D({ municipios, seleccionado, onSeleccionar, children }) {
  const cajaRef = useRef(null);
  const canvasRef = useRef(null);
  const alTocarRef = useRef(null);
  const [escena, setEscena] = useState(null);
  const [error, setError]   = useState(false);
  const [plana, setPlana]   = useState(false);

  // El motor siempre llama a la versión más nueva del callback
  // (tocar afuera o volver a tocar el seleccionado → deselecciona)
  useEffect(() => {
    alTocarRef.current = fila => onSeleccionar?.(fila && fila.nombre !== seleccionado ? fila : null);
  });

  // 📥 GeoJSON → escena
  useEffect(() => {
    let vivo = true, nueva = null;
    fetch('/municipios-amba.geojson')
      .then(res => res.json())
      .then(data => {
        if (!vivo) return;
        nueva = crearEscena(canvasRef.current, data, fila => alTocarRef.current?.(fila));
        setEscena(nueva);
      })
      .catch(err => {
        console.error('Error al cargar el GeoJSON:', err);
        if (vivo) setError(true);
      });
    return () => { vivo = false; nueva?.destruir(); };
  }, []);

  // Datos → alturas y colores (cambia al tocar una pill)
  useEffect(() => { escena?.setDatos(municipios); }, [escena, municipios]);

  useEffect(() => { escena?.setPlana(plana); }, [escena, plana]);

  // La selección la manda App (cerrar el panel también baja el municipio)
  useEffect(() => { escena?.setSeleccion(seleccionado); }, [escena, seleccionado]);

  // En celular el panel sube desde abajo: deja el mapa a la vista arriba
  useEffect(() => {
    if (seleccionado && !window.matchMedia('(min-width: 820px)').matches) {
      const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      cajaRef.current?.scrollIntoView({ block: 'start', behavior: quieto ? 'auto' : 'smooth' });
    }
  }, [seleccionado]);

  // Al cerrar el panel el foco queda en el mapa y no se pierde (sin abrir el
  // teclado del celular, por eso no va al buscador)
  const previoRef = useRef(null);
  useEffect(() => {
    if (previoRef.current && !seleccionado && document.activeElement === document.body) {
      cajaRef.current?.focus({ preventScroll: true });
    }
    previoRef.current = seleccionado;
  }, [seleccionado]);

  return (
    <div className={`mapa3d${children ? ' con-panel' : ''}`}>
      {/* Lugar para el panel: abajo en celular, al costado desde 820 px; scroll-margin = alto del menú */}
      <style>{`
        .mapa3d { position: relative; }
        .mapa3d-caja { position: relative; scroll-margin-top: 64px; outline: none; }
        .mapa3d button:focus-visible, .mapa3d a:focus-visible, .buscador3d:focus-visible { outline: 3px solid #1A1A1A; outline-offset: 2px; }
        .buscador3d:focus-visible { outline-offset: -3px; }
        .solo-lector { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
        .mapa3d.con-panel { margin-bottom: 58vh; }
        @media (min-width: 820px) { .mapa3d.con-panel { margin-bottom: 0; padding-right: 380px; } }
      `}</style>
      <BuscadorMunicipios municipios={municipios} onElegir={onSeleccionar} />
      <div ref={cajaRef} className="mapa3d-caja" tabIndex={-1} role="group" aria-label="Mapa de municipios">
      <canvas
        ref={canvasRef}
        role="img"
        aria-label="Mapa en relieve de los municipios del AMBA: la altura y el color de cada municipio indican su puntaje. Para elegir un municipio con el teclado, usá el buscador de arriba."
        style={{ display: 'block', width: '100%', height: 'clamp(340px, 88vw, max(500px, 65vh))' }}
      />
      {escena && (
        <button
          type="button"
          onClick={() => setPlana(p => !p)}
          style={{
            position: 'absolute', top: 12, left: 12, minHeight: 44, padding: '0 16px', borderRadius: 999,
            border: '1px solid #E8E4DF', background: '#FFFFFF', color: '#1A1A1A',
            fontSize: 13, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer',
          }}
        >
          {plana ? 'Ver en 3D' : 'Ver en planta'}
        </button>
      )}
      {!escena && (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#6B6560', fontSize: 14 }}>
          {error ? 'No se pudo cargar el mapa. Probá recargar la página.' : 'Cargando mapa…'}
        </div>
      )}
      </div>
      {children}
    </div>
  );
}
