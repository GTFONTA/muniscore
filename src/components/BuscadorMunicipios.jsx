// ============================================================
//  BuscadorMunicipios.jsx — Buscador/lista de municipios del mapa 3D
//
//  Selecciona igual que tocar el mapa: sirve para los municipios chicos
//  (San Isidro, Vicente López…) y para usar el sitio con teclado o lector
//  de pantalla. Flechas para recorrer, Enter para elegir, Esc para cerrar.
// ============================================================
import { useEffect, useRef, useState } from 'react';
import { normalizar } from '../lib/escenaMapa3D';
import { puntajeAColor } from '../lib/escalaColor';

const ID_LISTA = 'lista-municipios-3d';

export default function BuscadorMunicipios({ municipios, onElegir }) {
  const [texto, setTexto]     = useState('');
  const [abierta, setAbierta] = useState(false);
  const [marcado, setMarcado] = useState(-1);
  const listaRef = useRef(null);

  const opciones = (municipios || [])
    .filter(m => normalizar(m.nombre).includes(normalizar(texto)))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const visible = abierta && opciones.length > 0;

  // Mantiene a la vista la opción marcada con las flechas
  useEffect(() => {
    listaRef.current?.children[marcado]?.scrollIntoView({ block: 'nearest' });
  }, [marcado]);

  function elegir(m) {
    setTexto(''); setAbierta(false); setMarcado(-1);
    onElegir(m);
  }

  function alTeclear(e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!opciones.length) return;
      setAbierta(true);
      const paso = e.key === 'ArrowDown' ? 1 : -1;
      setMarcado(i => (i < 0 ? (paso > 0 ? 0 : opciones.length - 1) : (i + paso + opciones.length) % opciones.length));
    } else if (e.key === 'Enter' && visible) {
      const m = opciones[marcado] || (texto.trim() ? opciones[0] : null);
      if (m) { e.preventDefault(); elegir(m); }
    } else if (e.key === 'Escape') {
      setAbierta(false); setMarcado(-1);
    }
  }

  return (
    <div style={{ position: 'relative', marginBottom: 10 }}>
      <input
        type="text"
        role="combobox"
        aria-label="Buscar municipio"
        aria-expanded={visible}
        aria-controls={ID_LISTA}
        aria-autocomplete="list"
        aria-activedescendant={visible && marcado >= 0 ? `${ID_LISTA}-${marcado}` : undefined}
        autoComplete="off"
        placeholder="🔍 Buscar municipio..."
        value={texto}
        onChange={e => { setTexto(e.target.value); setAbierta(true); setMarcado(-1); }}
        onClick={() => setAbierta(true)}
        onBlur={() => { setAbierta(false); setMarcado(-1); }}
        onKeyDown={alTeclear}
        className="buscador3d"
        style={{
          width: '100%', minHeight: 44, padding: '10px 16px', borderRadius: 10,
          border: '1.5px solid #E8E4DF', background: '#FFFFFF', color: '#1A1A1A',
          fontSize: 16, fontFamily: 'inherit', boxSizing: 'border-box',
        }}
      />
      <span role="status" className="solo-lector" style={{ left: 0 }}>
        {abierta && texto.trim() ? (opciones.length === 1 ? '1 municipio' : `${opciones.length} municipios`) : ''}
      </span>
      <ul
        id={ID_LISTA}
        ref={listaRef}
        role="listbox"
        aria-label="Municipios"
        hidden={!visible}
        style={{
          position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 20, margin: 0, padding: 0,
          listStyle: 'none', maxHeight: 264, overflowY: 'auto', background: '#FFFFFF',
          border: '1px solid #E8E4DF', borderRadius: 10, boxShadow: '0 8px 24px rgba(0,0,0,0.1)',
        }}
      >
        {opciones.map((m, i) => {
          const p = Number(m.puntaje_global) || 0;
          return (
            <li
              key={m.id}
              id={`${ID_LISTA}-${i}`}
              role="option"
              aria-selected={i === marcado}
              onMouseDown={e => e.preventDefault()}
              onClick={() => elegir(m)}
              onMouseEnter={() => setMarcado(i)}
              style={{
                display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, padding: '0 16px', cursor: 'pointer',
                borderBottom: '1px solid #F3F0EC', background: i === marcado ? '#FDF1EC' : '#FFFFFF',
                fontSize: 14, color: '#1A1A1A',
              }}
            >
              <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: '50%', background: puntajeAColor(p), flexShrink: 0 }} />
              {m.nombre}
              <span style={{ marginLeft: 'auto', fontSize: 13, fontWeight: p ? 700 : 400, color: p ? '#1A1A1A' : '#6B6560' }}>
                {p ? p.toFixed(1) : 'Sin datos'}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
