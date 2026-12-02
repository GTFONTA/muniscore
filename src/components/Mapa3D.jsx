// ============================================================
//  Mapa3D.jsx — Mapa de municipios en relieve
//
//  Convive con MapaPoligonos (Leaflet). Se activa con `?mapa=3d`.
//  Cada municipio es un prisma cuya altura sale del puntaje que llega en
//  `municipios[].puntaje_global` (App ya reemplaza ese campo por la
//  categoría elegida en las pills). Sin puntaje → chato con trama gris.
//  El dibujo y la animación viven en `lib/escenaMapa3D.js`.
// ============================================================
import { useEffect, useRef, useState } from 'react';
import { crearEscena } from '../lib/escenaMapa3D';

export default function Mapa3D({ municipios, onSeleccionar }) {
  const canvasRef = useRef(null);
  const alTocarRef = useRef(null);
  const [escena, setEscena] = useState(null);
  const [error, setError]   = useState(false);

  // El motor siempre llama a la versión más nueva del callback
  useEffect(() => { alTocarRef.current = fila => { if (fila) onSeleccionar?.(fila); }; });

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

  return (
    <div style={{ position: 'relative' }}>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label="Mapa en relieve de los municipios del AMBA: la altura y el color de cada municipio indican su puntaje"
        style={{ display: 'block', width: '100%', height: 'clamp(340px, 88vw, max(500px, 65vh))' }}
      />
      {!escena && (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#6B6560', fontSize: 14 }}>
          {error ? 'No se pudo cargar el mapa. Probá recargar la página.' : 'Cargando mapa…'}
        </div>
      )}
    </div>
  );
}
