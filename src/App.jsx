// ============================================================
//  App.jsx — Componente principal de Munilupa
//
//  Este archivo conecta el diseño visual con Supabase.
//  Los datos ya no son ficticios: vienen de la base de datos.
//
//  Para cambiar colores → editá el objeto T al principio
//  Para cambiar pesos de encuesta → editá PREGUNTAS más abajo
// ============================================================
import ModalCalificar from './components/ModalCalificar';
import { useState, useEffect, useCallback, Fragment } from 'react';
import { createPortal } from 'react-dom';
import {
  getMunicipios,
  getDocumentos,
  getArticulos,
  enviarVoto,
  actualizarVoto,
  loginConEmail,
  getUsuarioActual,
  cerrarSesion,
  yaVoto,
  enviarContacto,
  getMesesPromedio,
} from './lib/supabase';
import MapaPoligonos from './components/MapaPoligonos';
import Mapa3D from './components/Mapa3D';
import PanelMapa3D from './components/PanelMapa3D';

// Mapa 3D en prueba: se activa con ?mapa=3d en la URL. Sin el parámetro,
// el sitio sigue mostrando el mapa de siempre (MapaPoligonos).
const MAPA_3D = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('mapa') === '3d';
import NoticiasCarrusel from './components/NoticiasCarrusel';
import {
  TIPOS_OBRA,
  CATEGORIAS,
  AFIRMACIONES,
  AFIRMACION_CRITICA,
  cuadroVelocidad,
  TEXTO_VELOCIDAD,
  PREGUNTA_MESES,
  PREGUNTA_VELOCIDAD_PERCIBIDA,
  PREGUNTA_TASAS,
  NOTA_TASAS,
  puntajeReseña,
} from './lib/puntajeV8';
import {
  AVISO_LEGAL_VISTA,
  AVISO_LEGAL_VERSION,
  AVISO_LEGAL_FECHA,
  AVISO_LEGAL_TEXTO,
} from './lib/avisoLegal';

// ─────────────────────────────────────────────
//  TOKENS DE DISEÑO — estilo Airbnb
// ─────────────────────────────────────────────
const T = {
  bg:          "#FFFFFF",
  bgWarm:      "#F7F5F2",
  bgCard:      "#FFFFFF",
  bgMuted:     "#F3F0EC",
  border:      "#E8E4DF",
  borderMid:   "#D4CFC9",
  text:        "#1A1A1A",
  textMid:     "#6B6560",
  textLight:   "#A09890",
  orange:      "#E8612A",
  orangeSoft:  "#FDF1EC",
  orangeMid:   "#F5CDB8",
  green:       "#007A70",
  greenSoft:   "#E6F6F5",
  greenMid:    "#A0DDD9",
  blue:        "#0066CC",
  blueSoft:    "#EAF2FB",
  blueMid:     "#A8C8ED",
  yellow:      "#C27D00",
  yellowSoft:  "#FEF6E4",
  yellowMid:   "#F8D99A",
  red:         "#C0392B",
  redSoft:     "#FDEDEB",
  redMid:      "#F0ADA7",
  radius:      "16px",
  radiusSm:    "10px",
  radiusXl:    "24px",
  shadow:      "0 2px 16px rgba(0,0,0,0.07)",
  shadowHover: "0 8px 40px rgba(0,0,0,0.13)",
  shadowCard:  "0 1px 6px rgba(0,0,0,0.06)",
};

// ─────────────────────────────────────────────
//  PREGUNTAS DE LA ENCUESTA Y SUS PESOS
//  Para cambiar el peso de cada categoría:
//  1. Modificá el campo "peso" de cada pregunta
//  2. Asegurate de que todos los pesos sumen 1.00
// ─────────────────────────────────────────────
const PREGUNTAS = [
  { key: "transparencia",  emoji: "🔍", label: "Transparencia e integridad",                    peso: 0.25, campo_db: "puntaje_transparencia"  },
  { key: "velocidad",      emoji: "⚡", label: "Velocidad de aprobación de planos y permisos",  peso: 0.25, campo_db: "puntaje_velocidad"      },
  { key: "normativa",      emoji: "📋", label: "Claridad y accesibilidad de las normativas",    peso: 0.10, campo_db: "puntaje_normativa"      },
  { key: "previsibilidad", emoji: "🎯", label: "Previsibilidad y consistencia de los procesos", peso: 0.15, campo_db: "puntaje_previsibilidad"  },
  { key: "atencion",       emoji: "🤝", label: "Atención al público en dependencias municipales",peso: 0.10, campo_db: "puntaje_atencion"       },
  { key: "impuestos",      emoji: "💰", label: "Razonabilidad de tasas e impuestos municipales",peso: 0.15, campo_db: "puntaje_impuestos"      },
];

// ─────────────────────────────────────────────
//  HELPERS
// ─────────────────────────────────────────────
function puntajeAColor(puntaje) {
  if (!puntaje || puntaje === 0) return '#CCCCCC';
  const t    = Math.min(Math.max(puntaje / 5, 0), 1);
  const tc   = t * t;
  const hue  = tc * 152;
  const sat  = 88 - tc * 28;
  const lit  = 44 - tc * 8;
  return `hsl(${hue.toFixed(1)}, ${sat.toFixed(0)}%, ${lit.toFixed(0)}%)`;
}

const getScore = (s) => {
  const c = puntajeAColor(s);
  if (s >= 3.5) return { c, soft: T.greenSoft,  mid: T.greenMid,  label: "Favorable" };
  if (s >= 2.0) return { c, soft: T.yellowSoft, mid: T.yellowMid, label: "Moderado"  };
  return               { c, soft: T.redSoft,    mid: T.redMid,    label: "Difícil"   };
};

const formatFecha = (isoStr) => {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  return d.toLocaleDateString('es-AR', { year: 'numeric', month: 'short', day: 'numeric' });
};

// ─────────────────────────────────────────────
//  COMPONENTES BASE
// ─────────────────────────────────────────────
const Pill = ({ label, color }) => (
  <span style={{ display: "inline-block", padding: "3px 11px", borderRadius: 99, background: color + "18", color, fontSize: 11, fontWeight: 700 }}>
    {label}
  </span>
);

