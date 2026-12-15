/* ==========================================================================
   Altas y bajas de plazas por proyecto · Grupo Rolsa · CANAM
   Lógica del tablero. Sin dependencias externas: todo se calcula en el navegador.
   ========================================================================== */
(function () {
  'use strict';

  const DATA = window.DATOS_ALTAS_BAJAS;
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const NUM_KEYS = ['iniciales', 'altas', 'bajas', 'neta', 'aLaFecha'];
  const ORDENES_GRAFICA = ['neta-desc', 'neta-asc', 'nombre-asc'];
  const ORDENES_TABLA = ['nombre', 'iniciales', 'altas', 'bajas', 'neta', 'aLaFecha', 'tipo'];
  const TIPOS_TODOS = ['todos', 'incremento', 'disminucion', 'sin-cambio'];
  const COMENTARIO_OPTS = ['todos', 'con', 'sin'];

  const COLS = [
    { key: 'nombre', label: 'Proyecto', left: true, sortable: true },
    { key: 'iniciales', label: 'Plazas iniciales', sortable: true },
    { key: 'altas', label: 'Total altas', sortable: true },
    { key: 'bajas', label: 'Total bajas', sortable: true },
    { key: 'neta', label: 'Diferencia neta', sortable: true },
    { key: 'aLaFecha', label: 'Plazas a la fecha', sortable: true },
    { key: 'tipo', label: 'Tipo de diferencia', left: true, sortable: true },
    { key: 'comentario', label: 'Comentarios', left: true, sortable: false }
  ];

  /* ---------------------------------------------------------------- utilidades */
  const $ = function (sel, ctx) { return (ctx || document).querySelector(sel); };
  const $$ = function (sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); };

  function closestEl(el, sel) { return el && el.closest ? el.closest(sel) : null; }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function norm(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  function setText(sel, txt) {
    const el = $(sel);
    if (el) el.textContent = txt;
  }

  function fmtSigned(n) {
    if (n > 0) return '+' + n;
    if (n < 0) return '−' + Math.abs(n);
    return '0';
  }

  function fmtPct(v) {
    return (Math.round(v * 10) / 10).toFixed(1).replace('.', ',') + '%';
  }

  function fmtPctSigned(v) {
    if (v > 0) return '+' + fmtPct(v);
    if (v < 0) return '−' + fmtPct(Math.abs(v));
    return fmtPct(0);
  }

  function plural(n, singular, pluralForm) {
    return n === 1 ? singular : pluralForm;
  }

  function fechaCorta(iso) {
    if (!iso) return '—';
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso));
    if (!m) return String(iso);
    return parseInt(m[3], 10) + ' ' + MESES[parseInt(m[2], 10) - 1] + ' ' + m[1];
  }

  function fechaHora(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    try {
      return new Intl.DateTimeFormat('es-SV', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d);
    } catch (e) {
      return d.toLocaleString('es-SV');
    }
  }

  function tipoLabel(p) {
    if (p.tipoClave === 'incremento') return 'Incremento';
    if (p.tipoClave === 'disminucion') return 'Disminución';
    return 'Sin cambio';
  }

  function tipoPill(p) {
    if (p.tipoClave === 'incremento') return 'good';
    if (p.tipoClave === 'disminucion') return 'bad';
    return 'muted';
  }

  /* ---------------------------------------------------------------- datos */
  function mostrarError(mensaje) {
    const k = $('#alertas');
    if (k) k.innerHTML = '<div class="alerta alerta--bad"><span class="alerta__icon" aria-hidden="true">!</span><div>' + esc(mensaje) + '</div></div>';
  }

  function iniciar() {
    if (!DATA || !Array.isArray(DATA.proyectos) || DATA.proyectos.length === 0) {
      mostrarError('No se pudieron cargar los datos del tablero (data/datos.js). Ejecuta tools/extract-data.ps1 y vuelve a publicar.');
      return;
    }

    const META = DATA.meta || {};
    const PROYECTOS = DATA.proyectos.map(function (p) {
      const neta = Number(p.neta) || 0;
      return {
        id: p.id,
        fila: p.fila,
        nombre: String(p.nombre || ''),
        iniciales: Number(p.iniciales) || 0,
        altas: Number(p.altas) || 0,
        bajas: Number(p.bajas) || 0,
        neta: neta,
        aLaFecha: Number(p.aLaFecha) || 0,
        tipo: String(p.tipo || ''),
        tipoClave: p.tipoClave || (neta > 0 ? 'incremento' : neta < 0 ? 'disminucion' : 'sin-cambio'),
        comentario: String(p.comentario || '')
      };
    });

    /* ------------------------------------------------------------ estado */
    const params = new URLSearchParams(location.search);
    const paramTipo = params.get('tipo');
    const paramCom = params.get('comentario');
    const paramOrden = params.get('orden');
    const paramDir = params.get('dir');
    const paramGrafica = params.get('grafica');
    const ordenInicial = ORDENES_TABLA.indexOf(paramOrden) >= 0 ? paramOrden : 'neta';
    let dirInicial;
    if (paramDir === 'asc' || paramDir === 'desc') dirInicial = paramDir;
    else dirInicial = (ordenInicial === 'nombre' || ordenInicial === 'tipo') ? 'asc' : 'desc';

    const state = {
      tipo: TIPOS_TODOS.indexOf(paramTipo) >= 0 ? paramTipo : 'todos',
      comentario: COMENTARIO_OPTS.indexOf(paramCom) >= 0 ? paramCom : 'todos',
      busqueda: params.get('q') || '',
      ordenTabla: { key: ordenInicial, dir: dirInicial },
      ordenNeta: ORDENES_GRAFICA.indexOf(paramGrafica) >= 0 ? paramGrafica : 'neta-desc'
    };
    if (state.tipo === 'sin-cambio' && !PROYECTOS.some(function (p) { return p.tipoClave === 'sin-cambio'; })) state.tipo = 'todos';

    function syncUrl() {
      try {
        const p = new URLSearchParams();
        if (state.tipo !== 'todos') p.set('tipo', state.tipo);
        if (state.comentario !== 'todos') p.set('comentario', state.comentario);
        if (state.busqueda.trim() !== '') p.set('q', state.busqueda.trim());
        if (state.ordenTabla.key !== 'neta' || state.ordenTabla.dir !== 'desc') {
          p.set('orden', state.ordenTabla.key);
          p.set('dir', state.ordenTabla.dir);
        }
        if (state.ordenNeta !== 'neta-desc') p.set('grafica', state.ordenNeta);
        const qs = p.toString();
        history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
      } catch (e) { /* algunos navegadores no permiten replaceState en file:// */ }
    }

    /* ------------------------------------------------------------ filtros y cálculos */
    function matchTipo(p, tipo) { return tipo === 'todos' || p.tipoClave === tipo; }
    function matchComentario(p, c) {
      if (c === 'todos') return true;
      return c === 'con' ? p.comentario !== '' : p.comentario === '';
    }
    function getFiltrados() {
      return PROYECTOS.filter(function (p) { return matchTipo(p, state.tipo) && matchComentario(p, state.comentario); });
    }
    function filtroActivo() { return state.tipo !== 'todos' || state.comentario !== 'todos'; }

    function describirFiltro() {
      const partes = [];
      if (state.tipo === 'incremento') partes.push('Incremento en plazas');
      else if (state.tipo === 'disminucion') partes.push('Disminución en plazas');
      else if (state.tipo === 'sin-cambio') partes.push('Sin cambio');
      if (state.comentario === 'con') partes.push('Con comentario');
      else if (state.comentario === 'sin') partes.push('Sin comentario');
      return partes.join(' · ');
    }

    function computeResumen(list) {
      const r = {
        proyectos: list.length, iniciales: 0, altas: 0, bajas: 0, neta: 0, aLaFecha: 0,
        incr: 0, decr: 0, same: 0, conAltas: 0, conBajas: 0, conCom: 0, sinCom: 0, pctNeto: 0
      };
      list.forEach(function (p) {
        r.iniciales += p.iniciales; r.altas += p.altas; r.bajas += p.bajas; r.neta += p.neta; r.aLaFecha += p.aLaFecha;
        if (p.tipoClave === 'incremento') r.incr++;
        else if (p.tipoClave === 'disminucion') r.decr++;
        else r.same++;
        if (p.altas > 0) r.conAltas++;
        if (p.bajas > 0) r.conBajas++;
        if (p.comentario !== '') r.conCom++; else r.sinCom++;
      });
      r.pctNeto = r.iniciales !== 0 ? (100 * r.neta / r.iniciales) : 0;
      return r;
    }

    function coincideBusqueda(p, q) {
      if (!q) return true;
      return norm(p.nombre).indexOf(q) >= 0 || norm(p.comentario).indexOf(q) >= 0 ||
        norm(p.tipo).indexOf(q) >= 0 || norm(tipoLabel(p)).indexOf(q) >= 0;
    }

    function ordenarTabla(list) {
      const key = state.ordenTabla.key;
      const dir = state.ordenTabla.dir === 'asc' ? 1 : -1;
      return list.slice().sort(function (a, b) {
        let d = 0;
        if (NUM_KEYS.indexOf(key) >= 0) d = a[key] - b[key];
        else if (key === 'tipo') d = tipoLabel(a).localeCompare(tipoLabel(b), 'es', { sensitivity: 'base' });
        else d = String(a[key]).localeCompare(String(b[key]), 'es', { sensitivity: 'base' });
        if (d === 0) d = a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' });
        return d * dir;
      });
    }

    function ordenarNeta(list) {
      const arr = list.slice();
      const porNombre = function (a, b) { return a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }); };
      if (state.ordenNeta === 'nombre-asc') arr.sort(porNombre);
      else if (state.ordenNeta === 'neta-asc') arr.sort(function (a, b) { return a.neta - b.neta || a.aLaFecha - b.aLaFecha || porNombre(a, b); });
      else arr.sort(function (a, b) { return b.neta - a.neta || b.aLaFecha - a.aLaFecha || porNombre(a, b); });
      return arr;
    }

    function getTablaRows() {
      const q = norm(state.busqueda.trim());
      return ordenarTabla(getFiltrados().filter(function (p) { return coincideBusqueda(p, q); }));
    }

    /* ------------------------------------------------------------ meta */
    function renderMeta() {
      const total = computeResumen(PROYECTOS);
      const n = PROYECTOS.length;
      setText('#hero-resumen', n + ' ' + plural(n, 'proyecto', 'proyectos') + ' en seguimiento.');
      setText('#meta-proyectos', String(n));
      setText('#meta-plazas', String(total.aLaFecha));
      setText('#meta-actualizado', fechaCorta(META.fuenteActualizada));
      setText('#footer-actualizado', fechaCorta(META.fuenteActualizada));
      setText('#footer-generado', fechaHora(META.generado));
      if (META.descarga) {
        const a = $('#btn-descargar'); if (a) a.setAttribute('href', META.descarga);
        const b = $('#link-excel'); if (b) b.setAttribute('href', META.descarga);
      }
      if (META.elaboradoPor) {
        const credito = $('#footer-credito');
        if (credito) credito.textContent = 'Elaborado por ' + META.elaboradoPor + '.';
      }
    }

    /* ------------------------------------------------------------ chips de filtros */
    function chipHTML(grupo, valor, label, count, pressed, dot) {
      const disabled = count === 0 && !pressed;
      return '<button type="button" class="chip" data-grupo="' + grupo + '" data-valor="' + valor + '" aria-pressed="' + (pressed ? 'true' : 'false') + '"' + (disabled ? ' disabled' : '') + '>' +
        (dot ? '<i class="chip__dot" style="--dot:' + dot + '" aria-hidden="true"></i>' : '') +
        esc(label) + ' <span class="chip__count">' + count + '</span></button>';
    }

    function renderChips() {
      const contTipo = $('#chips-tipo');
      const contCom = $('#chips-comentario');

      const baseTipo = PROYECTOS.filter(function (p) { return matchComentario(p, state.comentario); });
      const cTipo = { todos: baseTipo.length, incremento: 0, disminucion: 0, 'sin-cambio': 0 };
      baseTipo.forEach(function (p) { cTipo[p.tipoClave] = (cTipo[p.tipoClave] || 0) + 1; });
      const opsTipo = [
        { v: 'todos', label: 'Todos', dot: 'var(--gold)' },
        { v: 'incremento', label: 'Incremento', dot: 'var(--covered)' }
      ];
      if (cTipo['sin-cambio'] > 0) opsTipo.push({ v: 'sin-cambio', label: 'Sin cambio', dot: 'var(--muted-2)' });
      opsTipo.push({ v: 'disminucion', label: 'Disminución', dot: 'var(--uncovered)' });
      if (contTipo) {
        contTipo.innerHTML = opsTipo.map(function (o) {
          return chipHTML('tipo', o.v, o.label, cTipo[o.v] || 0, state.tipo === o.v, o.dot);
        }).join('');
      }

      const baseCom = PROYECTOS.filter(function (p) { return matchTipo(p, state.tipo); });
      let con = 0, sin = 0;
      baseCom.forEach(function (p) { if (p.comentario !== '') con++; else sin++; });
      if (contCom) {
        contCom.innerHTML = [
          { v: 'todos', label: 'Todos', n: baseCom.length },
          { v: 'con', label: 'Con comentario', n: con },
          { v: 'sin', label: 'Sin comentario', n: sin }
        ].map(function (o) {
          return chipHTML('comentario', o.v, o.label, o.n, state.comentario === o.v, '');
        }).join('');
      }
    }

    /* ------------------------------------------------------------ resumen */
    function kpiHTML(mod, label, value, valueCls, delta, deltaCls, foot) {
      return '<article class="kpi kpi--' + mod + '">' +
        '<span class="kpi__label">' + esc(label) + '</span>' +
        '<span class="kpi__value' + (valueCls ? ' ' + valueCls : '') + '">' + esc(value) + '</span>' +
        '<span class="kpi__delta ' + deltaCls + '">' + esc(delta) + '</span>' +
        '<span class="kpi__foot">' + esc(foot) + '</span>' +
      '</article>';
    }

    function renderKpis(r) {
      const n = r.proyectos;
      const activo = filtroActivo();
      if (n === 0) {
        const vacio = 'Sin proyectos para el filtro seleccionado.';
        $('#kpis').innerHTML = [
          kpiHTML('ini', 'Plazas iniciales', '—', '', 'Punto de partida', 'is-neutral', vacio),
          kpiHTML('altas', 'Total altas', '—', '', '0 proyectos', 'is-neutral', vacio),
          kpiHTML('bajas', 'Total bajas', '—', '', '0 proyectos', 'is-neutral', vacio),
          kpiHTML('neta', 'Diferencia neta', '—', '', 'Sin datos', 'is-neutral', vacio),
          kpiHTML('fecha', 'Plazas a la fecha', '—', '', 'Sin datos', 'is-neutral', vacio)
        ].join('');
        return;
      }
      const netaCls = r.neta > 0 ? 'is-good' : r.neta < 0 ? 'is-bad' : '';
      const footIni = activo
        ? 'Suma de las plazas iniciales de ' + (n === 1 ? 'el proyecto filtrado.' : 'los ' + n + ' proyectos filtrados.')
        : 'Suma de las plazas iniciales de los ' + n + ' proyectos del reporte.';
      const html = [
        kpiHTML('ini', 'Plazas iniciales', String(r.iniciales), '', 'Punto de partida', 'is-neutral', footIni),
        kpiHTML('altas', 'Total altas', fmtSigned(r.altas), r.altas > 0 ? 'is-good' : '', r.conAltas + ' ' + plural(r.conAltas, 'proyecto', 'proyectos') + ' con altas', r.altas > 0 ? 'is-good' : 'is-neutral', 'Plazas agregadas durante el periodo.'),
        kpiHTML('bajas', 'Total bajas', String(r.bajas), r.bajas > 0 ? 'is-bad' : '', r.conBajas + ' ' + plural(r.conBajas, 'proyecto', 'proyectos') + ' con bajas', r.bajas > 0 ? 'is-bad' : 'is-neutral', 'Plazas dadas de baja durante el periodo.'),
        kpiHTML('neta', 'Diferencia neta', fmtSigned(r.neta), netaCls, fmtPctSigned(r.pctNeto) + ' vs. iniciales', r.neta > 0 ? 'is-good' : r.neta < 0 ? 'is-bad' : 'is-neutral', 'Resultado de restar las bajas a las altas.'),
        kpiHTML('fecha', 'Plazas a la fecha', String(r.aLaFecha), '', r.incr + ' ' + plural(r.incr, 'proyecto', 'proyectos') + ' al alza', 'is-neutral', 'Plazas iniciales más la diferencia neta.')
      ];
      $('#kpis').innerHTML = html.join('');
    }

    function renderAlertas(list, r, activo) {
      const cont = $('#alertas');
      if (!cont) return;
      if (activo) {
        cont.innerHTML = '<div class="alerta alerta--info"><span class="alerta__icon" aria-hidden="true">i</span><div><strong>Filtro activo:</strong> ' +
          esc(describirFiltro()) + ' · ' + list.length + ' de ' + PROYECTOS.length + ' proyectos. Las cifras del resumen, las gráficas, las tarjetas y la tabla corresponden a este subconjunto. ' +
          '<button type="button" class="alerta__link" data-accion="limpiar">Quitar filtros</button></div></div>';
        return;
      }
      const top = list.slice().sort(function (a, b) { return b.aLaFecha - a.aLaFecha || a.nombre.localeCompare(b.nombre, 'es'); }).slice(0, 3);
      if (r.aLaFecha > 0 && top.length >= 3) {
        const suma = top.reduce(function (s, p) { return s + p.aLaFecha; }, 0);
        const pct = Math.round(suma / r.aLaFecha * 100);
        if (pct >= 35) {
          cont.innerHTML = '<div class="alerta alerta--info"><span class="alerta__icon" aria-hidden="true">i</span><div><strong>Lectura rápida:</strong> ' +
            esc(top[0].nombre) + ' (' + top[0].aLaFecha + '), ' + esc(top[1].nombre) + ' (' + top[1].aLaFecha + ') y ' + esc(top[2].nombre) + ' (' + top[2].aLaFecha +
            ') concentran el <strong>' + pct + '%</strong> de las plazas a la fecha: ' + suma + ' de ' + r.aLaFecha + '.</div></div>';
          return;
        }
      }
      cont.innerHTML = '';
    }

    /* ------------------------------------------------------------ gráfica: diferencia neta */
    function tipProyecto(p) {
      let h = '<div class="chart-tooltip__title">' + esc(p.nombre) + '</div>';
      h += '<div class="chart-tooltip__row"><span>Plazas iniciales</span><b>' + p.iniciales + '</b></div>';
      h += '<div class="chart-tooltip__row"><span>Altas</span><b>' + (p.altas > 0 ? '+' + p.altas : '0') + '</b></div>';
      h += '<div class="chart-tooltip__row"><span>Bajas</span><b>' + (p.bajas > 0 ? '−' + p.bajas : '0') + '</b></div>';
      h += '<div class="chart-tooltip__row is-total"><span>Diferencia neta</span><b>' + fmtSigned(p.neta) + '</b></div>';
      h += '<div class="chart-tooltip__row"><span>Plazas a la fecha</span><b>' + p.aLaFecha + '</b></div>';
      return h;
    }

    function renderNetaChart(list) {
      const cont = $('#chart-neta');
      if (!cont) return;
      $$('#seg-orden-neta button').forEach(function (b) {
        b.setAttribute('aria-pressed', b.getAttribute('data-orden') === state.ordenNeta ? 'true' : 'false');
      });
      const activo = filtroActivo();
      if (!list.length) {
        setText('#neta-sub', 'Sin proyectos para el filtro seleccionado');
        cont.innerHTML = '<div class="chart-empty">No hay proyectos para los filtros seleccionados.</div>';
        return;
      }
      setText('#neta-sub', activo
        ? list.length + ' ' + plural(list.length, 'proyecto seleccionado', 'proyectos seleccionados') + ' · ' + describirFiltro()
        : 'Altas menos bajas de los ' + list.length + ' proyectos');

      const arr = ordenarNeta(list);
      let maxPos = 0, maxNeg = 0;
      arr.forEach(function (p) {
        if (p.neta > maxPos) maxPos = p.neta;
        if (-p.neta > maxNeg) maxNeg = -p.neta;
      });
      let zeroFrac = 0, unit = 0;
      if (maxPos > 0 && maxNeg > 0) { zeroFrac = maxNeg / (maxPos + maxNeg); unit = (1 - zeroFrac) / maxPos; }
      else if (maxPos > 0) { zeroFrac = 0; unit = 1 / maxPos; }
      else if (maxNeg > 0) { zeroFrac = 1; unit = 1 / maxNeg; }
      const zeroPct = (zeroFrac * 100).toFixed(3);

      const rows = arr.map(function (p) {
        let bar = '';
        if (p.neta > 0) {
          const w = p.neta * unit * 100;
          bar = '<span class="neta-row__bar neta-row__bar--pos" style="left:' + zeroPct + '%;width:' + w.toFixed(3) + '%"></span>';
        } else if (p.neta < 0) {
          const w = (-p.neta) * unit * 100;
          bar = '<span class="neta-row__bar neta-row__bar--neg" style="left:' + (zeroFrac * 100 - w).toFixed(3) + '%;width:' + w.toFixed(3) + '%"></span>';
        }
        const valCls = p.neta > 0 ? 'is-pos' : p.neta < 0 ? 'is-neg' : 'is-zero';
        const aria = p.nombre + ': diferencia neta ' + fmtSigned(p.neta) + ' plazas; ' + p.aLaFecha + ' a la fecha';
        return '<li class="neta-row" tabindex="0" data-tip="' + esc(tipProyecto(p)) + '" aria-label="' + esc(aria) + '">' +
          '<span class="neta-row__name" title="' + esc(p.nombre) + '">' + esc(p.nombre) + '</span>' +
          '<span class="neta-row__track" aria-hidden="true"><span class="neta-row__zero" style="left:' + zeroPct + '%"></span>' + bar + '</span>' +
          '<span class="neta-row__val ' + valCls + '">' + fmtSigned(p.neta) + '</span>' +
        '</li>';
      }).join('');

      cont.innerHTML = '<ol class="neta-list" aria-label="Diferencia neta por proyecto">' + rows + '</ol>';
    }

    /* ------------------------------------------------------------ gráfica: puente de plazas */
    function niceStep(raw) {
      if (!(raw > 0)) return 1;
      const mag = Math.pow(10, Math.floor(Math.log10(raw)));
      const n = raw / mag;
      let mul;
      if (n <= 1) mul = 1; else if (n <= 2) mul = 2; else if (n <= 2.5) mul = 2.5; else if (n <= 5) mul = 5; else mul = 10;
      return Math.max(1, Math.ceil(mul * mag - 1e-9));
    }

    function tipWaterfall(title, rows) {
      let h = '<div class="chart-tooltip__title">' + esc(title) + '</div>';
      rows.forEach(function (r, i) {
        h += '<div class="chart-tooltip__row' + (i === rows.length - 1 && rows.length > 1 ? ' is-total' : '') + '"><span>' + esc(r[0]) + '</span><b>' + esc(r[1]) + '</b></div>';
      });
      return h;
    }

    function renderBalance(list, r) {
      const cont = $('#chart-balance');
      const stats = $('#balance-stats');
      if (!cont) return;
      const activo = filtroActivo();
      setText('#balance-sub', activo
        ? 'Subconjunto filtrado · ' + r.proyectos + ' ' + plural(r.proyectos, 'proyecto', 'proyectos')
        : 'Efecto de las altas y las bajas en las plazas');
      if (!r.proyectos) {
        cont.innerHTML = '<div class="chart-empty">No hay proyectos para los filtros seleccionados.</div>';
        if (stats) stats.innerHTML = '';
        const tv = $('#top-vol'); if (tv) tv.innerHTML = '';
        return;
      }

      const ini = r.iniciales, altas = r.altas, bajas = r.bajas, fin = r.aLaFecha;
      const maxVal = Math.max(ini + altas, ini, fin, 1);
      const step = niceStep(maxVal / 5);
      const niceMax = Math.max(step, Math.ceil(maxVal / step) * step);
      const pct = function (v) { return v / niceMax * 100; };

      const ticks = [];
      for (let v = 0; v <= niceMax + 1e-9; v += step) ticks.push(Math.round(v * 1000) / 1000);
      const grid = ticks.map(function (v) {
        return '<div class="wf__gridline' + (v === 0 ? ' wf__gridline--base' : '') + '" style="bottom:' + pct(v).toFixed(3) + '%"><span>' + esc(String(v)) + '</span></div>';
      }).join('');

      const bars = [
        {
          name: 'Iniciales', cls: 'ini', valCls: '', label: String(ini), from: 0, to: ini, end: ini,
          title: 'Plazas iniciales', tipRows: [['Plazas iniciales', String(ini)]]
        },
        {
          name: 'Altas', cls: 'altas', valCls: altas > 0 ? 'wf__val--pos' : '', label: fmtSigned(altas), from: ini, to: ini + altas, end: ini + altas,
          title: 'Total altas', tipRows: [['Plazas agregadas', (altas > 0 ? '+' + altas : '0')], ['Acumulado', String(ini + altas)]]
        },
        {
          name: 'Bajas', cls: 'bajas', valCls: bajas > 0 ? 'wf__val--neg' : '', label: fmtSigned(-bajas), from: fin, to: ini + altas, end: fin,
          title: 'Total bajas', tipRows: [['Plazas dadas de baja', (bajas > 0 ? '−' + bajas : '0')], ['Acumulado', String(fin)]]
        },
        {
          name: 'A la fecha', cls: 'fecha', valCls: '', label: String(fin), from: 0, to: fin, end: fin,
          title: 'Plazas a la fecha', tipRows: [['Plazas vigentes', String(fin)]]
        }
      ];

      const conns = bars.slice(0, 3).map(function (b, i) {
        return '<span class="wf__conn" aria-hidden="true" style="bottom:' + pct(b.end).toFixed(3) + '%;left:calc(' + ((i + 0.5) * 25).toFixed(1) + '% + var(--bar-half));width:calc(25% - var(--bar-w))"></span>';
      }).join('');

      const cols = bars.map(function (b) {
        const h = Math.abs(b.to - b.from);
        const top = Math.max(b.from, b.to);
        const aria = b.title + ': ' + b.tipRows.map(function (rw) { return rw[0] + ' ' + rw[1]; }).join(', ');
        const bar = h > 0
          ? '<div class="wf__bar wf__bar--' + b.cls + '" style="bottom:' + pct(b.from).toFixed(3) + '%;height:' + pct(h).toFixed(3) + '%" tabindex="0" role="img" aria-label="' + esc(aria) + '" data-tip="' + esc(tipWaterfall(b.title, b.tipRows)) + '"></div>'
          : '';
        return '<div class="wf__col">' +
          '<span class="wf__val ' + b.valCls + '" style="bottom:calc(' + pct(top).toFixed(3) + '% + 6px)" aria-hidden="true">' + esc(b.label) + '</span>' +
          bar +
        '</div>';
      }).join('');

      cont.innerHTML = '<p class="sr-only">Plazas iniciales: ' + ini + '. Altas: ' + fmtSigned(altas) + '. Bajas: ' + fmtSigned(-bajas) + '. Plazas a la fecha: ' + fin + '.</p>' +
        '<div class="wf">' +
          '<div class="wf__plot">' +
            '<div class="wf__grid" aria-hidden="true">' + grid + '</div>' +
            '<div class="wf__cols">' + conns + cols + '</div>' +
          '</div>' +
          '<div class="wf__cats" aria-hidden="true">' + bars.map(function (b) { return '<span>' + esc(b.name) + '</span>'; }).join('') + '</div>' +
        '</div>';

      renderBalanceStats(r);
      renderTopVol(list);
    }

    function renderBalanceStats(r) {
      const cont = $('#balance-stats');
      if (!cont) return;
      const total = r.proyectos || 1;
      const inc = r.incr / total * 100, dec = r.decr / total * 100, same = r.same / total * 100;
      const labels = '<span><b>' + r.incr + '</b> con incremento</span><span><b>' + r.decr + '</b> con disminución</span>' +
        (r.same > 0 ? '<span><b>' + r.same + '</b> sin cambio</span>' : '');
      cont.innerHTML =
        '<div class="split">' +
          '<div class="split__bar" aria-hidden="true">' +
            (inc > 0 ? '<i class="split__inc" style="width:' + inc.toFixed(3) + '%"></i>' : '') +
            (same > 0 ? '<i class="split__same" style="width:' + same.toFixed(3) + '%"></i>' : '') +
            (dec > 0 ? '<i class="split__dec" style="width:' + dec.toFixed(3) + '%"></i>' : '') +
          '</div>' +
          '<div class="split__labels">' + labels + '</div>' +
        '</div>' +
        '<div class="stats-grid">' +
          '<div class="stat-mini"><span>Proyectos con altas</span><b>' + r.conAltas + '</b></div>' +
          '<div class="stat-mini"><span>Proyectos con bajas</span><b>' + r.conBajas + '</b></div>' +
          '<div class="stat-mini"><span>Con comentario</span><b>' + r.conCom + '</b></div>' +
          '<div class="stat-mini"><span>Sin comentario</span><b>' + r.sinCom + '</b></div>' +
        '</div>';
    }

    function renderTopVol(list) {
      const cont = $('#top-vol');
      if (!cont) return;
      const top = list.slice().sort(function (a, b) {
        return b.aLaFecha - a.aLaFecha || a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' });
      }).slice(0, 5);
      if (!top.length) { cont.innerHTML = ''; return; }
      const max = top[0].aLaFecha || 1;
      const rows = top.map(function (p) {
        const w = p.aLaFecha > 0 ? Math.max(2, p.aLaFecha / max * 100) : 0;
        return '<li class="top-vol__row">' +
          '<span class="top-vol__name" title="' + esc(p.nombre) + '">' + esc(p.nombre) + '</span>' +
          '<span class="top-vol__track" aria-hidden="true"><span class="top-vol__bar" style="width:' + w.toFixed(2) + '%"></span></span>' +
          '<span class="top-vol__val">' + p.aLaFecha + '</span>' +
        '</li>';
      }).join('');
      cont.innerHTML = '<h4>' + (list.length > 5 ? 'Top 5' : 'Proyectos') + ' por plazas a la fecha</h4><ul class="top-vol__list">' + rows + '</ul>';
    }

    /* ------------------------------------------------------------ tarjetas de proyecto */
    function renderProyectos(list) {
      const cont = $('#proyectos-grid');
      if (!cont) return;
      const activo = filtroActivo();
      if (!list.length) {
        setText('#proyectos-nota', 'Sin proyectos para los filtros seleccionados.');
        cont.innerHTML = '<div class="card chart-empty" style="grid-column:1/-1">No hay proyectos para los filtros seleccionados.</div>';
        return;
      }
      setText('#proyectos-nota', activo
        ? list.length + ' de ' + PROYECTOS.length + ' proyectos (' + describirFiltro() + '), ordenados por diferencia neta (de mayor a menor).'
        : 'Los ' + PROYECTOS.length + ' proyectos, ordenados por diferencia neta (de mayor a menor). Cada tarjeta resume iniciales, altas, bajas y plazas a la fecha.');

      const arr = list.slice().sort(function (a, b) {
        return b.neta - a.neta || b.aLaFecha - a.aLaFecha || a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' });
      });

      cont.innerHTML = arr.map(function (p) {
        const cls = p.tipoClave === 'incremento' ? 'pos' : p.tipoClave === 'disminucion' ? 'neg' : 'zero';
        const deltaCls = p.neta > 0 ? 'var--good' : p.neta < 0 ? 'var--bad' : 'var--neutral';
        const deltaTxt = p.neta === 0 ? 'Sin cambio' : fmtSigned(p.neta) + ' vs. inicial';
        const netaCls = p.neta > 0 ? 'is-pos' : p.neta < 0 ? 'is-neg' : 'is-zero';
        return '<article class="proy-card proy-card--' + cls + '">' +
          '<div class="proy-card__top">' +
            '<h3 class="proy-card__name">' + esc(p.nombre) + '</h3>' +
            '<span class="pill pill--' + tipoPill(p) + '" title="' + esc(p.tipo) + '">' + esc(tipoLabel(p)) + '</span>' +
          '</div>' +
          '<div class="proy-card__big">' +
            '<span class="proy-card__num">' + p.aLaFecha + '</span>' +
            '<span class="proy-card__unit">' + (p.aLaFecha === 1 ? 'plaza a la fecha' : 'plazas a la fecha') + '</span>' +
            '<span class="var ' + deltaCls + '">' + esc(deltaTxt) + '</span>' +
          '</div>' +
          '<dl class="proy-card__rows">' +
            '<div><dt>Iniciales</dt><dd>' + p.iniciales + '</dd></div>' +
            '<div><dt>Altas</dt><dd class="' + (p.altas > 0 ? 'is-pos' : 'is-zero') + '">' + (p.altas > 0 ? '+' + p.altas : '0') + '</dd></div>' +
            '<div><dt>Bajas</dt><dd class="' + (p.bajas > 0 ? 'is-neg' : 'is-zero') + '">' + (p.bajas > 0 ? '−' + p.bajas : '0') + '</dd></div>' +
            '<div><dt>Diferencia neta</dt><dd class="' + netaCls + '">' + fmtSigned(p.neta) + '</dd></div>' +
          '</dl>' +
          (p.comentario !== '' ? '<div class="proy-card__comentario"><span>Comentario</span><p>' + esc(p.comentario) + '</p></div>' : '') +
        '</article>';
      }).join('');
    }

    /* ------------------------------------------------------------ tabla */
    function renderTabla() {
      const cont = $('#tabla-contenedor');
      if (!cont) return;
      const base = getFiltrados();
      const rows = getTablaRows();
      const q = state.busqueda.trim();
      const colActiva = COLS.filter(function (c) { return c.key === state.ordenTabla.key; })[0] || COLS[4];
      let hint = 'Mostrando ' + rows.length + ' de ' + PROYECTOS.length + ' proyectos';
      if (filtroActivo() || q) hint += ' (vista filtrada)';
      hint += ' · Ordenado por ' + colActiva.label + ' (' + (state.ordenTabla.dir === 'asc' ? 'ascendente' : 'descendente') + ').';
      setText('#tabla-hint', hint);

      const input = $('#buscar');
      if (input && input.value !== state.busqueda) input.value = state.busqueda;

      const head = '<tr>' + COLS.map(function (c) {
        const active = state.ordenTabla.key === c.key && c.sortable;
        let cls = '';
        if (c.key === 'comentario') cls = ' class="is-left col-com"';
        else if (c.left) cls = ' class="is-left"';
        if (!c.sortable) return '<th scope="col"' + cls + '>' + esc(c.label) + '</th>';
        const aria = active ? ' aria-sort="' + (state.ordenTabla.dir === 'asc' ? 'ascending' : 'descending') + '"' : '';
        const icon = active ? (state.ordenTabla.dir === 'asc' ? '▲' : '▼') : '↕';
        return '<th scope="col"' + cls + aria + '>' +
          '<button type="button" class="th-sort" data-sort="' + c.key + '" title="Ordenar por ' + esc(c.label) + '">' +
            esc(c.label) + '<span class="th-sort__icon" aria-hidden="true">' + icon + '</span>' +
          '</button></th>';
      }).join('') + '</tr>';

      let body;
      if (!rows.length) {
        const msg = base.length === 0
          ? 'No hay proyectos para los filtros seleccionados. <button type="button" class="link-btn" data-accion="limpiar">Quitar filtros</button>'
          : 'Ningún proyecto coincide con «<strong>' + esc(q) + '</strong>». <button type="button" class="link-btn" data-accion="limpiar-busqueda">Limpiar búsqueda</button>';
        body = '<tr><td class="tabla-vacia" colspan="' + COLS.length + '">' + msg + '</td></tr>';
      } else {
        body = rows.map(function (p) {
          const netaCls = p.neta > 0 ? 'is-pos' : p.neta < 0 ? 'is-neg' : 'is-zero';
          return '<tr>' +
            '<th scope="row">' + esc(p.nombre) + '</th>' +
            '<td>' + p.iniciales + '</td>' +
            '<td>' + p.altas + '</td>' +
            '<td>' + p.bajas + '</td>' +
            '<td class="col-neta ' + netaCls + '">' + fmtSigned(p.neta) + '</td>' +
            '<td class="col-fecha">' + p.aLaFecha + '</td>' +
            '<td class="is-left"><span class="pill pill--' + tipoPill(p) + '" title="' + esc(p.tipo) + '">' + esc(tipoLabel(p)) + '</span></td>' +
            '<td class="is-left col-com">' + (p.comentario !== '' ? esc(p.comentario) : '<span class="sin-dato">—</span>') + '</td>' +
          '</tr>';
        }).join('');

        const t = computeResumen(rows);
        body += '<tr class="fila-total">' +
          '<th scope="row">Total' + (rows.length !== PROYECTOS.length ? ' (' + rows.length + ')' : '') + '</th>' +
          '<td>' + t.iniciales + '</td>' +
          '<td>' + t.altas + '</td>' +
          '<td>' + t.bajas + '</td>' +
          '<td class="' + (t.neta > 0 ? 'is-pos' : t.neta < 0 ? 'is-neg' : '') + '">' + fmtSigned(t.neta) + '</td>' +
          '<td>' + t.aLaFecha + '</td>' +
          '<td class="is-left is-muted">' + t.incr + ' increm. · ' + t.decr + ' dism.' + (t.same > 0 ? ' · ' + t.same + ' sin cambio' : '') + '</td>' +
          '<td class="is-left is-muted">' + t.conCom + ' con comentario</td>' +
        '</tr>';
      }

      cont.innerHTML = '<table class="tabla-datos"><thead>' + head + '</thead><tbody>' + body + '</tbody></table>';
    }

    /* ------------------------------------------------------------ notas */
    function notaItem(tag, tagCls, titulo, html) {
      return '<div class="nota-item"><h4><span class="nota-tag nota-tag--' + tagCls + '">' + esc(tag) + '</span>' + esc(titulo) + '</h4><p>' + html + '</p></div>';
    }

    function renderNotas() {
      const cal = $('#notas-calidad');
      const crit = $('#notas-criterios');
      if (!cal || !crit) return;
      const n = PROYECTOS.length;
      const total = computeResumen(PROYECTOS);
      const malNeto = PROYECTOS.filter(function (p) { return p.altas - p.bajas !== p.neta; });
      const malSaldo = PROYECTOS.filter(function (p) { return p.iniciales + p.neta !== p.aLaFecha; });
      const malTipo = PROYECTOS.filter(function (p) {
        return (p.neta > 0 && p.tipoClave !== 'incremento') || (p.neta < 0 && p.tipoClave !== 'disminucion') || (p.neta === 0 && p.tipoClave !== 'sin-cambio');
      });

      const items = [];
      items.push(notaItem(malNeto.length === 0 ? 'OK' : 'Revisar', malNeto.length === 0 ? 'ok' : 'bad', 'Cuadre de la diferencia neta',
        malNeto.length === 0
          ? 'En las <b>' + n + ' filas</b>, Total altas − Total bajas = Diferencia neta.'
          : '<b>' + malNeto.length + ' de ' + n + ' filas</b> no cuadran: ' + malNeto.map(function (p) { return esc(p.nombre) + ' (fila ' + p.fila + ')'; }).join(', ') + '.'));
      items.push(notaItem(malSaldo.length === 0 ? 'OK' : 'Revisar', malSaldo.length === 0 ? 'ok' : 'bad', 'Cuadre de las plazas a la fecha',
        malSaldo.length === 0
          ? 'En las <b>' + n + ' filas</b>, Plazas iniciales + Diferencia neta = Plazas a la fecha.'
          : '<b>' + malSaldo.length + ' de ' + n + ' filas</b> no cuadran: ' + malSaldo.map(function (p) { return esc(p.nombre) + ' (fila ' + p.fila + ')'; }).join(', ') + '.'));
      items.push(notaItem(malTipo.length === 0 ? 'OK' : 'Revisar', malTipo.length === 0 ? 'ok' : 'bad', 'Coherencia del tipo de diferencia',
        malTipo.length === 0
          ? 'El tipo registrado (incremento o disminución) coincide con el signo de la diferencia neta en las <b>' + n + ' filas</b>.'
          : '<b>' + malTipo.length + ' filas</b> tienen un tipo que no coincide con el signo de su diferencia neta: ' + malTipo.map(function (p) { return esc(p.nombre) + ' (fila ' + p.fila + ')'; }).join(', ') + '.'));
      items.push(notaItem('Info', 'info', 'Comentarios registrados',
        '<b>' + total.conCom + '</b> proyectos tienen comentario y <b>' + total.sinCom + '</b> no. Los comentarios se muestran íntegros en las tarjetas y en la tabla.'));
      if (Array.isArray(DATA.incidencias) && DATA.incidencias.length > 0) {
        items.push(notaItem('Aviso', 'bad', 'Incidencias detectadas al extraer el Excel',
          DATA.incidencias.map(function (x) { return esc(String(x)); }).join('<br>')));
      }

      const sha = String(META.fuenteSha256 || '');
      const fuenteHTML = '<div class="fuente-box">' +
        'Fuente: <code>' + esc(META.fuente || 'ALTAS Y BAJAS.xlsx') + '</code> · Hoja <code>' + esc(META.hoja || 'Hoja1') + '</code> · Rango <code>' + esc(META.rango || '') + '</code><br>' +
        'Última modificación del archivo: <strong>' + esc(fechaCorta(META.fuenteActualizada)) + '</strong>' +
        (sha ? ' · Huella SHA-256: <code title="' + esc(sha) + '">' + esc(sha.slice(0, 12)) + '…</code>' : '') + '<br>' +
        'Datos generados: ' + esc(fechaHora(META.generado)) + (META.elaboradoPor ? ' · Elaborado por ' + esc(META.elaboradoPor) + '.' : '') +
      '</div>';

      cal.innerHTML = '<div class="notas-lista">' + items.join('') + '</div>' + fuenteHTML;

      crit.innerHTML = '<ul class="lista-criterios">' +
        '<li><b>Diferencia neta</b> = Total altas − Total bajas.</li>' +
        '<li><b>Plazas a la fecha</b> = Plazas iniciales + Diferencia neta. En el total del reporte: ' + total.iniciales + ' + (' + fmtSigned(total.neta) + ') = <b>' + total.aLaFecha + ' plazas</b> (' + fmtPctSigned(total.pctNeto) + ' neto).</li>' +
        '<li><b>Porcentaje neto</b> = Diferencia neta ÷ Plazas iniciales. Se calcula sobre las plazas iniciales del conjunto visible.</li>' +
        '<li><b>Filtros y búsqueda:</b> los chips de tipo y comentario acotan el resumen, las gráficas, las tarjetas y la tabla. El buscador solo acota la tabla. El CSV descarga las filas visibles en el orden actual.</li>' +
        '<li><b>Fidelidad a la fuente:</b> nombres, tipos y comentarios se conservan tal como están en el Excel; no se corrigen ni normalizan.</li>' +
        '<li><b>Orden:</b> las tarjetas se ordenan por diferencia neta (de mayor a menor) y la gráfica permite cambiar el orden; la tabla se ordena al pulsar sus encabezados.</li>' +
        '<li><b>Sin dependencias externas:</b> el sitio es HTML, CSS y JavaScript estáticos; todo se calcula en el navegador.</li>' +
      '</ul>';
    }

    /* ------------------------------------------------------------ tooltip */
    function initTooltip() {
      const tip = $('#tooltip');
      if (!tip) return;
      let pinned = false;

      function place(x, y) {
        const pad = 10, w = tip.offsetWidth, h = tip.offsetHeight;
        let left = x + 16, top = y + 18;
        if (left + w > window.innerWidth - pad) left = x - w - 14;
        if (left < pad) left = pad;
        if (top + h > window.innerHeight - pad) top = y - h - 12;
        if (top < pad) top = pad;
        tip.style.left = left + 'px';
        tip.style.top = top + 'px';
      }
      function show(el, x, y) {
        const html = el.getAttribute('data-tip');
        if (!html) return;
        tip.innerHTML = html;
        tip.classList.add('is-visible');
        place(x, y);
      }
      function hide() { tip.classList.remove('is-visible'); }

      document.addEventListener('mouseover', function (ev) {
        const el = closestEl(ev.target, '[data-tip]');
        if (!el) return;
        pinned = false;
        show(el, ev.clientX, ev.clientY);
      });
      document.addEventListener('mousemove', function (ev) {
        if (pinned || !tip.classList.contains('is-visible')) return;
        place(ev.clientX, ev.clientY);
      });
      document.addEventListener('mouseout', function (ev) {
        const el = closestEl(ev.target, '[data-tip]');
        if (!el) return;
        const to = ev.relatedTarget;
        if (to && el.contains && el.contains(to)) return;
        hide();
      });
      document.addEventListener('focusin', function (ev) {
        const el = closestEl(ev.target, '[data-tip]');
        if (!el) return;
        const r = el.getBoundingClientRect();
        pinned = true;
        show(el, r.left + r.width / 2, r.bottom - 2);
      });
      document.addEventListener('focusout', function (ev) {
        const el = closestEl(ev.target, '[data-tip]');
        if (!el) return;
        pinned = false;
        hide();
      });
      window.addEventListener('scroll', hide, { passive: true });
    }

    /* ------------------------------------------------------------ CSV */
    function downloadCsv() {
      const rows = getTablaRows();
      const sep = ';';
      const cell = function (v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; };
      const lines = [];
      lines.push(COLS.map(function (c) { return cell(c.label); }).join(sep));
      rows.forEach(function (p) {
        lines.push([p.nombre, p.iniciales, p.altas, p.bajas, p.neta, p.aLaFecha, p.tipo, p.comentario].map(cell).join(sep));
      });
      const t = computeResumen(rows);
      lines.push(['Total (' + rows.length + ' ' + plural(rows.length, 'proyecto', 'proyectos') + ')', t.iniciales, t.altas, t.bajas, t.neta, t.aLaFecha, '', ''].map(cell).join(sep));
      const blob = new Blob(['\uFEFF' + lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'altas-y-bajas.csv';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    }

    /* ------------------------------------------------------------ render global y eventos */
    function renderAll() {
      const list = getFiltrados();
      const r = computeResumen(list);
      renderChips();
      renderAlertas(list, r, filtroActivo());
      renderKpis(r);
      renderNetaChart(list);
      renderBalance(list, r);
      renderProyectos(list);
      renderTabla();
    }

    function setSort(key) {
      if (ORDENES_TABLA.indexOf(key) < 0) return;
      if (state.ordenTabla.key === key) {
        state.ordenTabla.dir = state.ordenTabla.dir === 'asc' ? 'desc' : 'asc';
      } else {
        state.ordenTabla.key = key;
        state.ordenTabla.dir = (key === 'nombre' || key === 'tipo') ? 'asc' : 'desc';
      }
      syncUrl();
      renderTabla();
      const again = document.querySelector('#tabla-contenedor button[data-sort="' + key + '"]');
      if (again) again.focus();
    }

    function bindEvents() {
      const filtros = $('.filtros');
      if (filtros) {
        filtros.addEventListener('click', function (ev) {
          const btn = closestEl(ev.target, 'button.chip');
          if (!btn || btn.disabled) return;
          const grupo = btn.getAttribute('data-grupo');
          const valor = btn.getAttribute('data-valor');
          if (grupo === 'tipo') state.tipo = valor;
          else if (grupo === 'comentario') state.comentario = valor;
          else return;
          syncUrl();
          renderAll();
          const again = document.querySelector('.filtros button.chip[data-grupo="' + grupo + '"][data-valor="' + valor + '"]');
          if (again) again.focus();
        });
      }

      document.addEventListener('click', function (ev) {
        const btn = closestEl(ev.target, '[data-accion]');
        if (!btn) return;
        const accion = btn.getAttribute('data-accion');
        if (accion === 'limpiar') {
          state.tipo = 'todos';
          state.comentario = 'todos';
          state.busqueda = '';
          syncUrl();
          renderAll();
          const chip = document.querySelector('.filtros button.chip[data-grupo="tipo"][data-valor="todos"]');
          if (chip) chip.focus();
        } else if (accion === 'limpiar-busqueda') {
          state.busqueda = '';
          syncUrl();
          renderTabla();
          const input = $('#buscar');
          if (input) { input.value = ''; input.focus(); }
        }
      });

      const seg = $('#seg-orden-neta');
      if (seg) {
        seg.addEventListener('click', function (ev) {
          const b = closestEl(ev.target, 'button[data-orden]');
          if (!b) return;
          const orden = b.getAttribute('data-orden');
          if (ORDENES_GRAFICA.indexOf(orden) < 0) return;
          state.ordenNeta = orden;
          syncUrl();
          renderNetaChart(getFiltrados());
          const again = document.querySelector('#seg-orden-neta button[data-orden="' + orden + '"]');
          if (again) again.focus();
        });
      }

      const cont = $('#tabla-contenedor');
      if (cont) {
        cont.addEventListener('click', function (ev) {
          const b = closestEl(ev.target, 'button[data-sort]');
          if (b) setSort(b.getAttribute('data-sort'));
        });
      }

      const input = $('#buscar');
      if (input) {
        input.value = state.busqueda;
        const onSearch = function () {
          if (state.busqueda === input.value) return;
          state.busqueda = input.value;
          syncUrl();
          renderTabla();
        };
        input.addEventListener('input', onSearch);
        input.addEventListener('search', onSearch);
      }

      const imp = $('#btn-imprimir');
      if (imp) imp.addEventListener('click', function () { window.print(); });
      const csv = $('#btn-csv');
      if (csv) csv.addEventListener('click', downloadCsv);
    }

    renderMeta();
    renderNotas();
    initTooltip();
    bindEvents();
    renderAll();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