const Badge = ({ s, size = 56 }) => {
  const { c, soft, mid } = getScore(s || 0);
  return (
    <div style={{ width: size, height: size, borderRadius: size * 0.28, background: soft, border: `1.5px solid ${mid}`, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
      <span style={{ fontSize: size * 0.38, fontWeight: 800, color: c, lineHeight: 1 }}>{(s || 0).toFixed(1)}</span>
      {size > 50 && <span style={{ fontSize: 9, color: c, opacity: 0.7, letterSpacing: 1 }}>/ 5</span>}
    </div>
  );
};

const CatBar = ({ label, val, peso }) => {
  const { c } = getScore(val || 0);
  return (
    <div style={{ marginBottom: 13 }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}>
        <span style={{ fontSize: 13, color: T.textMid }}>{label} <span style={{ fontSize: 11, color: T.textLight }}>({Math.round(peso * 100)}%)</span></span>
        <span style={{ fontSize: 13, fontWeight: 700, color: c }}>{(val || 0).toFixed(1)}</span>
      </div>
      <div style={{ height: 6, background: T.bgMuted, borderRadius: 99, overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${((val || 0) / 5) * 100}%`, background: c, borderRadius: 99, transition: "width 0.7s cubic-bezier(.4,0,.2,1)" }} />
      </div>
    </div>
  );
};

const BtnPrimary = ({ children, onClick, full, disabled, style: extra }) => (
  <button onClick={onClick} disabled={disabled} style={{
    width: full ? "100%" : "auto", padding: "16px 32px", borderRadius: T.radius,
    background: disabled ? T.bgMuted : T.orange, border: "none",
    color: disabled ? T.textLight : "#fff", fontWeight: 700, fontSize: 16,
    cursor: disabled ? "not-allowed" : "pointer", fontFamily: "inherit",
    boxShadow: disabled ? "none" : `0 4px 18px ${T.orange}44`,
    transition: "all 0.15s", ...extra,
  }}
    onMouseEnter={e => !disabled && (e.currentTarget.style.transform = "translateY(-2px) scale(1.04)")}
    onMouseLeave={e => e.currentTarget.style.transform = "translateY(0) scale(1)"}
  >{children}</button>
);

const BtnGhost = ({ children, onClick }) => (
  <button onClick={onClick} style={{ padding: "12px 20px", borderRadius: T.radius, background: "transparent", border: `1.5px solid ${T.border}`, color: T.textMid, fontWeight: 600, fontSize: 14, cursor: "pointer", fontFamily: "inherit" }}>{children}</button>
);

// ─────────────────────────────────────────────
//  SKELETON LOADER (mientras carga Supabase)
// ─────────────────────────────────────────────
const Skeleton = ({ w = "100%", h = 16, radius = 8 }) => (
  <div style={{ width: w, height: h, borderRadius: radius, background: `linear-gradient(90deg, ${T.bgMuted} 25%, ${T.border} 50%, ${T.bgMuted} 75%)`, backgroundSize: "200% 100%", animation: "shimmer 1.5s infinite" }} />
);

// ─────────────────────────────────────────────
//  RANKING
// ─────────────────────────────────────────────
const CATEGORIAS_RANKING = [
  { key: "global",         label: "Índice Ponderado",                       campo: "puntaje_global",         invertir: false },
  { key: "transparencia",  label: "Transparencia e integridad",             campo: "puntaje_transparencia",  invertir: false },
  { key: "velocidad",      label: "Velocidad de aprobación",                campo: "puntaje_velocidad",      invertir: false },
  { key: "normativa",      label: "Claridad y accesibilidad normativa",     campo: "puntaje_normativa",      invertir: false },
  { key: "previsibilidad", label: "Previsibilidad y consistencia",          campo: "puntaje_previsibilidad", invertir: false },
  { key: "atencion",       label: "Atención al público",                    campo: "puntaje_atencion",       invertir: false },
  { key: "impuestos",      label: "Razonabilidad de tasas y aranceles",     campo: "puntaje_impuestos",      invertir: false },
  { key: "meses",          label: "Meses promedio de demora en aprobación", campo: null,                     invertir: true  },
];

const VistaRanking = ({ municipios, onRefresh }) => {
  const [categoria, setCategoria] = useState("global");
  const [mesesData, setMesesData] = useState([]);
  const [ultimaAct, setUltimaAct] = useState(new Date());

  const cargarMeses = useCallback(async () => {
    const data = await getMesesPromedio();
    setMesesData(data);
    setUltimaAct(new Date());
  }, []);

  useEffect(() => {
    cargarMeses();
    const interval = setInterval(() => { cargarMeses(); if (onRefresh) onRefresh(); }, 60000);
    return () => clearInterval(interval);
  }, [cargarMeses, onRefresh]);

  const catConfig = CATEGORIAS_RANKING.find(c => c.key === categoria);
  const isMeses   = categoria === "meses";
  const maxMeses  = mesesData.length ? Math.max(...mesesData.map(d => d.meses_promedio)) : 1;

  const buildTop = () => {
    if (isMeses) {
      return [...mesesData]
        .sort((a, b) => a.meses_promedio - b.meses_promedio)
        .slice(0, 10)
        .map(d => {
          const mun = municipios.find(m => m.id === d.municipio_id);
          return { nombre: mun?.nombre || "—", valor: d.meses_promedio, votos: d.count, _id: d.municipio_id };
        });
    }
    return municipios
      .filter(m => (m.total_votos || 0) >= 3 && (m[catConfig.campo] || 0) > 0)
      .sort((a, b) => b[catConfig.campo] - a[catConfig.campo])
      .slice(0, 10)
      .map(m => ({ nombre: m.nombre, valor: m[catConfig.campo], votos: m.total_votos, _id: m.id }));
  };

  const buildBottom = (excludeIds) => {
    if (isMeses) {
      return [...mesesData]
        .sort((a, b) => b.meses_promedio - a.meses_promedio)
        .filter(d => !excludeIds.has(d.municipio_id))
        .slice(0, 10)
        .map(d => {
          const mun = municipios.find(m => m.id === d.municipio_id);
          return { nombre: mun?.nombre || "—", valor: d.meses_promedio, votos: d.count };
        });
    }
    return municipios
      .filter(m => (m.total_votos || 0) >= 3 && (m[catConfig.campo] || 0) > 0 && !excludeIds.has(m.id))
      .sort((a, b) => a[catConfig.campo] - b[catConfig.campo])
      .slice(0, 10)
      .map(m => ({ nombre: m.nombre, valor: m[catConfig.campo], votos: m.total_votos }));
  };

  const top10     = buildTop();
  const top10Ids  = new Set(top10.map(r => r._id));
  const peor10    = buildBottom(top10Ids);

  const FilaRanking = ({ pos, nombre, valor, votos, esMejores }) => {
    const barColor = isMeses
      ? (esMejores ? T.green : T.red)
      : getScore(valor).c;
    const barSoft = isMeses
      ? (esMejores ? T.greenSoft : T.redSoft)
      : getScore(valor).soft;
    const barWidth = isMeses
      ? `${Math.min((valor / maxMeses) * 100, 100).toFixed(1)}%`
      : `${Math.min((valor / 5) * 100, 100).toFixed(1)}%`;
    const valorStr = isMeses
      ? `${valor.toFixed(1)} meses`
      : `${valor.toFixed(1)} / 5`;

    return (
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 0", borderBottom: `1px solid ${T.border}` }}>
        <span style={{ width: 26, textAlign: "right", fontSize: 14, fontWeight: 700, color: T.textLight, flexShrink: 0 }}>{pos}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 5 }}>
            <span style={{ fontSize: 14, fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nombre}</span>
            <span style={{ fontSize: 13, fontWeight: 700, color: barColor, marginLeft: 8, flexShrink: 0 }}>{valorStr}</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <div style={{ flex: 1, height: 7, borderRadius: 99, background: barSoft, overflow: "hidden" }}>
              <div style={{ height: "100%", width: barWidth, borderRadius: 99, background: barColor, transition: "width 0.4s ease" }} />
            </div>
            <span style={{ fontSize: 11, color: T.textLight, flexShrink: 0 }}>{votos} eval.</span>
          </div>
        </div>
      </div>
    );
  };

  const TablaRanking = ({ titulo, filas, esMejores }) => (
    <div style={{ flex: 1, background: T.bg, borderRadius: T.radiusXl, border: `1px solid ${T.border}`, padding: "28px 28px 18px", boxShadow: T.shadowCard }}>
      <h3 style={{ margin: "0 0 18px", fontSize: 20, fontWeight: 800, color: T.text }}>{titulo}</h3>
      {filas.length === 0
        ? <p style={{ fontSize: 13, color: T.textLight, textAlign: "center", padding: "24px 0" }}>Sin datos suficientes aún</p>
        : filas.map((f, i) => <FilaRanking key={i} pos={i + 1} nombre={f.nombre} valor={f.valor} votos={f.votos} esMejores={esMejores} />)
      }
      <p style={{ margin: "12px 0 0", fontSize: 11, color: T.textLight, fontStyle: "italic" }}>Solo se muestran municipios con 3 o más evaluaciones</p>
    </div>
  );

  return (
    <div style={{ flex: 1, width: "100%", padding: "52px 48px", animation: "fadeUp 0.25s ease" }}>
      <div style={{ maxWidth: 720, margin: "0 auto", textAlign: "center" }}>
        <p style={{ margin: "0 0 6px", fontSize: 12, color: T.orange, fontWeight: 700, letterSpacing: 2, textTransform: "uppercase" }}>Índice AMBA</p>
        <h1 className="ranking-heading" style={{ margin: "0 0 10px", fontSize: 42, fontWeight: 800, color: T.text, letterSpacing: -1 }}>
          <span style={{ whiteSpace: "nowrap" }}>Ranking de</span>{' '}
          <span style={{ color: T.orange }}>municipios</span>
        </h1>
        <p style={{ fontSize: 17, color: T.textMid, margin: "0 0 28px" }}>Compará el desempeño de cada municipio según la categoría que más te interesa.</p>
      </div>

      <div style={{ marginBottom: 28 }}>
        <select
          value={categoria}
          onChange={e => setCategoria(e.target.value)}
          style={{ padding: "12px 18px", borderRadius: T.radiusSm, border: `1.5px solid ${T.border}`, background: T.bg, color: T.text, fontSize: 15, fontFamily: "inherit", cursor: "pointer", outline: "none", minWidth: 300 }}
        >
          {CATEGORIAS_RANKING.map(c => (
            <option key={c.key} value={c.key}>{c.label}</option>
          ))}
        </select>
      </div>

      <div className="ranking-cols">
        <TablaRanking titulo="🏆 Top 10 — Mejores para construir" filas={top10} esMejores={true} />
        <TablaRanking titulo="⚠️ Peores 10 — Mayor dificultad" filas={peor10} esMejores={false} />
      </div>

      <p style={{ marginTop: 16, fontSize: 11, color: T.textLight, textAlign: "right" }}>
        Última actualización: {ultimaAct.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}
      </p>
    </div>
  );
};

// ─────────────────────────────────────────────
//  MODAL DE ENCUESTA
// ─────────────────────────────────────────────
const ModalEncuesta = ({ mun, usuario, onClose, onVotado }) => {
  const [paso, setPaso] = useState(usuario ? 1 : 0);
  const [email, setEmail] = useState("");
  const [tipoObra, setTipoObra] = useState("");
  const [respuestas, setRespuestas] = useState({});            // { categoria: { afirmacionId: bool } }
  const [presionInformal, setPresionInformal] = useState(false);
  const [velocidadPercibida, setVelocidadPercibida] = useState(0);
  const [meses, setMeses] = useState("");
  const [tasasPct, setTasasPct] = useState("");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState(null);
  const [linkEnviado, setLinkEnviado] = useState(false);
  // Consentimiento obligatorio (barrera de UI: NO persiste nada, NO toca la
  // RPC). `mostrarAviso` abre el aviso legal en un overlay no destructivo
  // que no pierde el estado del voto en curso.
  const [aceptaLegal, setAceptaLegal] = useState(false);
  const [mostrarAviso, setMostrarAviso] = useState(false);
  const [votoExistenteInfo, setVotoExistenteInfo] = useState(null);
  const [cargandoVotoExistente, setCargandoVotoExistente] = useState(false);

  // Precarga del voto existente. La identidad del voto en v8 es
  // (empresa, municipio, tipo_obra): por eso depende también de tipoObra.
  // Sin usuario o sin tipo de obra elegido no hay nada que precargar.
  useEffect(() => {
    if (!usuario || !tipoObra) {
      setVotoExistenteInfo(null);
      return;
    }
    let cancelado = false;
    setCargandoVotoExistente(true);
    (async () => {
      const resultado = await yaVoto(mun.id, tipoObra);
      if (cancelado) return;
      if (resultado.existe) {
        const v = resultado.votoActual;
        setRespuestas(v.respuestas || {});
        setPresionInformal(!!v.presionPagosInformales);
        setVelocidadPercibida(Number(v.velocidadPercibida) || 0);
        setMeses(v.meses === "" || v.meses == null ? "" : String(v.meses));
        setTasasPct(v.tasasPorcentaje === "" || v.tasasPorcentaje == null ? "" : String(v.tasasPorcentaje));
        setVotoExistenteInfo({ votoId: resultado.votoId });
      } else {
        // No hay voto para este tipo de obra → limpiar el formulario.
        setRespuestas({});
        setPresionInformal(false);
        setVelocidadPercibida(0);
        setMeses("");
        setTasasPct("");
        setVotoExistenteInfo(null);
      }
      setCargandoVotoExistente(false);
    })();
    return () => { cancelado = true; };
  }, [mun.id, usuario, tipoObra]);

  // % de tasas: opcional vacío permitido en la UI, pero obligatorio para enviar.
  const tasasNum = tasasPct.trim() === "" ? null : Number(tasasPct);
  const tasasOk  = tasasNum != null && isFinite(tasasNum) && tasasNum >= 0;

  // Categorías "trabajadas" (para la barra de progreso de 6 segmentos).
  const tieneTildes = (cat) =>
    !!respuestas[cat] && Object.values(respuestas[cat]).some(Boolean);
  const catsEngaged = [
    tieneTildes("transparencia") || presionInformal,
    tieneTildes("velocidad") || velocidadPercibida >= 1,
    tieneTildes("normativa"),
    tieneTildes("previsibilidad"),
    tieneTildes("atencion"),
    tieneTildes("tasas") || tasasOk,
  ];
  const prog  = catsEngaged.filter(Boolean).length;
  // Para enviar: tipo de obra + velocidad percibida (1-5) + % de tasas válido.
  const listo = !!tipoObra && velocidadPercibida >= 1 && velocidadPercibida <= 5 && tasasOk;
  const emailOk = email.includes("@") && email.includes(".");

  const handleLogin = async () => {
    setCargando(true); setError(null);
    const { error } = await loginConEmail(email);
    setCargando(false);
    if (error === "no_autorizado") { setError("Este correo no está habilitado para votar. Si tu empresa quiere participar, contactanos."); return; }
    if (error) { setError("No pudimos enviar el email por un problema técnico. Probá de nuevo en unos minutos y, si sigue fallando, contactanos."); return; }
    setLinkEnviado(true);
  };

  const handleEnviar = async () => {
    if (!listo) return;
    setCargando(true); setError(null);

    // Cálculo v8 (fuente única: puntajeV8.js). El cliente computa los
    // puntajes por categoría y guarda además los insumos crudos.
    const { categorias } = puntajeReseña({
      respuestas,
      presionPagosInformales: presionInformal,
      velocidadPercibida,
      tasasPorcentaje: tasasNum,
    });

    const payload = {
      municipioId:            mun.id,
      tipoObra,
      // "tasas" (v8) se guarda en la columna puntaje_impuestos (legacy).
      puntajeTransparencia:   categorias.transparencia,
      puntajeVelocidad:       categorias.velocidad,
      puntajeNormativa:       categorias.normativa,
      puntajeImpuestos:       categorias.tasas,
      puntajeAtencion:        categorias.atencion,
      puntajePrevisibilidad:  categorias.previsibilidad,
      mesesAprobacion:        meses.trim() === "" ? null : parseInt(meses, 10),
      velocidadPercibida:     velocidadPercibida || null,
      tasasPorcentaje:        tasasNum,
      presionPagosInformales: presionInformal,
      respuestas,
    };

    const { error } = votoExistenteInfo
      ? await actualizarVoto({ votoId: votoExistenteInfo.votoId, ...payload })
      : await enviarVoto(payload);

    setCargando(false);
    if (error) { setError("No se pudo registrar el voto. Intentá de nuevo."); return; }
    setPaso(2);
    if (onVotado) onVotado();
  };

  // Alterna una afirmación tildada dentro de su categoría.
  const toggleAfirmacion = (cat, id) => {
    setRespuestas(prev => {
      const actual = prev[cat] || {};
      return { ...prev, [cat]: { ...actual, [id]: !actual[id] } };
    });
  };

  // Fila-checkbox de una afirmación (normal o crítica).
  const renderAfirmacion = (cat, item, critica = false) => {
    const marcada = critica ? presionInformal : !!(respuestas[cat] && respuestas[cat][item.id]);
    const onClick = critica
      ? () => setPresionInformal(v => !v)
      : () => toggleAfirmacion(cat, item.id);
    const cMark   = critica ? T.red      : T.orange;
    const cSoft   = critica ? T.redSoft  : T.orangeSoft;
    const cBorder = critica ? T.redMid   : T.border;
    return (
      <button key={item.id} onClick={onClick} style={{
        display: "flex", alignItems: "flex-start", gap: 11, width: "100%", textAlign: "left",
        padding: "11px 13px", marginBottom: 8, borderRadius: T.radiusSm, cursor: "pointer",
        border: `1.5px solid ${marcada ? cMark : cBorder}`,
        background: marcada ? cSoft : T.bgWarm,
        fontFamily: "inherit", transition: "all 0.12s",
      }}>
        <span style={{
          flexShrink: 0, width: 20, height: 20, borderRadius: 6, marginTop: 1,
          border: `1.5px solid ${marcada ? cMark : T.borderMid}`,
          background: marcada ? cMark : T.bg,
          color: "#fff", fontSize: 13, fontWeight: 700, lineHeight: "18px", textAlign: "center",
        }}>{marcada ? "✓" : ""}</span>
        <span style={{ fontSize: 13, lineHeight: 1.5, color: marcada ? T.text : T.textMid }}>{item.texto}</span>
      </button>
    );
  };

  // Selector 1-5 de velocidad percibida.
  const renderVelocidad = () => (
    <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
      {[1, 2, 3, 4, 5].map(n => (
        <button key={n} onClick={() => setVelocidadPercibida(n)} style={{
          width: 44, height: 44, borderRadius: T.radiusSm, cursor: "pointer",
          border: `1.5px solid ${n === velocidadPercibida ? T.orange : T.border}`,
          background: n === velocidadPercibida ? T.orangeSoft : T.bgWarm,
          color: n === velocidadPercibida ? T.orange : T.textLight,
          fontSize: 16, fontWeight: 700, transition: "all 0.12s",
          transform: n === velocidadPercibida ? "scale(1.1)" : "scale(1)", fontFamily: "inherit",
        }}>{n}</button>
      ))}
    </div>
  );

  // En escritorio (>768px) el formulario se muestra como panel lateral derecho
  // (~50vw) sin tapar el mapa. En mobile/tablet se mantiene el modal centrado
  // actual. Se monta vía portal en document.body para que su position:fixed se
  // mida contra el viewport y no quede confinado al backdrop-filter del panel.
  const esDesktop = typeof window !== "undefined" && window.matchMedia("(min-width: 769px)").matches;

  return createPortal(
    <>
    <div style={esDesktop
      ? { position: "fixed", top: 0, right: 0, height: "100vh", zIndex: 2000 }
      : { position: "fixed", inset: 0, background: "rgba(26,26,26,0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2000, backdropFilter: "blur(6px)" }}>
      <div style={esDesktop
        ? { background: T.bg, height: "100vh", width: "max(50vw, 500px)", maxWidth: "92vw", overflowY: "auto", boxShadow: "-12px 0 48px rgba(0,0,0,0.18)", animation: "fadeUp 0.22s ease" }
        : { background: T.bg, borderRadius: T.radiusXl, width: 500, maxWidth: "92vw", maxHeight: "90vh", overflowY: "auto", boxShadow: "0 24px 80px rgba(0,0,0,0.18)", animation: "fadeUp 0.22s ease" }}>

        {/* Header */}
        <div style={{ padding: "28px 30px 22px", borderBottom: `1px solid ${T.border}` }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <p style={{ margin: "0 0 4px", fontSize: 11, color: T.textLight, letterSpacing: 2, textTransform: "uppercase" }}>
                {paso === 0 ? "Verificación" : paso === 1 ? `Paso 2 · Calificación` : "Listo"}
              </p>
              <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: T.text }}>
                {paso === 2 ? "¡Gracias por tu aporte!" : `Calificar ${mun.nombre}`}
              </h2>
            </div>
            <button onClick={onClose} style={{ width: 44, height: 44, borderRadius: "50%", border: `1.5px solid ${T.border}`, background: T.bg, cursor: "pointer", fontSize: 16, color: T.textLight }}>✕</button>
          </div>
          {paso === 1 && (
            <div style={{ display: "flex", gap: 5, marginTop: 18 }}>
              {[1, 2, 3, 4, 5, 6].map(i => (
                <div key={i} style={{ flex: 1, height: 4, borderRadius: 99, background: prog >= i ? T.orange : T.bgMuted, transition: "background 0.2s" }} />
              ))}
            </div>
          )}
        </div>

        <div style={{ padding: "24px 30px 28px" }}>
          {error && <div style={{ padding: "12px 14px", borderRadius: T.radiusSm, background: T.redSoft, border: `1px solid ${T.redMid}`, color: T.red, fontSize: 13, marginBottom: 16 }}>{error}</div>}

          {/* PASO 0: Login con email */}
          {paso === 0 && !linkEnviado && <>
            <p style={{ fontSize: 14, color: T.textMid, margin: "0 0 20px", lineHeight: 1.6 }}>Ingresá tu email para validar tu identidad. Te enviamos un link de acceso, sin contraseña.</p>
            <input type="email" placeholder="hola@ejemplo.com" value={email} onChange={e => setEmail(e.target.value)}
              style={{ width: "100%", padding: "14px 16px", borderRadius: T.radius, border: `1.5px solid ${emailOk ? T.orange : T.border}`, background: emailOk ? T.orangeSoft : T.bgWarm, color: T.text, fontSize: 14, outline: "none", boxSizing: "border-box", fontFamily: "inherit" }}
            />
            <p style={{ fontSize: 12, color: T.textLight, margin: "8px 0 22px" }}>📧 Una dirección = un voto por municipio.</p>
            <div style={{ display: "flex", gap: 12 }}>
              <BtnGhost onClick={onClose}>Cancelar</BtnGhost>
              <BtnPrimary onClick={handleLogin} disabled={!emailOk || cargando} style={{ flex: 1 }}>
                {cargando ? "Enviando..." : "Enviar link de acceso →"}
              </BtnPrimary>
            </div>
          </>}

          {paso === 0 && linkEnviado && (
            <div style={{ textAlign: "center", padding: "16px 0" }}>
              <div style={{ fontSize: 40, marginBottom: 12 }}>📧</div>
              <p style={{ fontSize: 15, color: T.text, fontWeight: 700, marginBottom: 8 }}>Revisá tu email</p>
              <p style={{ fontSize: 14, color: T.textMid, lineHeight: 1.6 }}>Enviamos un link a <strong>{email}</strong>. Hacé clic en él y volvé a esta página para calificar.</p>
            </div>
          )}

          {/* PASO 1: Encuesta v8 */}
          {paso === 1 && <>
            {/* 1 · Tipo de obra (obligatorio, define la identidad del voto) */}
            <div style={{ marginBottom: 22 }}>
              <p style={{ margin: "0 0 4px", fontSize: 11, color: T.textLight, letterSpacing: 1.5, textTransform: "uppercase", fontWeight: 700 }}>1 · Tipo de obra</p>
              <p style={{ margin: "0 0 10px", fontSize: 13, color: T.textMid, lineHeight: 1.5 }}>Elegí el tipo de obra que evaluás. Cada tipo se califica por separado.</p>
              <select value={tipoObra} onChange={e => setTipoObra(e.target.value)} style={{ width: "100%", padding: "12px 14px", borderRadius: T.radiusSm, border: `1.5px solid ${tipoObra ? T.orange : T.border}`, background: tipoObra ? T.orangeSoft : T.bgWarm, color: tipoObra ? T.text : T.textLight, fontSize: 14, fontFamily: "inherit" }}>
                <option value="">Seleccioná un tipo de obra…</option>
                {TIPOS_OBRA.map(t => <option key={t.slug} value={t.slug}>{t.label}</option>)}
              </select>
            </div>

            {!tipoObra && (
              <div style={{ padding: "16px 18px", borderRadius: T.radius, background: T.bgWarm, border: `1px dashed ${T.borderMid}`, color: T.textMid, fontSize: 13, lineHeight: 1.6 }}>
                Para continuar, elegí primero el tipo de obra.
              </div>
            )}

            {tipoObra && cargandoVotoExistente && (
              <div style={{ padding: "16px 18px", borderRadius: T.radius, background: T.bgWarm, border: `1px solid ${T.border}`, color: T.textMid, fontSize: 13 }}>
                Cargando…
              </div>
            )}

            {tipoObra && !cargandoVotoExistente && <>
              {votoExistenteInfo && (
                <div style={{ padding: "10px 14px", borderRadius: T.radiusSm, background: T.blueSoft, border: `1px solid ${T.blueMid}`, color: T.blue, fontSize: 13, marginBottom: 16 }}>
                  Ya calificaste este municipio para este tipo de obra. Estás editando tu reseña: los nuevos valores reemplazarán los anteriores.
                </div>
              )}

              {CATEGORIAS.map((c, idx) => (
                <div key={c.key} style={{ marginBottom: 24 }}>
                  <p style={{ margin: "0 0 10px", fontSize: 14, color: T.text, fontWeight: 700 }}>{idx + 2} · {c.label}</p>

                  {/* Afirmaciones de la categoría */}
                  {(AFIRMACIONES[c.key] || []).map(item => renderAfirmacion(c.key, item))}

                  {/* Bloque crítico al final de Transparencia */}
                  {c.key === "transparencia" && (
                    <div style={{ marginTop: 4 }}>
                      {renderAfirmacion("transparencia", AFIRMACION_CRITICA, true)}
                      <p style={{ margin: "2px 2px 0", fontSize: 11.5, color: T.red, lineHeight: 1.5 }}>
                        Si marcás esta afirmación, la categoría Transparencia se fija en 1 estrella.
                      </p>
                    </div>
                  )}

                  {/* Bloque cuantitativo de Velocidad */}
                  {c.key === "velocidad" && (
                    <div style={{ marginTop: 14, padding: 16, borderRadius: T.radius, background: T.bgWarm, border: `1px solid ${T.border}` }}>
                      <p style={{ margin: "0 0 6px", fontSize: 13, fontWeight: 600, color: T.text, lineHeight: 1.5 }}>{PREGUNTA_MESES}</p>
                      <input type="number" min="0" placeholder="Cantidad de meses" value={meses} onChange={e => setMeses(e.target.value)}
                        style={{ width: "100%", padding: "10px 14px", borderRadius: T.radiusSm, border: `1px solid ${T.border}`, background: T.bg, color: T.text, fontSize: 13, fontFamily: "inherit", boxSizing: "border-box" }}
                      />
                      <p style={{ margin: "6px 0 0", fontSize: 11.5, color: T.textLight, fontStyle: "italic" }}>Este dato es estadístico y no afecta tu puntaje.</p>

                      <p style={{ margin: "16px 0 6px", fontSize: 13, fontWeight: 600, color: T.text, lineHeight: 1.5 }}>{PREGUNTA_VELOCIDAD_PERCIBIDA}</p>
                      {renderVelocidad()}

                      <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 14, fontSize: 11.5 }}>
                        <thead>
                          <tr style={{ color: T.textLight, textAlign: "left" }}>
                            <th style={{ padding: "4px 6px", fontWeight: 600 }}>Plazo</th>
                            <th style={{ padding: "4px 6px", fontWeight: 600, textAlign: "center" }}>Puntaje</th>
                            <th style={{ padding: "4px 6px", fontWeight: 600 }}>Interpretación</th>
                          </tr>
                        </thead>
                        <tbody>
                          {cuadroVelocidad(tipoObra).map(f => (
                            <tr key={f.puntaje} style={{ borderTop: `1px solid ${T.border}`, color: T.textMid }}>
                              <td style={{ padding: "5px 6px" }}>{f.rango}</td>
                              <td style={{ padding: "5px 6px", textAlign: "center", fontWeight: 700, color: T.text }}>{f.puntaje}</td>
                              <td style={{ padding: "5px 6px" }}>{f.interpretacion}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <p style={{ margin: "10px 0 0", fontSize: 11.5, color: T.textLight, lineHeight: 1.5 }}>{TEXTO_VELOCIDAD}</p>
                    </div>
                  )}

                  {/* Bloque cuantitativo de Tasas */}
                  {c.key === "tasas" && (
                    <div style={{ marginTop: 14, padding: 16, borderRadius: T.radius, background: T.bgWarm, border: `1px solid ${T.border}` }}>
                      <p style={{ margin: "0 0 6px", fontSize: 13, fontWeight: 600, color: T.text, lineHeight: 1.5 }}>{PREGUNTA_TASAS}</p>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <input type="number" min="0" step="0.1" placeholder="Ej: 2.5" value={tasasPct} onChange={e => setTasasPct(e.target.value)}
                          style={{ width: "100%", padding: "10px 14px", borderRadius: T.radiusSm, border: `1.5px solid ${tasasOk ? T.orange : T.border}`, background: tasasOk ? T.orangeSoft : T.bg, color: T.text, fontSize: 13, fontFamily: "inherit", boxSizing: "border-box" }}
                        />
                        <span style={{ fontSize: 15, fontWeight: 700, color: T.textMid }}>%</span>
                      </div>
                      <p style={{ margin: "6px 0 0", fontSize: 11.5, color: T.textLight, lineHeight: 1.5 }}>{NOTA_TASAS}</p>
                    </div>
                  )}
                </div>
              ))}

              {/* Consentimiento obligatorio. El label "He leído y acepto el"
                  tilda el checkbox; el link abre el aviso legal en un overlay
                  no destructivo (no pierde el voto). Barrera de UI: nada se
                  persiste ni se pasa a la RPC. */}
              <div style={{ display: "flex", alignItems: "flex-start", gap: 11, margin: "4px 0 18px" }}>
                <input
                  id="acepta-legal"
                  type="checkbox"
                  checked={aceptaLegal}
                  onChange={e => setAceptaLegal(e.target.checked)}
                  style={{ width: 18, height: 18, marginTop: 1, accentColor: T.orange, flexShrink: 0, cursor: "pointer" }}
                />
                <span style={{ fontSize: 13, lineHeight: 1.5, color: T.textMid }}>
                  <label htmlFor="acepta-legal" style={{ cursor: "pointer" }}>He leído y acepto el </label>
                  <span onClick={() => setMostrarAviso(true)} style={{ color: T.orange, fontWeight: 700, textDecoration: "underline", cursor: "pointer" }}>aviso legal y descargo de responsabilidad</span>
                </span>
              </div>

              <BtnPrimary full onClick={handleEnviar} disabled={!listo || !aceptaLegal || cargando}>
                {cargando
                  ? "Enviando..."
                  : !listo
                    ? "Completá tipo de obra, velocidad y % de tasas"
                    : !aceptaLegal
                      ? "Aceptá el aviso legal para continuar"
                      : votoExistenteInfo
                        ? "Actualizar mi reseña →"
                        : "Enviar mi reseña →"}
              </BtnPrimary>
            </>}
          </>}

          {/* PASO 2: Confirmación */}
          {paso === 2 && (
            <div style={{ textAlign: "center", padding: "10px 0 8px" }}>
              <div style={{ width: 72, height: 72, borderRadius: "50%", background: T.greenSoft, border: `2px solid ${T.greenMid}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 32, margin: "0 auto 20px" }}>✓</div>
              <p style={{ fontSize: 15, color: T.textMid, lineHeight: 1.7, margin: "0 0 28px" }}>
                Tu calificación de <strong style={{ color: T.text }}>{mun.nombre}</strong> fue {votoExistenteInfo ? "actualizada" : "registrada"}. El índice se actualizará en los próximos minutos.
              </p>
              <BtnPrimary onClick={onClose}>Volver al mapa</BtnPrimary>
            </div>
          )}
        </div>
      </div>
    </div>

    {/* Overlay del aviso legal — abre por encima del formulario sin perder
        el voto en curso. Mismo texto que la vista (fuente única: avisoLegal.js). */}
    {mostrarAviso && (
      <div onClick={() => setMostrarAviso(false)} style={{ position: "fixed", inset: 0, background: "rgba(26,26,26,0.55)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2100, backdropFilter: "blur(6px)", padding: 16 }}>
        <div onClick={e => e.stopPropagation()} style={{ background: T.bg, borderRadius: T.radiusXl, width: 640, maxWidth: "94vw", maxHeight: "88vh", overflowY: "auto", boxShadow: "0 24px 80px rgba(0,0,0,0.22)", animation: "fadeUp 0.2s ease" }}>
          <div style={{ position: "sticky", top: 0, background: T.bg, padding: "22px 26px 16px", borderBottom: `1px solid ${T.border}`, display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
            <div>
              <h2 style={{ margin: "0 0 4px", fontSize: 19, fontWeight: 800, color: T.text }}>{AVISO_LEGAL_TEXTO.titulo}</h2>
              <p style={{ margin: 0, fontSize: 12, color: T.textLight }}>Versión {AVISO_LEGAL_VERSION} · Última actualización: {AVISO_LEGAL_FECHA}</p>
            </div>
            <button onClick={() => setMostrarAviso(false)} style={{ width: 40, height: 40, borderRadius: "50%", border: `1.5px solid ${T.border}`, background: T.bg, cursor: "pointer", fontSize: 15, color: T.textLight, flexShrink: 0 }}>✕</button>
          </div>
          <div style={{ padding: "20px 26px 26px" }}>
            <ol style={{ margin: 0, paddingLeft: 22, display: "flex", flexDirection: "column", gap: 15 }}>
              {AVISO_LEGAL_TEXTO.puntos.map((p, i) => (
                <li key={i} style={{ fontSize: 14, color: T.textMid, lineHeight: 1.65 }}>
                  {p.titulo && <strong style={{ color: T.text }}>{p.titulo}: </strong>}
                  {p.texto}
                </li>
              ))}
            </ol>
            <div style={{ marginTop: 22, textAlign: "right" }}>
              <BtnGhost onClick={() => setMostrarAviso(false)}>Cerrar</BtnGhost>
            </div>
          </div>
        </div>
      </div>
    )}
    </>,
    document.body
  );
};

// ─────────────────────────────────────────────
//  PANEL LATERAL DEL MUNICIPIO
// ─────────────────────────────────────────────
const PanelMunicipio = ({ mun, usuario, onClose, onVotado }) => {
  const [tab, setTab]               = useState("datos");
  const [showSurvey, setShowSurvey] = useState(false);
  const [documentos, setDocumentos]   = useState([]);
  const [cargando, setCargando]       = useState(false);

  const { c, soft, label } = getScore(mun.puntaje_global || 0);

  // Cargar documentos según la pestaña activa
  useEffect(() => {
    if (tab === "normativa" && documentos.length === 0) {
      setCargando(true);
      getDocumentos(mun.id).then(({ data }) => {
        setDocumentos(data || []);
        setCargando(false);
      });
    }
  }, [tab]);

  if (!mun.id) {
    return (
      <div style={{ position: "absolute", top: 0, right: 0, width: 380, height: "100%", background: "rgba(255,255,255,0.85)", backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)", borderLeft: "1px solid rgba(255,255,255,0.6)", display: "flex", flexDirection: "column", zIndex: 20, boxShadow: "-12px 0 48px rgba(0,0,0,0.12)", animation: "slideIn 0.22s ease" }}>
        <div style={{ padding: "26px 26px 20px", borderBottom: `1px solid ${T.border}` }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <h2 style={{ margin: 0, fontSize: 24, fontWeight: 800, color: T.text, letterSpacing: -0.5 }}>{mun.nombre}</h2>
            <button onClick={onClose} style={{ width: 44, height: 44, borderRadius: "50%", border: `1.5px solid ${T.border}`, background: T.bg, color: T.textLight, cursor: "pointer", fontSize: 14 }}>✕</button>
          </div>
        </div>
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 32, textAlign: "center" }}>
          <div>
            <div style={{ fontSize: 40, marginBottom: 16 }}>🏗</div>
            <p style={{ fontSize: 15, color: T.textMid, lineHeight: 1.7, margin: 0 }}>
              Este municipio aún no está disponible en la plataforma.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ position: "absolute", top: 0, right: 0, width: 380, height: "100%", background: "rgba(255,255,255,0.85)", backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)", borderLeft: "1px solid rgba(255,255,255,0.6)", display: "flex", flexDirection: "column", zIndex: 20, boxShadow: "-12px 0 48px rgba(0,0,0,0.12)", animation: "slideIn 0.22s ease" }}>

      {/* Header */}
      <div style={{ padding: "26px 26px 20px", background: `linear-gradient(160deg, ${soft} 0%, #fff 100%)`, borderBottom: `1px solid ${T.border}` }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <p style={{ margin: "0 0 4px", fontSize: 11, color: T.textLight, letterSpacing: 2, textTransform: "uppercase" }}>{mun.region}</p>
            <h2 style={{ margin: 0, fontSize: 24, fontWeight: 800, color: T.text, letterSpacing: -0.5 }}>{mun.nombre}</h2>
          </div>
          <button onClick={onClose} style={{ width: 44, height: 44, borderRadius: "50%", border: `1.5px solid ${T.border}`, background: T.bg, color: T.textLight, cursor: "pointer", fontSize: 14 }}>✕</button>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 16, marginTop: 18 }}>
          <Badge s={mun.puntaje_global} size={66} />
          <div>
            <Pill label={label} color={c} />
            <p style={{ margin: "8px 0 0", fontSize: 13, color: T.textMid }}>
              <strong style={{ color: T.text }}>{mun.total_votos || 0}</strong> evaluaciones
              {mun.meses_promedio && <> · <strong style={{ color: T.text }}>{mun.meses_promedio} meses</strong> prom.</>}
            </p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", padding: "0 10px", borderBottom: `1px solid ${T.border}` }}>
        {[["datos", "Datos"], ["normativa", "Normativa"]].map(([t, l]) => (
          <button key={t} onClick={() => setTab(t)} style={{ flex: 1, padding: "14px 4px", background: "none", border: "none", borderBottom: tab === t ? `2px solid ${T.orange}` : "2px solid transparent", color: tab === t ? T.orange : T.textLight, fontWeight: tab === t ? 700 : 500, cursor: "pointer", fontSize: 12, fontFamily: "inherit" }}>{l}</button>
        ))}
      </div>

      {/* Contenido */}
      <div style={{ flex: 1, overflowY: "auto", padding: "22px 26px" }}>

        {tab === "datos" && <>
          {PREGUNTAS.map(p => (
            <CatBar key={p.key} label={p.label.split(" ").slice(0, 3).join(" ")} val={mun[p.campo_db]} peso={p.peso} />
          ))}
          {(mun.puntaje_global || 0) < 2.5 && (
            <div style={{ marginTop: 18, padding: "14px 16px", borderRadius: T.radius, background: T.redSoft, border: `1px solid ${T.redMid}` }}>
              <p style={{ margin: "0 0 4px", fontSize: 13, color: T.red, fontWeight: 700 }}>⚠ Atención</p>
              <p style={{ margin: 0, fontSize: 13, color: "#7B2021", lineHeight: 1.5 }}>Este municipio presenta dificultades administrativas significativas.</p>
            </div>
          )}
          {(mun.puntaje_global || 0) >= 3.5 && (
            <div style={{ marginTop: 18, padding: "14px 16px", borderRadius: T.radius, background: T.greenSoft, border: `1px solid ${T.greenMid}` }}>
              <p style={{ margin: "0 0 4px", fontSize: 13, color: T.green, fontWeight: 700 }}>✓ Condiciones favorables</p>
              <p style={{ margin: 0, fontSize: 13, color: "#005A55", lineHeight: 1.5 }}>Alta transparencia y agilidad. Recomendado para nuevos desarrollos.</p>
            </div>
          )}
        </>}

        {tab === "normativa" && (
          cargando
            ? <Skeleton h={56} radius={12} />
            : documentos.length === 0
              ? <p style={{ fontSize: 14, color: T.textLight, textAlign: "center", marginTop: 32 }}>Aún no hay documentos cargados para este municipio.</p>
              : documentos.map((d, i) => (
                <a key={i} href={d.archivo_url} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "14px 16px", background: T.bgWarm, borderRadius: T.radius, marginBottom: 10, border: `1px solid ${T.border}`, cursor: "pointer" }}>
                    <div style={{ width: 40, height: 40, borderRadius: T.radiusSm, background: T.orangeSoft, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 800, color: T.orange }}>{d.formato}</div>
                    <div style={{ flex: 1 }}>
                      <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: T.text }}>{d.nombre}</p>
                      <p style={{ margin: "2px 0 0", fontSize: 11, color: T.textLight }}>{d.tipo} · {d.anio}</p>
                    </div>
                    <span style={{ color: T.orange, fontWeight: 700, fontSize: 18 }}>↓</span>
                  </div>
                </a>
              ))
        )}
      </div>

      {/* CTA */}
      <div style={{ padding: "16px 26px 22px", borderTop: `1px solid ${T.border}` }}>
        <BtnPrimary full onClick={() => setShowSurvey(true)}>
          Calificar {mun.nombre} →
        </BtnPrimary>
      </div>

      {showSurvey && <ModalEncuesta mun={mun} usuario={usuario} onClose={() => setShowSurvey(false)} onVotado={() => { setShowSurvey(false); if (onVotado) onVotado(); }} />}
    </div>
  );
};

// ─────────────────────────────────────────────
//  NODO DEL MAPA
// ─────────────────────────────────────────────
// NOTA: En la versión de producción estos nodos se reemplazan
// por polígonos GeoJSON reales usando Leaflet.js.
// Este componente sirve como placeholder visual.



// ─────────────────────────────────────────────
//  APP PRINCIPAL
// ─────────────────────────────────────────────
// Botón "Calificar" del panel 3D: abre la misma encuesta que el panel de siempre
const CalificarMapa3D = ({ mun, usuario, onVotado }) => {
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <BtnPrimary full onClick={() => setAbierta(true)} style={{ padding: "12px 20px" }}>Calificar {mun.nombre} →</BtnPrimary>
      {abierta && <ModalEncuesta mun={mun} usuario={usuario} onClose={() => setAbierta(false)} onVotado={() => { setAbierta(false); onVotado(); }} />}
    </>
  );
};

const MOSTRAR_NOTICIAS = false;

// Filtro del mapa por categoría de calificación. El valor por defecto es el
// Índice Municipal (puntaje_global). Cada subcategoría usa su columna ya
// agregada en `municipios` (la mantiene el trigger recalcular_puntajes), por
// eso el mapa se repinta sin pedir nada a la base.
const CATEGORIAS_MAPA = [
  { campo: "puntaje_global",         label: "Índice Municipal" },
  { campo: "puntaje_transparencia",  label: "Transparencia e integridad" },
  { campo: "puntaje_velocidad",      label: "Velocidad de aprobación" },
  { campo: "puntaje_normativa",      label: "Claridad y accesibilidad de la normativa" },
  { campo: "puntaje_previsibilidad", label: "Previsibilidad y consistencia" },
  { campo: "puntaje_atencion",       label: "Atención al público" },
  { campo: "puntaje_impuestos",      label: "Razonabilidad de las tasas" },
];

export default function App() {
  const [municipios, setMunicipios] = useState([]);
  const [activo, setActivo]         = useState(null);
  const [vista, setVista]           = useState("mapa");
  const [filtro, setFiltro]         = useState("Todos");
  const [categoriaMapa, setCategoriaMapa]   = useState("puntaje_global"); // categoría que colorea el mapa
  const [usuario, setUsuario]       = useState(null);
  const [articulos, setArticulos]   = useState([]);
  const [cargando, setCargando]     = useState(true);
  const [mostrarModalCalificar, setMostrarModalCalificar] = useState(false);
  const [menuAbierto, setMenuAbierto] = useState(false);
  // Tarea 6 — formulario de contacto
  const [contactForm, setContactForm]       = useState({ nombre: "", email: "", tipoConsulta: "", mensaje: "" });
  const [enviandoContacto, setEnviandoContacto] = useState(false);
  const [contactoEnviado, setContactoEnviado]   = useState(false);
  const [errorContacto, setErrorContacto]       = useState(null);

  const refreshMunicipios = useCallback(async () => {
    const { data } = await getMunicipios();
    if (data) setMunicipios(data);
  }, []);

  // Carga inicial de datos
  useEffect(() => {
    const cargarDatos = async () => {
      setCargando(true);
      const [{ data: munis }, { data: arts }, user] = await Promise.all([
        getMunicipios(),
        getArticulos(),
        getUsuarioActual(),
      ]);
      setMunicipios(munis || []);
      setArticulos(arts || []);
      setUsuario(user);
      setCargando(false);
    };
    cargarDatos();

    // Escuchar cambios de sesión (cuando el usuario valida su email).
    // La sesión vive en el Dominio A (cliente supabaseA), no en B.
    import('./lib/supabase').then(({ supabaseA }) => {
      const { data: listener } = supabaseA.auth.onAuthStateChange((_event, session) => {
        setUsuario(session?.user || null);
      });
      return () => listener.subscription.unsubscribe();
    });
  }, []);

  // Inyectar fuente y animaciones
  useEffect(() => {
    const link = document.createElement("link");
    link.href = "https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap";
    link.rel = "stylesheet"; document.head.appendChild(link);
    const s = document.createElement("style");
    s.textContent = `
      @keyframes slideIn { from{transform:translateX(20px);opacity:0} to{transform:translateX(0);opacity:1} }
      @keyframes fadeUp  { from{transform:translateY(16px);opacity:0} to{transform:translateY(0);opacity:1} }
      @keyframes ripple  { 0%{transform:scale(1);opacity:0.5} 100%{transform:scale(1.7);opacity:0} }
      @keyframes shimmer { 0%{background-position:200% 0} 100%{background-position:-200% 0} }
      * { box-sizing:border-box; }
      ::-webkit-scrollbar{width:4px} ::-webkit-scrollbar-track{background:transparent}
      ::-webkit-scrollbar-thumb{background:${T.borderMid};border-radius:2px}
      .nav-links { display:flex; gap:0; align-items:center; }
      .nav-cta   { display:flex; align-items:center; }
      .nav-logo-inst { display:flex; align-items:center; }
      .nav-hamburger { display:none; background:none; border:none; font-size:22px; cursor:pointer; color:${T.text}; padding:8px; line-height:1; }
      .ranking-cols { display:flex; gap:24px; align-items:flex-start; }
      .vista-noticias { padding: 52px 48px; }
      @media (max-width:768px) {
        .nav-links, .nav-cta, .nav-logo-inst { display:none !important; }
        .nav-hamburger { display:block !important; }
        .ranking-cols { flex-direction:column; }
        .vista-noticias { padding: 32px 16px; }
      }
      .hero-bar {
        width: 100%;
        padding: 1.25rem 3rem;
        border-radius: 0;
        background: #FFFAF7;
        border-bottom: 1px solid ${T.orangeMid};
        display: flex;
        flex-direction: column;
        align-items: center;
        text-align: center;
      }
      .hero-left {
        display: flex;
        flex-direction: column;
        gap: 0.35rem;
        align-items: center;
      }
      @media (max-width:768px) {
        .hero-bar {
          flex-direction: column;
          align-items: center;
          padding: 1rem;
        }
        .hero-bar h1 {
          font-size: 1.1rem !important;
          letter-spacing: normal !important;
          line-height: 1.3 !important;
          word-break: break-word;
        }
      }
    `;
    document.head.appendChild(s);
  }, []);

  // Municipios que se pasan al mapa. El mapa colorea siempre por
  // `puntaje_global`; con el Índice Municipal se usa tal cual, y con una
  // subcategoría se reemplaza `puntaje_global` por la columna elegida (que ya
  // viene agregada en `municipios`) para repintar el mapa sin tocar la base.
  const municipiosMapa = categoriaMapa === "puntaje_global"
    ? municipios
    : municipios.map(m => ({ ...m, puntaje_global: Number(m[categoriaMapa]) || 0 }));

  // Tras votar: relee los puntajes y actualiza el municipio abierto
  const refrescarActivo = async () => {
    const { data } = await getMunicipios();
    if (data) {
      setMunicipios(data);
      const updated = data.find(m => m.id === activo.id);
      if (updated) setActivo(updated);
    }
  };

  const regiones = ["Todos", "CABA", "GBA Norte", "GBA Oeste", "GBA Sur"];
  const filtrados = filtro === "Todos" ? municipios : municipios.filter(m => m.region === filtro);

  const mejor = municipios.length ? [...municipios].sort((a, b) => (b.puntaje_global || 0) - (a.puntaje_global || 0))[0] : null;
  const peor  = municipios.length ? [...municipios].sort((a, b) => (a.puntaje_global || 0) - (b.puntaje_global || 0))[0] : null;
  const prom  = municipios.length ? (municipios.reduce((a, m) => a + (m.puntaje_global || 0), 0) / municipios.length).toFixed(2) : "0.00";
  const totalVotos = municipios.reduce((a, m) => a + (m.total_votos || 0), 0).toLocaleString("es-AR");

  return (
    <div style={{ fontFamily: "'Manrope', sans-serif", background: T.bgWarm, color: T.text, minHeight: "100vh", display: "flex", flexDirection: "column" }}>

      {/* NAVBAR */}
      <nav style={{ background: "rgba(255,255,255,0.95)", backdropFilter: "blur(16px)", borderBottom: `1px solid ${T.border}`, padding: "0 48px", display: "flex", alignItems: "center", height: 64, gap: 32, position: "sticky", top: 0, zIndex: 1000, boxShadow: `0 1px 0 ${T.border}` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <img src="/logo-icono.png" alt="MuniLupa ícono" style={{ height: "48px", width: "auto", objectFit: "contain" }} />
          <div>
            <div style={{ fontSize: 21, fontWeight: 800, color: T.text, letterSpacing: -0.5 }}>Muni<span style={{ color: T.orange }}>lupa</span></div>
            <div style={{ fontSize: 10, color: T.textLight, letterSpacing: 1.5, textTransform: "uppercase", whiteSpace: "nowrap" }}>Gestión Municipal a la vista</div>
          </div>
        </div>

        <div className="nav-links">
          {[["mapa", "Mapa"], ["ranking", "Ranking"], ...(MOSTRAR_NOTICIAS ? [["noticias", "Noticias"]] : []), ["metodologia", "Metodología"], ["contacto", "Contacto"]].map(([v, l]) => (
            <button key={v} onClick={() => setVista(v)} style={{ background: "none", border: "none", padding: "22px 16px", cursor: "pointer", borderBottom: vista === v ? `2px solid ${T.orange}` : "2px solid transparent", color: vista === v ? T.text : T.textMid, fontWeight: vista === v ? 700 : 500, fontSize: 15, fontFamily: "inherit" }}>{l}</button>
          ))}
        </div>

        <div style={{ flex: 1 }} />

        {/* Logo institucional CEDU + AEV — decorativo, a la izquierda del CTA, oculto en mobile */}
        <img className="nav-logo-inst" src="/logo-cedu-aev.png" alt="CEDU + AEV" style={{ height: "34px", width: "auto", objectFit: "contain" }} />

        {/* Indicador de sesión — desktop */}
        <div className="nav-cta">
          {usuario
            ? <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span style={{ fontSize: 13, color: T.textMid }}>✓ {usuario.email}</span>
                <button onClick={cerrarSesion} style={{ fontSize: 13, color: T.textLight, background: "none", border: `1px solid ${T.border}`, padding: "7px 14px", borderRadius: T.radiusSm, cursor: "pointer", fontFamily: "inherit" }}>Salir</button>
              </div>
            : <BtnPrimary onClick={() => setMostrarModalCalificar(true)}>Calificar municipio</BtnPrimary>
          }
        </div>

        {/* Botón hamburguesa — mobile */}
        <button className="nav-hamburger" onClick={() => setMenuAbierto(m => !m)}>
          {menuAbierto ? "✕" : "☰"}
        </button>
      </nav>

      {/* Menú desplegable mobile */}
      {menuAbierto && (
        <div style={{ position: "fixed", top: 62, left: 0, right: 0, background: T.bg, borderBottom: `1px solid ${T.border}`, padding: "12px 24px 20px", display: "flex", flexDirection: "column", gap: 0, zIndex: 999, boxShadow: "0 8px 24px rgba(0,0,0,0.08)" }}>
          {[["mapa", "Mapa"], ["ranking", "Ranking"], ...(MOSTRAR_NOTICIAS ? [["noticias", "Noticias"]] : []), ["metodologia", "Metodología"], ["contacto", "Contacto"]].map(([v, l]) => (
            <button key={v} onClick={() => { setVista(v); setMenuAbierto(false); }} style={{ background: "none", border: "none", textAlign: "left", padding: "13px 0", cursor: "pointer", borderBottom: `1px solid ${T.border}`, color: vista === v ? T.orange : T.text, fontWeight: vista === v ? 700 : 500, fontSize: 15, fontFamily: "inherit" }}>{l}</button>
          ))}
          <div style={{ marginTop: 14 }}>
            {usuario
              ? <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span style={{ fontSize: 12, color: T.textMid }}>✓ {usuario.email}</span>
                  <button onClick={() => { cerrarSesion(); setMenuAbierto(false); }} style={{ fontSize: 12, color: T.textLight, background: "none", border: `1px solid ${T.border}`, padding: "6px 12px", borderRadius: T.radiusSm, cursor: "pointer", fontFamily: "inherit" }}>Salir</button>
                </div>
              : <BtnPrimary full onClick={() => { setMostrarModalCalificar(true); setMenuAbierto(false); }}>Calificar municipio</BtnPrimary>
            }
          </div>
        </div>
      )}
      {mostrarModalCalificar && (
        <ModalCalificar
          alCerrar={() => setMostrarModalCalificar(false)}
          alConfirmarMunicipio={(municipioElegido) => {
            // Busca el municipio en la lista y abre la encuesta
            const mun = municipios.find(
              m => m.nombre.toLowerCase() === municipioElegido.toLowerCase()
            );
            if (mun) {
              setActivo(mun);
            }
            setMostrarModalCalificar(false);
          }}
        />
      )}

      {/* VISTA: MAPA */}
      {vista === "mapa" && (
        <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
          {/* HERO */}
          <div className="hero-bar">
            {/* Bloque izquierdo: textos */}
            <div className="hero-left">
              <p style={{ margin: 0, fontSize: 12, color: T.orange, letterSpacing: "0.15em", textTransform: "uppercase", fontWeight: 600 }}>
                NUEVO · ÍNDICE MUNICIPAL DE CONSTRUCCIÓN
              </p>
              <h1 style={{ margin: 0, fontSize: 40, fontWeight: 800, color: T.text, lineHeight: 1.2 }}>
                El primer mapa que revela en qué{" "}
                <span style={{ fontWeight: 800, fontStyle: "italic", color: T.orange }}>municipios</span>{" "}
                es más{" "}
                <span style={{ fontWeight: 800, color: "#2E7D32" }}>fácil</span>{" "}
                o{" "}
                <span style={{ fontWeight: 800, color: T.red }}>difícil</span>{" "}
                construir
              </h1>
              <p style={{ margin: 0, fontSize: 17, color: "#555" }}>
                Transparencia, tiempos y burocracia municipio por municipio.
              </p>
            </div>
          </div>
          {/* Stats — Bento Grid */}
          <div style={{ background: T.bgWarm, borderBottom: `1px solid ${T.border}`, padding: "16px 48px" }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 14, maxWidth: 1440, margin: "0 auto" }}>
              {cargando
                ? [1,2,3,4].map(i => <Skeleton key={i} w="100%" h={80} radius={16} />)
                : [
                    { label: "Promedio AMBA",    val: prom + " / 5.0",  col: getScore(parseFloat(prom)).c },
                    { label: "Evaluaciones",     val: totalVotos,        col: T.blue },
                    { label: "Mejor índice",     val: mejor?.nombre,     col: T.green },
                    { label: "Mayor dificultad", val: peor?.nombre,      col: T.red },
                  ].map((s, i) => (
                    <div key={i} style={{ borderRadius: 16, background: T.bg, boxShadow: T.shadowCard, padding: "18px 22px", border: `1px solid ${T.border}`, display: "flex", flexDirection: "column", gap: 5, alignItems: "center" }}>
                      <p style={{ margin: 0, fontSize: 11, color: T.textLight, letterSpacing: 1.5, textTransform: "uppercase", textAlign: "center" }}>{s.label}</p>
                      <p style={{ margin: 0, fontSize: 22, fontWeight: 800, color: s.col, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", textAlign: "center" }}>{s.val || "—"}</p>
                    </div>
                  ))
              }
            </div>
          </div>
          {/* CTA */}
          <div style={{ display: "flex", justifyContent: "center", margin: "1rem 0" }}>
            <div style={{ padding: "0.6rem 1.4rem", borderRadius: 999, background: "#F5F5F5", border: "1px solid #E0E0E0", color: "#333", fontSize: 13, whiteSpace: "nowrap" }}>
              👆 Hacé clic en tu municipio para ver su estadística y puntuarlo
            </div>
          </div>
          {/* Filtro por categoría de calificación. La pill principal
              ("Índice Municipal") lleva acento permanente — estrella, texto
              naranja en negrita y un separador que la distingue del grupo. */}
          <div style={{ display: "flex", justifyContent: "center", alignItems: "center", flexWrap: "wrap", gap: 8, padding: "0 16px" }}>
            {CATEGORIAS_MAPA.map(c => {
              const sel = categoriaMapa === c.campo;
              const principal = c.campo === "puntaje_global";
              return (
                <Fragment key={c.campo}>
                  <button onClick={() => setCategoriaMapa(c.campo)} aria-pressed={sel} style={{
                    minHeight: MAPA_3D ? 44 : undefined,
                    padding: "0.45rem 0.95rem", borderRadius: 999, cursor: "pointer", fontFamily: "inherit", fontSize: 13,
                    display: "inline-flex", alignItems: "center", gap: 6,
                    border: `1px solid ${principal || sel ? T.orange : T.border}`,
                    background: sel ? T.orangeSoft : T.bg,
                    color: principal || sel ? T.orange : T.textMid,
                    fontWeight: principal || sel ? 700 : 500, transition: "all 0.12s",
                  }}>
                    {principal && <span aria-hidden="true" style={{ fontSize: 12 }}>★</span>}
                    {c.label}
                  </button>
                  {principal && (
                    <span aria-hidden="true" style={{ flexShrink: 0, width: 1, height: 22, background: T.borderMid, margin: "0 2px" }} />
                  )}
                </Fragment>
              );
            })}
          </div>
          <div style={{ width: '100%', position: 'relative' }}>
            {MAPA_3D ? (
              <Mapa3D
                municipios={municipiosMapa}
                seleccionado={activo?.nombre}
                onSeleccionar={(mun) => setActivo(municipios.find(m => m.id === mun?.id) || mun)}
              >
                {activo && (
                  <PanelMapa3D
                    key={activo.id}
                    mun={activo}
                    municipios={municipios}
                    categoria={CATEGORIAS_MAPA.find(c => c.campo === categoriaMapa)}
                    onClose={() => setActivo(null)}
                    accion={<CalificarMapa3D mun={activo} usuario={usuario} onVotado={refrescarActivo} />}
                  />
                )}
              </Mapa3D>
            ) : (
              <MapaPoligonos
                municipios={municipiosMapa}
                onSeleccionar={(mun) => setActivo(municipios.find(m => m.id === mun?.id) || mun)}
              />
            )}
            {activo && !MAPA_3D && (
              <div style={{ position: 'absolute', inset: 0, zIndex: 1000 }}>
                <PanelMunicipio
                  mun={activo}
                  usuario={usuario}
                  onClose={() => setActivo(null)}
                  onVotado={refrescarActivo}
                />
              </div>
            )}
          </div>
          {/* Leyenda — única, centrada, siempre visible */}
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, padding: "8px 16px" }}>
            <div style={{ width: "min(320px, 90vw)", height: 14, borderRadius: 99, background: "linear-gradient(to right, hsl(0,85%,45%), hsl(45,90%,42%), hsl(152,60%,36%))" }} />
            <div style={{ width: "min(320px, 90vw)", display: "flex", justifyContent: "space-between" }}>
              <span style={{ fontSize: 11, color: T.textMid }}>Difícil</span>
              <span style={{ fontSize: 11, color: T.textMid }}>Moderado</span>
              <span style={{ fontSize: 11, color: T.textMid }}>Favorable</span>
            </div>
          </div>
        </div>
      )}

      {/* VISTA: RANKING */}
      {vista === "ranking" && (
        <VistaRanking municipios={municipios} onRefresh={refreshMunicipios} />
      )}

      {/* VISTA: NOTICIAS */}
      {MOSTRAR_NOTICIAS && vista === "noticias" && (
        <div className="vista-noticias" style={{ flex: 1, width: "100%", animation: "fadeUp 0.25s ease" }}>
          <div style={{ maxWidth: 720, margin: "0 auto", textAlign: "center" }}>
            <p style={{ margin: "0 0 6px", fontSize: 12, color: T.orange, fontWeight: 700, letterSpacing: 2, textTransform: "uppercase" }}>Blog & Noticias</p>
            <h1 style={{ margin: "0 0 10px", fontSize: "clamp(22px, 7vw, 42px)", fontWeight: 800, color: T.text, letterSpacing: -1, lineHeight: 1.2 }}>Para <span style={{ color: T.orange }}>desarrolladores</span> e inversores</h1>
            <p style={{ fontSize: 17, color: T.textMid, margin: "0 0 40px" }}>Normativa, análisis y novedades del sector en el AMBA.</p>
          </div>

          {cargando
            ? <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(290px,1fr))", gap: 22 }}>
                {[1,2,3].map(i => <Skeleton key={i} h={320} radius={16} />)}
              </div>
            : articulos.length === 0
              ? null
              : <>
                  {articulos.find(a => a.destacado) && (() => {
                    const dest = articulos.find(a => a.destacado);
                    return (
                      <div className="featured-article" style={{ display: "flex", borderRadius: T.radiusXl, overflow: "hidden", background: T.bg, boxShadow: T.shadowHover, border: `1px solid ${T.border}`, marginBottom: 32, cursor: "pointer" }}>
                        {dest.imagen_url && <div className="featured-article-image" style={{ width: "42%", flexShrink: 0, overflow: "hidden", minHeight: 280 }}><img src={dest.imagen_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} onError={e => e.target.style.display = "none"} /></div>}
                        <div style={{ padding: "36px 40px" }}>
                          <Pill label="DESTACADO" color={T.orange} />
                          <h2 style={{ margin: "14px 0 14px", fontSize: 24, fontWeight: 800, color: T.text, lineHeight: 1.35 }}>{dest.titulo}</h2>
                          <p style={{ fontSize: 15, color: T.textMid, lineHeight: 1.7, margin: "0 0 18px" }}>{dest.resumen}</p>
                          <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
                            <span style={{ fontSize: 12, color: T.textLight }}>{formatFecha(dest.created_at)}</span>
                            <span style={{ fontSize: 13, color: T.orange, fontWeight: 700 }}>Leer artículo →</span>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(300px,1fr))", gap: 24 }}>
                    {articulos.filter(a => !a.destacado).map((n, i) => (
                      <div key={i} style={{ background: T.bg, borderRadius: T.radiusXl, overflow: "hidden", border: `1px solid ${T.border}`, cursor: "pointer", boxShadow: T.shadowCard, transition: "box-shadow 0.2s, transform 0.2s" }}
                        onMouseEnter={e => { e.currentTarget.style.boxShadow = T.shadowHover; e.currentTarget.style.transform = "translateY(-4px)"; }}
                        onMouseLeave={e => { e.currentTarget.style.boxShadow = T.shadowCard; e.currentTarget.style.transform = "translateY(0)"; }}
                      >
                        {n.imagen_url && <div style={{ height: 200, overflow: "hidden", background: T.bgMuted }}><img src={n.imagen_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} onError={e => e.target.style.display = "none"} /></div>}
                        <div style={{ padding: "24px 26px 26px" }}>
                          <div style={{ marginBottom: 12 }}><Pill label={n.categoria} color={T.blue} /></div>
                          <h3 style={{ margin: "0 0 12px", fontSize: 17, fontWeight: 700, color: T.text, lineHeight: 1.45 }}>{n.titulo}</h3>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <span style={{ fontSize: 12, color: T.textLight }}>{formatFecha(n.created_at)}</span>
                            <span style={{ fontSize: 13, color: T.orange, fontWeight: 700 }}>Leer →</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
          }

          {/* ── Noticias externas — carrusel ────────────────── */}
          <div style={{ marginTop: articulos.length > 0 ? 48 : 0 }}>
            <NoticiasCarrusel />
          </div>
        </div>
      )}


      {/* VISTA: METODOLOGÍA */}
      {vista === "metodologia" && (
        <div style={{ flex: 1, width: "100%", padding: "52px 48px", animation: "fadeUp 0.25s ease" }}>
          <div style={{ maxWidth: 720, margin: "0 auto", textAlign: "center" }}>
            <p style={{ margin: "0 0 6px", fontSize: 12, color: T.orange, fontWeight: 700, letterSpacing: 2, textTransform: "uppercase" }}>Transparencia</p>
            <h1 className="metodologia-heading" style={{ margin: "0 0 10px", fontSize: 42, fontWeight: 800, color: T.text, letterSpacing: -1, lineHeight: 1.2 }}>Metodología & <span style={{ color: T.orange }}>Privacidad</span></h1>
            <p style={{ fontSize: 17, color: T.textMid, marginBottom: 36, lineHeight: 1.7 }}>Munilupa reúne la experiencia real de las empresas desarrolladoras y constructoras del AMBA. Los índices reflejan esa experiencia agregada, no la posición de ninguna organización ni partido político.</p>
          </div>
          <div style={{ maxWidth: 860, margin: "0 auto", display: "flex", flexDirection: "column", gap: 14 }}>
            {[
              { icon: "⚖️", titulo: "¿Cómo se calcula el índice?", texto: `Transparencia (25%) · Velocidad de aprobación (25%) · Claridad normativa (10%) · Previsibilidad (15%) · Atención al público (10%) · Razonabilidad de tasas (15%). El índice de cada municipio se calcula en dos pasos: primero se promedian todas las reseñas de cada empresa —incluidos sus distintos tipos de obra— para obtener un único valor por empresa, y luego se promedian esos valores entre empresas (una empresa = un voto). Así, calificar más tipos de obra no otorga más peso. En el mapa podés ver el Índice Municipal general o aislar cualquiera de las seis categorías.` },
              { icon: "🙋", titulo: "¿Quién puede participar?", texto: "Munilupa es una herramienta cerrada: solo pueden votar las empresas previamente autorizadas que forman parte de la cámara CEDU+AEV, pero es escalable a otras cámaras y/o empresas invitadas. Antes de habilitar el voto, el sistema valida que la empresa esté autorizada. Solicitamos calificar únicamente los municipios donde la empresa efectivamente trabajó. Si tu empresa no forma parte de las cámaras y querés sumarte, escribinos." },
              { icon: "🏗️", titulo: "¿Por qué diferenciamos por tipo de obra?", texto: "No es lo mismo aprobar una vivienda unifamiliar que un desarrollo urbanístico o una nave industrial. Cada empresa califica según el tipo de obra que tramitó, para que las comparaciones sean entre casos parecidos." },
              { icon: "🛡️", titulo: "¿Cómo se evitan votos duplicados?", texto: "Quien vota es la empresa, no una persona ni un email en particular. Cada empresa registra un voto por municipio y por tipo de obra; si vuelve a calificar, se actualiza su reseña anterior en lugar de sumar una nueva. Si la empresa cambia su email de contacto, conserva su historial de votos. Así garantizamos: una empresa = un voto por municipio y tipo de obra." },
              { icon: "🔒", titulo: "Privacidad de tus datos", texto: "Separamos por completo quién sos de lo que votás. La autorización (tu email y tu empresa) vive en un sistema administrado por la cámara; tu voto se guarda en un sistema distinto, asociado únicamente a un identificador opaco, sin tu email ni el nombre de tu empresa. Ninguna de las dos partes puede, por sí sola, vincular un voto con quién lo emitió. El voto es ANÓNIMO. A nivel de empresa solo puede verse si participó o no —nunca el contenido de su voto—. Cumplimos con la Ley 25.326 de Protección de Datos Personales de la República Argentina.", enlaceAviso: true },
            ].map((s, i) => (
              <div key={i} className="metodologia-card" style={{ background: T.bg, border: `1px solid ${T.border}`, borderRadius: T.radius, padding: "28px 36px", display: "flex", alignItems: "flex-start", gap: 22, boxShadow: T.shadowCard }}>
                <div style={{ fontSize: 32, width: 48, flexShrink: 0, textAlign: "center", marginTop: 2 }}>{s.icon}</div>
                <div style={{ flex: 1, textAlign: "left" }}>
                  <p style={{ margin: "0 0 8px", fontSize: 19, fontWeight: 700, color: T.text }}>{s.titulo}</p>
                  <p style={{ margin: 0, fontSize: 15, color: T.textMid, lineHeight: 1.7 }}>{s.texto}</p>
                  {s.enlaceAviso && (
                    <p style={{ margin: "10px 0 0", fontSize: 14, color: T.textMid, lineHeight: 1.7 }}>
                      Para más detalle, consultá el <span style={{ color: T.orange, fontWeight: 700, cursor: "pointer" }} onClick={() => setVista(AVISO_LEGAL_VISTA)}>Aviso Legal y descargo de responsabilidad →</span>
                    </p>
                  )}
                </div>
              </div>
            ))}
            {/* Sponsor */}
            <div style={{ marginTop: 18, padding: "26px 36px", borderRadius: T.radiusXl, background: `linear-gradient(135deg, ${T.orangeSoft}, #FFF)`, border: `1.5px solid ${T.orangeMid}`, display: "flex", alignItems: "flex-start", gap: 22 }}>
              <div style={{ width: 48, flexShrink: 0, textAlign: "center", fontSize: 30, marginTop: 2 }}>🤝</div>
              <div style={{ flex: 1, textAlign: "left" }}>
                <p style={{ margin: "0 0 4px", fontSize: 12, color: T.orange, fontWeight: 700, letterSpacing: 1.5, textTransform: "uppercase" }}>Patrocinios</p>
                <p style={{ margin: 0, fontSize: 15, color: T.textMid }}>¿Tu empresa quiere llegar a desarrolladores del AMBA? <span style={{ color: T.orange, fontWeight: 700, cursor: "pointer" }} onClick={() => setVista("contacto")}>Hablemos →</span></p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VISTA: AVISO LEGAL — hogar canónico del texto (fuente única:
          src/lib/avisoLegal.js). Todo enlaza acá; no se duplica. */}
      {vista === AVISO_LEGAL_VISTA && (
        <div style={{ flex: 1, width: "100%", padding: "52px 48px", animation: "fadeUp 0.25s ease" }}>
          <div style={{ maxWidth: 720, margin: "0 auto", textAlign: "center" }}>
            <p style={{ margin: "0 0 6px", fontSize: 12, color: T.orange, fontWeight: 700, letterSpacing: 2, textTransform: "uppercase" }}>Legal</p>
            <h1 style={{ margin: "0 0 10px", fontSize: 42, fontWeight: 800, color: T.text, letterSpacing: -1, lineHeight: 1.2 }}>{AVISO_LEGAL_TEXTO.titulo}</h1>
            <p style={{ fontSize: 13, color: T.textLight, marginBottom: 36 }}>
              Versión {AVISO_LEGAL_VERSION} · Última actualización: {AVISO_LEGAL_FECHA}
            </p>
          </div>
          <div style={{ maxWidth: 760, margin: "0 auto", background: T.bg, border: `1px solid ${T.border}`, borderRadius: T.radius, padding: "36px 40px", boxShadow: T.shadowCard }}>
            <ol style={{ margin: 0, paddingLeft: 24, display: "flex", flexDirection: "column", gap: 18 }}>
              {AVISO_LEGAL_TEXTO.puntos.map((p, i) => (
                <li key={i} style={{ fontSize: 15, color: T.textMid, lineHeight: 1.7 }}>
                  {p.titulo && <strong style={{ color: T.text }}>{p.titulo}: </strong>}
                  {p.texto}
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}

      {/* VISTA: CONTACTO */}
      {vista === "contacto" && (
        <div style={{ flex: 1, width: "100%", padding: "52px 48px", animation: "fadeUp 0.25s ease", display: "flex", flexDirection: "column", alignItems: "center"}}>
          <p style={{ margin: "0 0 6px", fontSize: 12, color: T.orange, fontWeight: 700, letterSpacing: 2, textTransform: "uppercase" }}>Escribinos</p>
          <h1 style={{ margin: "0 0 10px", fontSize: 42, fontWeight: 800, color: T.text, letterSpacing: -1 }}>
            <span style={{ color: T.orange }}>Contacto</span>
          </h1>
          <p style={{ fontSize: 17, color: T.textMid, margin: "0 0 36px", lineHeight: 1.7, textAlign: "center" }}>
            ¿Encontraste un error, querés dar feedback o hablar de patrocinios? Completá el formulario y te respondemos.
          </p>

          {contactoEnviado ? (
            <div style={{ maxWidth: 520, textAlign: "center", padding: "40px 0" }}>
              <div style={{ width: 72, height: 72, borderRadius: "50%", background: T.greenSoft, border: `2px solid ${T.greenMid}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 32, margin: "0 auto 20px" }}>✓</div>
              <p style={{ fontSize: 18, fontWeight: 700, color: T.text, margin: "0 0 10px" }}>¡Mensaje enviado!</p>
              <p style={{ fontSize: 14, color: T.textMid, lineHeight: 1.6 }}>Gracias por contactarnos. Te respondemos a la brevedad.</p>
              <div style={{ marginTop: 24 }}>
                <BtnGhost onClick={() => { setContactoEnviado(false); setContactForm({ nombre: "", email: "", tipoConsulta: "", mensaje: "" }); }}>Enviar otro mensaje</BtnGhost>
              </div>
            </div>
          ) : (
            <div style={{ maxWidth: 680, margin: "0 auto" }}>
              {errorContacto && (
                <div style={{ padding: "12px 14px", borderRadius: T.radiusSm, background: T.redSoft, border: `1px solid ${T.redMid}`, color: T.red, fontSize: 13, marginBottom: 20 }}>{errorContacto}</div>
              )}
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: T.textMid, marginBottom: 7, letterSpacing: 0.5 }}>NOMBRE</label>
                    <input
                      type="text"
                      placeholder="Tu nombre"
                      value={contactForm.nombre}
                      onChange={e => setContactForm(f => ({ ...f, nombre: e.target.value }))}
                      style={{ width: "100%", padding: "14px 18px", borderRadius: T.radiusSm, border: `1.5px solid ${T.border}`, background: T.bg, color: T.text, fontSize: 16, fontFamily: "inherit", outline: "none", boxSizing: "border-box" }}
                    />
                  </div>
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: T.textMid, marginBottom: 7, letterSpacing: 0.5 }}>EMAIL</label>
                    <input
                      type="email"
                      placeholder="tu@email.com"
                      value={contactForm.email}
                      onChange={e => setContactForm(f => ({ ...f, email: e.target.value }))}
                      style={{ width: "100%", padding: "14px 18px", borderRadius: T.radiusSm, border: `1.5px solid ${T.border}`, background: T.bg, color: T.text, fontSize: 16, fontFamily: "inherit", outline: "none", boxSizing: "border-box" }}
                    />
                  </div>
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: T.textMid, marginBottom: 7, letterSpacing: 0.5 }}>TIPO DE CONSULTA</label>
                  <select
                    value={contactForm.tipoConsulta}
                    onChange={e => setContactForm(f => ({ ...f, tipoConsulta: e.target.value }))}
                    style={{ width: "100%", padding: "14px 18px", borderRadius: T.radiusSm, border: `1.5px solid ${T.border}`, background: T.bg, color: contactForm.tipoConsulta ? T.text : T.textLight, fontSize: 16, fontFamily: "inherit", outline: "none" }}
                  >
                    <option value="">Seleccioná una opción</option>
                    {["Feedback", "Error técnico", "Publicidad / Patrocinio", "Otro"].map(o => <option key={o}>{o}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: T.textMid, marginBottom: 7, letterSpacing: 0.5 }}>MENSAJE</label>
                  <textarea
                    placeholder="Escribí tu mensaje..."
                    value={contactForm.mensaje}
                    onChange={e => setContactForm(f => ({ ...f, mensaje: e.target.value }))}
                    rows={5}
                    maxLength={1000}
                    style={{ width: "100%", padding: "14px 18px", borderRadius: T.radiusSm, border: `1.5px solid ${T.border}`, background: T.bg, color: T.text, fontSize: 16, fontFamily: "inherit", outline: "none", resize: "vertical", boxSizing: "border-box", minHeight: 140 }}
                  />
                  {contactForm.mensaje.length > 0 && (
                    <p style={{ margin: "4px 0 0", fontSize: 11, color: T.textLight, textAlign: "right" }}>{contactForm.mensaje.length}/1000</p>
                  )}
                </div>
                <BtnPrimary
                  full
                  disabled={enviandoContacto}
                  onClick={async () => {
                    if (!contactForm.nombre || !contactForm.email || !contactForm.tipoConsulta || !contactForm.mensaje) {
                      setErrorContacto("Por favor completá todos los campos.");
                      return;
                    }
                    setEnviandoContacto(true); setErrorContacto(null);
                    const { error } = await enviarContacto({
                      nombre:       contactForm.nombre,
                      email:        contactForm.email,
                      tipoConsulta: contactForm.tipoConsulta,
                      mensaje:      contactForm.mensaje,
                    });
                    setEnviandoContacto(false);
                    if (error) { setErrorContacto("No se pudo enviar el mensaje. Intentá de nuevo."); return; }
                    setContactoEnviado(true);
                  }}
                >
                  {enviandoContacto ? "Enviando..." : "Enviar mensaje →"}
                </BtnPrimary>
              </div>
            </div>
          )}
        </div>
      )}

      {/* FAB — Calificar municipio (solo mobile, oculto en Contacto para no tapar el formulario) */}
      {vista !== "contacto" && <button
        className="fab-mobile"
        onClick={() => setMostrarModalCalificar(true)}
        title="Calificar municipio"
        style={{
          position: "fixed", bottom: 88, right: 24,
          width: 56, height: 56, borderRadius: "50%",
          background: T.orange, color: "#fff", fontSize: 22,
          boxShadow: `0 4px 20px ${T.orange}88`,
          zIndex: 1100, border: "none", cursor: "pointer",
          alignItems: "center", justifyContent: "center",
          fontFamily: "inherit",
          transition: "transform 0.2s ease, box-shadow 0.2s ease",
          lineHeight: 1,
        }}
        onMouseEnter={e => { e.currentTarget.style.transform = "scale(1.12)"; }}
        onMouseLeave={e => { e.currentTarget.style.transform = "scale(1)"; }}
      >★</button>}

      {/* FOOTER */}
      <footer style={{ borderTop: `1px solid ${T.border}`, padding: "20px 32px", display: "flex", justifyContent: "space-between", alignItems: "center", background: T.bg, fontSize: 13, color: T.textLight, flexWrap: "wrap", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontWeight: 800, fontSize: 15, color: T.text }}>Muni<span style={{ color: T.orange }}>lupa</span></span>
          <span style={{ color: T.borderMid }}>·</span>
          <span>© 2026 · Gestión Municipal a la vista</span>
        </div>
        <div style={{ display: "flex", gap: 22 }}>
          <span style={{ cursor: "pointer" }} onClick={() => setVista(AVISO_LEGAL_VISTA)}>Aviso Legal</span>
          <span style={{ cursor: "pointer" }} onClick={() => setVista("metodologia")}>Metodología</span>
          <span style={{ cursor: "pointer" }} onClick={() => setVista("contacto")}>Contacto</span>
        </div>
      </footer>
    </div>
  );
}
