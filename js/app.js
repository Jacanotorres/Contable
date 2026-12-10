/* Pantallas de la app. */
(function () {
  "use strict";
  var L = Logica;
  var vista = document.getElementById("vista");
  var barra = document.getElementById("barra");
  var sincronizar = crearSincronizador(Almacen, Api, L);
  var extras;                     // pantallas del administrador (js/carros.js)
  var saliendo = Promise.resolve();  // cerrar sesión en curso: no se puede entrar antes de que termine

  var CLAVE_PERFIL = "cont.perfil";
  var VERSION_APP = "7";   // la misma de VERSION en sw.js
  var estado = {
    yo: null,                       // { id, nombre, es_admin }
    usuarios: [], cuentas: [], movimientos: [], pendientes: [],
    rubros: [], vehiculos: [], finanzas: [], gastos: [],
    actualizado: null, sinConexion: false,
    filtro: { mes: "", caja: "", rubro: "" },
    limite: 60
  };

  /* ---------- HTML seguro: todo lo interpolado se escapa ---------- */
  function Html(s) { this.s = s; }
  function escapar(v) {
    if (v instanceof Html) return v.s;
    if (Array.isArray(v)) return v.map(escapar).join("");
    if (v === null || v === undefined || v === false) return "";
    return String(v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function h(partes) {
    var s = partes[0];
    for (var i = 1; i < partes.length; i++) s += escapar(arguments[i]) + partes[i];
    return new Html(s);
  }
  function pintar(contenido) { vista.innerHTML = escapar(contenido); }
  function $(sel) { return vista.querySelector(sel); }

  var temporizadorAviso;
  function avisar(texto, esError) {
    var a = document.getElementById("aviso");
    a.textContent = texto;
    a.className = esError ? "visible error" : "visible";
    clearTimeout(temporizadorAviso);
    temporizadorAviso = setTimeout(function () { a.className = ""; }, 3500);
  }

  /* ---------- Datos ---------- */
  function usuario(id) { return estado.usuarios.find(function (u) { return u.id === id; }); }
  function cuenta(id) { return estado.cuentas.find(function (c) { return c.id === id; }); }
  function dueno(c) {
    if (!c.propietario) return "Empresa";
    var u = usuario(c.propietario);
    return u ? u.nombre : "—";
  }
  function nombreCuenta(id) {
    var c = cuenta(id);
    if (!c) return "Cuenta";
    return c.propietario === estado.yo.id ? c.nombre : c.nombre + " · " + dueno(c);
  }
  function movimientosConPendientes() {
    var subidos = new Set(estado.movimientos.map(function (m) { return m.id; }));
    var nuevos = estado.pendientes.filter(function (p) { return !subidos.has(p.id); }).map(function (p) {
      return Object.assign({}, p.mov, {
        creado_por: p.usuario, creado_en: new Date(p.anotado).toISOString(),
        pendiente: true, rechazo: p.error || null
      });
    });
    return L.ordenar(L.visibles(nuevos.concat(estado.movimientos)));
  }
  function cuentasConSaldo() {
    var subidos = new Set(estado.movimientos.map(function (m) { return m.id; }));
    var porSumar = estado.pendientes
      .filter(function (p) { return !p.error && !subidos.has(p.id); })
      .map(function (p) { return p.mov; });
    return L.aplicarPendientes(estado.cuentas, porSumar);
  }
  function rubro(id) { return estado.rubros.find(function (r) { return r.id === id; }); }
  function nombreRubro(id) {
    if (!id) return "Sin rubro";
    var r = rubro(id);
    return r ? r.nombre : "Rubro";
  }
  function rubrosDe(tipo, soloActivos) {
    return estado.rubros.filter(function (r) { return r.tipo === tipo && (!soloActivos || r.activo); });
  }
  function tituloCarro(placa) {
    var v = estado.vehiculos.find(function (x) { return x.placa === placa; });
    return v ? [v.marca, v.linea, v.modelo].filter(Boolean).join(" ") : "";
  }
  function puedeUsar(c) {
    return c.activa && (estado.yo.es_admin || !c.propietario || c.propietario === estado.yo.id);
  }

  async function leerPendientes() {
    estado.pendientes = await Almacen.pendientes(estado.yo.id);
  }

  async function cargarCopia() {
    var copia = await Almacen.leerCopia(estado.yo.id);
    if (copia) Object.assign(estado, copia);
    await leerPendientes();
  }

  var actualizando = null, repetir = false;
  /* Sube lo pendiente y trae lo nuevo. */
  function actualizar() {
    if (!estado.yo) return Promise.resolve();
    if (actualizando) { repetir = true; return actualizando; }
    actualizando = (async function () {
      do {
        repetir = false;
        var quien = estado.yo.id;
        try {
          var r = await sincronizar(quien);
          if (!estado.yo || estado.yo.id !== quien) return;
          if (!(await Api.sesionLista(quien))) {
            if (navigator.onLine && !Api.haySesionGuardada()) return cerrarSesion("Su sesión venció. Entre de nuevo.");
            estado.sinConexion = true;
          } else {
            var datos = await Api.datos();
            if (!estado.yo || estado.yo.id !== quien) return;
            var yo = datos.usuarios.find(function (u) { return u.id === quien; });
            if (!yo || !yo.activo) return cerrarSesion("Su cuenta no tiene acceso a la contabilidad.");
            estado.yo = { id: yo.id, nombre: yo.nombre, es_admin: yo.es_admin };
            localStorage.setItem(CLAVE_PERFIL, JSON.stringify(estado.yo));
            Object.assign(estado, datos, { actualizado: Date.now(), sinConexion: false });
            await Almacen.guardarCopia(quien, Object.assign({ actualizado: estado.actualizado }, datos));
          }
          if (r.rechazados) avisar("Un movimiento fue rechazado. Revíselo en Inicio.", true);
        } catch (e) {
          if (L.clasificarError(e) === "reintentar") estado.sinConexion = true;
          else avisar(e.message, true);
        }
        if (!estado.yo) return;
        await leerPendientes();
        refrescarPantalla();
      } while (repetir);
    })().finally(function () { actualizando = null; });
    return actualizando;
  }

  /* Tras guardar un carro, un gasto o un rubro no hace falta bajar todos los movimientos. */
  async function actualizarLigero() {
    try {
      Object.assign(estado, await Api.datosCarros());
    } catch (e) {
      return actualizar();
    }
    refrescarPantalla();
  }

  /* ---------- Navegación ---------- */
  function ruta() {
    var p = location.hash.replace(/^#\/?/, "").split("/");
    return { nombre: p[0] || "inicio", arg: p[1] ? decodeURIComponent(p[1]) : "" };
  }
  var FORMULARIOS = ["nuevo", "corregir", "cuenta", "carro-editar", "gasto", "vendido", "rubros-admin"];
  var SOLO_ADMIN = ["cajas", "carros", "carro", "carro-editar", "gasto", "vendido", "rubros", "rubros-admin", "cuentas", "cuenta"];
  /* No repintar encima de lo que alguien está escribiendo. */
  function refrescarPantalla() {
    var r = ruta();
    if (FORMULARIOS.indexOf(r.nombre) !== -1 && vista.querySelector("form")) return;
    if (r.nombre === "mov" && vista.querySelector("#form-anular:not([hidden]), #zona-foto img")) return;
    if (r.nombre === "placas" && vista.querySelector("#buscar")) return pintarListaPlacas();
    /* Solo se evita repintar todo si la persona está escribiendo en el buscador. */
    if (r.nombre === "inicio" && estado.yo.es_admin && document.activeElement && document.activeElement.id === "buscar-carro") return extras.pintarLista();
    mostrar();
  }
  function mostrar() {
    if (!estado.yo) return pantallaEntrar();
    barra.hidden = false;
    var r = ruta();
    var admin = estado.yo.es_admin;
    var pantallas = Object.assign({
      inicio: admin ? extras.pantallas.carros : inicio, cajas: inicio, movimientos: movimientos, placas: placas,
      placa: admin ? function (p) { location.hash = "#carro/" + encodeURIComponent(p); } : placa, mas: mas,
      nuevo: nuevo, mov: detalle, corregir: corregir, cuentas: cuentas, cuenta: editarCuenta
    }, extras.pantallas);
    pintarBarra();
    if (!admin && SOLO_ADMIN.indexOf(r.nombre) !== -1) r = { nombre: "inicio", arg: "" };
    (pantallas[r.nombre] || pantallas.inicio)(r.arg);
    var seccion = (admin
      ? { carros: "inicio", carro: "inicio", "carro-editar": "inicio", vendido: "inicio", movimientos: "cajas", mov: "cajas",
          corregir: "cajas", nuevo: "cajas", cuentas: "mas", cuenta: "mas", "rubros-admin": "mas" }
      : { placa: "placas", mov: "movimientos", corregir: "movimientos" })[r.nombre] || r.nombre;
    barra.querySelectorAll("a").forEach(function (a) {
      a.classList.toggle("activo", a.dataset.seccion === seccion);
    });
  }
  /* La barra de abajo cambia según quién entró. */
  function pintarBarra() {
    var admin = estado.yo.es_admin ? "a" : "s";
    if (barra.dataset.rol === admin) return;
    barra.dataset.rol = admin;
    var items = admin === "a"
      ? [["#inicio", "inicio", "⌂", "Carros"], ["#cajas", "cajas", "≡", "Cajas"], ["#gasto/nuevo", "gasto", "＋", "Gasto", 1],
         ["#rubros", "rubros", "▤", "Rubros"], ["#mas", "mas", "⋯", "Más"]]
      : [["#inicio", "inicio", "⌂", "Inicio"], ["#movimientos", "movimientos", "≡", "Movimientos"], ["#nuevo/egreso", "nuevo", "＋", "Anotar", 1],
         ["#placas", "placas", "▭", "Placas"], ["#mas", "mas", "⋯", "Más"]];
    barra.innerHTML = escapar(items.map(function (i) {
      return h`<a href="${i[0]}" data-seccion="${i[1]}" class="${i[4] ? "central" : ""}"><span aria-hidden="true">${i[2]}</span>${i[3]}</a>`;
    }));
  }
  window.addEventListener("hashchange", function () { mostrar(); window.scrollTo(0, 0); });

  /* ---------- Piezas ---------- */
  function cabecera(titulo, volver) {
    return h`<header class="cabecera">
      ${volver ? h`<a class="volver" href="${volver}" aria-label="Volver">‹</a>` : ""}
      <h1>${titulo}</h1></header>`;
  }
  function franjaEstado() {
    var n = estado.pendientes.filter(function (p) { return !p.error; }).length;
    if (!n && !estado.sinConexion && navigator.onLine) return "";
    var sin = estado.sinConexion || !navigator.onLine;
    return h`<div class="franja">
      <span>${sin ? "Sin conexión. " : ""}${n ? n + (n === 1 ? " movimiento sin subir." : " movimientos sin subir.") : "Mostrando la última copia."}</span>
      <button type="button" data-accion="actualizar">Reintentar</button></div>`;
  }
  function nombreCaja(k) {
    if (k === "p:empresa") return "Empresa";
    if (k && k.indexOf("p:") === 0) {
      var u = usuario(k.slice(2));
      return u ? u.nombre : "—";
    }
    return nombreCuenta(k);
  }
  function libro(vistaCaja) {
    return L.libro(movimientosConPendientes(), estado.cuentas, vistaCaja);
  }
  /* Cada movimiento: número, fecha, concepto, placa, ingreso, egreso y saldo. */
  function filaMovimiento(f) {
    var m = f.mov;
    var quien = estado.yo.es_admin && usuario(m.creado_por) ? " · anotó " + usuario(m.creado_por).nombre : "";
    return h`<a class="asiento ${m.anulado ? "anulado" : ""}" href="#mov/${m.id}">
      <div class="asiento-arriba">
        <span class="numero">${m.numero ? "N.º " + m.numero : "N.º —"}</span>
        <span>${L.fechaCorta(m.fecha)}</span>
        ${m.placa ? h`<span class="placa">${m.placa}</span>` : h`<span class="sin-placa">Sin placa</span>`}
      </div>
      <strong>${m.concepto}</strong>
      <small>${nombreCuenta(m.cuenta_id)}${quien}</small>
      <span class="etiquetas">
        ${m.rechazo ? h`<span class="marca mala">Rechazado</span>` : m.pendiente ? h`<span class="marca">Sin subir</span>` : ""}
        ${m.anulado ? h`<span class="marca mala">Anulado</span>` : ""}
        ${m.foto_path ? h`<span class="marca gris">Foto</span>` : ""}
        ${m.rubro_id ? h`<span class="marca gris">${nombreRubro(m.rubro_id)}</span>`
          : estado.rubros.length && !m.pendiente && (m.tipo === "egreso" || m.tipo === "ingreso") ? h`<span class="marca">Sin rubro</span>` : ""}
      </span>
      <div class="columnas">
        <div><small>Ingreso</small><b class="ingreso">${f.ingreso ? L.pesos(f.ingreso) : "—"}</b></div>
        <div><small>Egreso</small><b class="egreso">${f.egreso ? L.pesos(f.egreso) : "—"}</b></div>
        <div><small>Saldo</small><b class="${f.saldo < 0 ? "egreso" : ""}">${L.pesos(f.saldo)}</b></div>
      </div></a>`;
  }
  function lista(filas, vacio) {
    return filas.length ? h`<div class="asientos">${filas.map(filaMovimiento)}</div>` : h`<p class="vacio">${vacio}</p>`;
  }
  function cajaTotales(movs) {
    var t = L.totales(movs);
    return h`<div class="totales">
      <div><small>Entró</small><b class="ingreso">${L.pesos(t.ingresos)}</b></div>
      <div><small>Salió</small><b class="egreso">${L.pesos(t.egresos)}</b></div></div>`;
  }

  /* ---------- Entrar ---------- */
  function pantallaEntrar(mensaje) {
    barra.hidden = true;
    pintar(h`<div class="entrar">
      <img src="icons/icono-192.png" alt="" width="84" height="84">
      <h1>Contabilidad</h1>
      <p class="tenue">Te Compro Tu Auto</p>
      <form id="form-entrar">
        <label>Correo<input name="correo" type="email" autocomplete="username" required></label>
        <label>Contraseña<input name="clave" type="password" autocomplete="current-password" required></label>
        <p class="error-texto" role="alert">${mensaje || ""}</p>
        <button class="boton primario">Entrar</button>
      </form></div>`);
    $("#form-entrar").addEventListener("submit", async function (e) {
      e.preventDefault();
      var f = e.target, boton = f.querySelector("button"), error = f.querySelector(".error-texto");
      boton.disabled = true; error.textContent = "";
      try {
        await saliendo;
        var id = await Api.entrar(f.correo.value.trim(), f.clave.value);
        var datos = await Api.datos();
        var yo = datos.usuarios.find(function (u) { return u.id === id && u.activo; });
        if (!yo && await Api.esFamilia(id)) { location.replace("familia/"); return; }
        if (!yo) { await Api.salir(); throw new Error("Su cuenta no tiene acceso a la contabilidad."); }
        estado.yo = { id: yo.id, nombre: yo.nombre, es_admin: yo.es_admin };
        localStorage.setItem(CLAVE_PERFIL, JSON.stringify(estado.yo));
        Object.assign(estado, datos, { actualizado: Date.now(), sinConexion: false });
        if (location.hash && location.hash !== "#inicio") location.hash = "#inicio"; else mostrar();
        /* La copia se guarda después: con muchos movimientos tarda un poco. */
        await Almacen.guardarCopia(id, Object.assign({ actualizado: estado.actualizado }, datos));
        await leerPendientes();
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
        refrescarPantalla();
        actualizar();
      } catch (err) {
        error.textContent = /invalid login/i.test(err.message) ? "Correo o contraseña incorrectos."
          : L.clasificarError(err) === "reintentar" ? "No hay conexión. Para entrar por primera vez se necesita internet."
          : err.message;
        boton.disabled = false;
      }
    });
  }

  async function cerrarSesion(mensaje) {
    var quien = estado.yo && estado.yo.id;
    estado.yo = null;
    estado.usuarios = []; estado.cuentas = []; estado.movimientos = []; estado.pendientes = [];
    estado.rubros = []; estado.vehiculos = []; estado.finanzas = []; estado.gastos = [];
    estado.filtro = { mes: "", caja: "", rubro: "" };
    localStorage.removeItem(CLAVE_PERFIL);
    pantallaEntrar(mensaje);
    saliendo = (async function () {
      if (quien) await Almacen.borrarCopia(quien);
      await Api.salir();
    })();
    await saliendo;
  }

  /* ---------- Inicio ---------- */
  function tarjetaCuenta(c) {
    return h`<a class="cuenta" href="#movimientos" data-cuenta="${c.id}">
      <span><strong>${c.nombre}</strong><small>${{ efectivo: "Efectivo", billetera: "Nequi / Daviplata", banco: "Banco" }[c.tipo]}</small></span>
      <b class="${c.saldo < 0 ? "egreso" : ""}">${L.pesos(c.saldo)}</b></a>`;
  }
  function grupoCuentas(titulo, lista) {
    var total = lista.reduce(function (s, c) { return s + Number(c.saldo || 0); }, 0);
    return h`<section><div class="titulo-grupo"><h2>${titulo}</h2><span>${L.pesos(total)}</span></div>
      ${lista.map(tarjetaCuenta)}</section>`;
  }
  function inicio() {
    var todas = cuentasConSaldo();
    var visibles = todas.filter(function (c) { return c.saldo !== null && (c.activa || Number(c.saldo) !== 0); });
    var total = visibles.reduce(function (s, c) { return s + Number(c.saldo); }, 0);
    var grupos;
    if (estado.yo.es_admin) {
      grupos = estado.usuarios.map(function (u) {
        var suyas = visibles.filter(function (c) { return c.propietario === u.id; });
        return suyas.length ? grupoCuentas(u.nombre, suyas) : "";
      });
      var empresa = visibles.filter(function (c) { return !c.propietario; });
      if (empresa.length) grupos.push(grupoCuentas("Empresa", empresa));
    } else {
      grupos = visibles.length ? [grupoCuentas("Mis cuentas", visibles)] : [];
    }
    var filas = libro("");
    var rechazados = filas.filter(function (f) { return f.mov.rechazo; });
    pintar(h`
      ${cabecera(estado.yo.es_admin ? "Cajas" : "Hola, " + estado.yo.nombre)}
      ${franjaEstado()}
      <div class="saldo-total">
        <small>${estado.yo.es_admin ? "Plata total de la empresa" : "Plata que tengo"}</small>
        <b>${L.pesos(total)}</b>
      </div>
      <div class="acciones">
        <a class="boton ingreso" href="#nuevo/ingreso">+ Ingreso</a>
        <a class="boton egreso" href="#nuevo/egreso">− Egreso</a>
      </div>
      ${rechazados.length ? h`<section><h2>Rechazados por revisar</h2>${lista(rechazados, "")}</section>` : ""}
      ${grupos.length ? grupos : h`<p class="vacio">${estado.yo.es_admin
          ? "Todavía no hay cuentas. Toque Anotar para crear su caja."
          : "Todavía no tiene cuentas. Pídale al administrador que las cree."}</p>`}
      <section><h2>Últimos movimientos</h2>
        ${lista(filas.slice(0, 8), "Aún no hay movimientos.")}</section>
      ${estado.yo.es_admin ? h`<a class="boton neutro" href="#movimientos">Ver todos los movimientos</a>` : ""}`);
    vista.querySelectorAll("[data-cuenta]").forEach(function (a) {
      a.addEventListener("click", function () {
        estado.filtro = { mes: "", caja: a.dataset.cuenta, rubro: "" };
        estado.limite = 60;
      });
    });
  }

  /* ---------- Movimientos ---------- */
  function opciones(lista, elegido) {
    return lista.map(function (o) {
      return h`<option value="${o[0]}" ${o[0] === elegido ? new Html("selected") : ""}>${o[1]}</option>`;
    });
  }
  function filtrados() {
    var f = estado.filtro;
    return libro(f.caja).filter(function (x) {
      return (!f.mes || x.mov.fecha.slice(0, 7) === f.mes) &&
             (!f.rubro || (f.rubro === "none" ? !x.mov.rubro_id : x.mov.rubro_id === f.rubro));
    });
  }
  function opcionesCajas(elegida) {
    var personas = [];
    if (estado.yo.es_admin) {
      personas = estado.usuarios
        .filter(function (u) { return estado.cuentas.some(function (c) { return c.propietario === u.id; }); })
        .map(function (u) { return ["p:" + u.id, u.nombre]; });
      personas.push(["p:empresa", "Empresa"]);
    } else {
      personas = [["p:" + estado.yo.id, "Mi caja"]];
    }
    var sueltas = estado.cuentas.filter(function (c) { return estado.yo.es_admin || puedeUsar(c); })
      .map(function (c) { return [c.id, nombreCuenta(c.id)]; });
    return h`<option value="">Todas las cajas</option>
      <optgroup label="Por caja">${opciones(personas, elegida)}</optgroup>
      <optgroup label="Por cuenta">${opciones(sueltas, elegida)}</optgroup>`;
  }
  function movimientos() {
    var f = estado.filtro;
    var meses = Array.from(new Set(movimientosConPendientes().map(function (m) { return m.fecha.slice(0, 7); }))).sort().reverse();
    var filas = filtrados();
    pintar(h`
      ${cabecera("Movimientos")}
      ${franjaEstado()}
      <div class="filtros">
        <select id="f-mes" aria-label="Mes"><option value="">Todos los meses</option>
          ${opciones(meses.map(function (m) { return [m, L.fechaCorta(m + "-01").slice(2)]; }), f.mes)}</select>
        <select id="f-caja" aria-label="Caja">${opcionesCajas(f.caja)}</select>
        ${estado.rubros.length ? h`<select id="f-rubro" aria-label="Rubro"><option value="">Todos los rubros</option>
          <option value="none" ${f.rubro === "none" ? new Html("selected") : ""}>Sin rubro</option>
          ${opciones(estado.rubros.map(function (r) { return [r.id, r.nombre + (r.tipo === "ingreso" ? " (ingreso)" : "")]; }), f.rubro)}</select>` : ""}
      </div>
      ${cajaTotales(filas.map(function (x) { return x.mov; }))}
      <p class="tenue">${f.caja ? "Saldo de " + nombreCaja(f.caja) : "El saldo es el de la caja de cada cuenta"} después de cada movimiento.</p>
      ${estado.yo.es_admin && filas.length ? h`<button class="boton neutro" data-accion="exportar-filtro">Descargar en Excel</button>` : ""}
      ${lista(filas.slice(0, estado.limite), "No hay movimientos con ese filtro.")}
      ${filas.length > estado.limite ? h`<button class="boton neutro" id="ver-mas">Ver más (faltan ${filas.length - estado.limite})</button>` : ""}`);
    var mas = $("#ver-mas");
    if (mas) mas.addEventListener("click", function () { estado.limite += 100; movimientos(); });
    [["#f-mes", "mes"], ["#f-caja", "caja"], ["#f-rubro", "rubro"]].forEach(function (par) {
      var s = $(par[0]);
      if (!s) return;
      s.addEventListener("change", function () { estado.filtro[par[1]] = s.value; estado.limite = 60; movimientos(); });
    });
  }

  /* ---------- Nuevo movimiento / corrección ---------- */
  /* [lo que se escribe, rubro que se elige solo] */
  var CONCEPTOS = {
    ingreso: [["Venta", "Venta o abono de cliente"], ["Abono de cliente", "Venta o abono de cliente"],
              ["Separación", "Venta o abono de cliente"], ["Aporte", "Aportes y dinero entregado"]],
    egreso: [["Gasolina", "Combustible"], ["Parqueadero", "Parqueadero"], ["Transporte", "Transporte"],
             ["Lavado", "Lavado de vehículos"], ["Taller", "Mantenimiento y repuestos"], ["SOAT", "Trámites y documentos"],
             ["Tecnomecánica", "Trámites y documentos"], ["Impuestos", "Impuestos y retenciones"],
             ["Aseo", "Aseo y cafetería"], ["Papelería", "Gastos de oficina"]]
  };
  function opcionesCuentas(lista, elegido) {
    var grupos = new Map();
    lista.forEach(function (c) {
      var k = c.propietario === estado.yo.id ? "Mis cuentas" : dueno(c);
      if (!grupos.has(k)) grupos.set(k, []);
      grupos.get(k).push([c.id, c.nombre]);
    });
    return Array.from(grupos).sort(function (a) { return a[0] === "Mis cuentas" ? -1 : 0; }).map(function (g) {
      return h`<optgroup label="${g[0]}">${opciones(g[1], elegido)}</optgroup>`;
    });
  }

  function formulario(mov, esCorreccion) {
    var origen = estado.cuentas.filter(function (c) { return puedeUsar(c) || (esCorreccion && c.id === mov.cuenta_id); });
    var conocidas = new Map();
    estado.vehiculos.forEach(function (v) { conocidas.set(v.placa, tituloCarro(v.placa)); });
    L.resumenPlacas(movimientosConPendientes()).forEach(function (p) { if (!conocidas.has(p.placa)) conocidas.set(p.placa, ""); });
    return h`<form id="form-mov" novalidate data-rubro-inicial="${mov.rubro_id || ""}">
      <div class="selector" role="radiogroup" aria-label="Tipo">
        ${["ingreso", "egreso"].map(function (t) {
          return h`<label class="${t}"><input type="radio" name="tipo" value="${t}" ${mov.tipo === t ? new Html("checked") : ""}><span>${t[0].toUpperCase() + t.slice(1)}</span></label>`;
        })}
      </div>
      <label>Valor<input name="valor" class="grande" inputmode="numeric" autocomplete="off" placeholder="$ 0" value="${mov.valor ? L.miles(mov.valor) : ""}"></label>
      <label><span id="rotulo-cuenta">Cuenta</span>
        <select name="cuenta"><option value="">Elija…</option>${opcionesCuentas(origen, mov.cuenta_id)}</select></label>
      <p class="tenue" id="saldo-previo" hidden></p>
      <label>Placa del carro
        <input name="placa" class="mayus" list="placas-conocidas" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABC123" value="${mov.placa || ""}">
        <small class="ayuda" id="ayuda-placa">Déjela vacía si es un gasto o ingreso general.</small></label>
      <datalist id="placas-conocidas">${Array.from(conocidas).map(function (p) { return h`<option value="${p[0]}" label="${p[1]}"></option>`; })}</datalist>
      ${estado.rubros.length ? h`<label>Rubro<select name="rubro"><option value="">Elija…</option></select></label>` : ""}
      <label>Concepto<input name="concepto" maxlength="300" autocomplete="off" value="${mov.concepto || ""}"></label>
      <div class="sugerencias" id="sugerencias"></div>
      <label>Fecha<input name="fecha" type="date" value="${mov.fecha}"></label>
      ${esCorreccion ? "" : h`<label>Foto del recibo (opcional)<input name="foto" type="file" accept="image/*"></label>
        <img id="vista-previa" class="recibo" alt="Vista previa del recibo" hidden>`}
      <p class="error-texto" role="alert"></p>
      <button class="boton primario">${esCorreccion ? "Guardar corrección" : "Guardar"}</button>
    </form>`;
  }

  function activarFormulario(alGuardar) {
    var f = $("#form-mov");
    var tipo = function () { return f.querySelector("[name=tipo]:checked").value; };
    var primeraVez = true;
    /* Los rubros disponibles dependen de si es ingreso o egreso. */
    function llenarRubros(elegido) {
      if (!f.rubro) return;
      var previo = elegido !== undefined ? elegido : f.rubro.value, t = tipo();
      var lista = estado.rubros.filter(function (r) { return r.tipo === t && (r.activo || r.id === previo); });
      f.rubro.innerHTML = escapar([h`<option value="">Elija…</option>`,
        opciones(lista.map(function (r) { return [r.id, r.nombre]; }), previo)]);
    }
    function ajustar() {
      var t = tipo();
      $("#rotulo-cuenta").textContent = t === "ingreso" ? "Entra a la cuenta" : "Sale de la cuenta";
      $("#sugerencias").innerHTML = escapar(CONCEPTOS[t].map(function (c) { return h`<button type="button" data-rubro="${c[1]}">${c[0]}</button>`; }));
      llenarRubros(primeraVez ? f.dataset.rubroInicial : undefined);
      primeraVez = false;
      verSaldo();
    }
    /* Muestra cuánto hay en la cuenta y cuánto quedará. */
    function verSaldo() {
      var aviso = $("#saldo-previo");
      var c = cuentasConSaldo().find(function (x) { return x.id === f.cuenta.value; });
      aviso.hidden = f.dataset.correccion === "1" || !c || c.saldo === null;
      if (aviso.hidden) return;
      var v = L.leerValor(f.valor.value);
      aviso.textContent = "Saldo: " + L.pesos(c.saldo) +
        (v ? " → quedará en " + L.pesos(Number(c.saldo) + (tipo() === "ingreso" ? v : -v)) : "");
    }
    f.cuenta.addEventListener("change", verSaldo);
    f.querySelectorAll("[name=tipo]").forEach(function (r) { r.addEventListener("change", ajustar); });
    $("#sugerencias").addEventListener("click", function (e) {
      if (e.target.tagName !== "BUTTON") return;
      f.concepto.value = e.target.textContent;
      /* Además elige el rubro que corresponde, si existe y está activo. */
      var r = f.rubro && estado.rubros.find(function (x) { return x.nombre === e.target.dataset.rubro && x.tipo === tipo() && x.activo; });
      if (r) f.rubro.value = r.id;
    });
    f.valor.addEventListener("input", function () {
      var n = L.leerValor(f.valor.value);
      f.valor.value = n ? L.miles(n) : "";
      verSaldo();
    });
    f.placa.addEventListener("input", function () {
      var p = L.normalizarPlaca(f.placa.value);
      /* Reescribir solo si cambia: algunos teclados de Android duplican letras. */
      if (f.placa.value !== p) f.placa.value = p;
      var carro = estado.vehiculos.find(function (v) { return v.placa === p; });
      $("#ayuda-placa").textContent = carro ? (tituloCarro(p) || "Carro registrado")
        : p.length >= 6 && !L.placaHabitual(p) ? "Revise la placa: no tiene el formato usual (ABC123)."
        : p.length >= 5 && estado.vehiculos.length ? "Carro nuevo: se agregará a la lista de carros."
        : "Déjela vacía si es un gasto o ingreso general.";
    });
    if (f.foto) f.foto.addEventListener("change", function () {
      var img = $("#vista-previa");
      if (img.src) URL.revokeObjectURL(img.src);
      img.hidden = !f.foto.files[0];
      if (f.foto.files[0]) img.src = URL.createObjectURL(f.foto.files[0]); else img.removeAttribute("src");
    });
    ajustar();
    f.addEventListener("submit", async function (e) {
      e.preventDefault();
      var error = f.querySelector(".error-texto"), boton = f.querySelector(".boton.primario");
      var t = tipo();
      var mov = {
        tipo: t,
        valor: L.leerValor(f.valor.value),
        cuenta_id: f.cuenta.value,
        cuenta_destino_id: null,
        placa: L.normalizarPlaca(f.placa.value) || null,
        concepto: f.concepto.value.trim(),
        fecha: f.fecha.value
      };
      if (f.rubro && f.rubro.value) mov.rubro_id = f.rubro.value;
      else if (f.rubro && f.dataset.correccion === "1") mov.rubro_id = null;
      error.textContent = L.validarMovimiento(mov) || "";
      if (!error.textContent && f.rubro && !f.rubro.value && f.dataset.correccion !== "1") error.textContent = "Elija el rubro.";
      if (error.textContent) return;
      boton.disabled = true;
      try {
        await alGuardar(mov, f.foto && f.foto.files[0]);
      } catch (err) {
        error.textContent = L.clasificarError(err) === "reintentar" && f.dataset.correccion
          ? "No hay conexión. Las correcciones necesitan internet." : err.message;
      }
      boton.disabled = false;
    });
    return f;
  }

  /* Reduce la foto para que suba rápido y ocupe poco. */
  function reducirFoto(archivo) {
    return new Promise(function (ok, mal) {
      var url = URL.createObjectURL(archivo), img = new Image();
      var fallo = function () { URL.revokeObjectURL(url); mal(new Error("No se pudo leer la foto. Intente con otra.")); };
      img.onerror = fallo;
      img.onload = function () {
        var escala = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
        var lienzo = document.createElement("canvas");
        lienzo.width = Math.round(img.naturalWidth * escala);
        lienzo.height = Math.round(img.naturalHeight * escala);
        var ctx = lienzo.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, lienzo.width, lienzo.height);
        ctx.drawImage(img, 0, 0, lienzo.width, lienzo.height);
        lienzo.toBlob(function (b) {
          if (!b) return fallo();
          URL.revokeObjectURL(url); ok(b);
        }, "image/jpeg", 0.75);
      };
      img.src = url;
    });
  }

  /* Sin ninguna cuenta no se puede anotar: se ofrece resolverlo aquí mismo. */
  function sinCaja(tipo) {
    pintar(h`${cabecera("Nuevo movimiento", "#inicio")}
      ${franjaEstado()}
      ${estado.yo.es_admin ? h`
        <p class="vacio">Antes de anotar necesita una caja.</p>
        <button class="boton primario" id="crear-caja">Crear mi caja de efectivo</button>
        <a class="boton neutro" href="#cuentas">Crear otras cuentas</a>
        <p class="error-texto" role="alert"></p>` : h`
        <p class="vacio">Todavía no tiene una caja. El administrador debe crearla en Más → Cuentas.</p>
        <button class="boton neutro" data-accion="actualizar">Volver a revisar</button>`}`);
    var boton = $("#crear-caja");
    if (!boton) return;
    boton.addEventListener("click", async function () {
      boton.disabled = true;
      try {
        await Api.guardarCuenta(null, { nombre: "Efectivo", tipo: "efectivo", propietario: estado.yo.id, saldo_inicial: 0, activa: true });
        await actualizar();
        if (ruta().nombre === "nuevo") nuevo(tipo);
      } catch (err) {
        $(".error-texto").textContent = L.clasificarError(err) === "reintentar" ? "No hay conexión." : err.message;
        boton.disabled = false;
      }
    });
  }

  function nuevo(tipo) {
    if (!estado.cuentas.some(puedeUsar)) return sinCaja(tipo);
    var ultima = localStorage.getItem("cont.cuenta." + estado.yo.id);
    var propia = estado.cuentas.find(function (c) { return puedeUsar(c) && c.propietario === estado.yo.id && c.tipo === "efectivo"; });
    var inicial = {
      tipo: tipo === "ingreso" ? "ingreso" : "egreso",
      cuenta_id: estado.cuentas.some(function (c) { return c.id === ultima && puedeUsar(c); }) ? ultima : propia && propia.id,
      fecha: L.hoy()
    };
    var id = crypto.randomUUID();
    pintar(h`${cabecera("Nuevo movimiento", "#inicio")}${formulario(inicial, false)}`);
    activarFormulario(async function (mov, archivo) {
      var c = cuentasConSaldo().find(function (x) { return x.id === mov.cuenta_id; });
      if (mov.tipo === "egreso" && c && c.saldo !== null && mov.valor > Number(c.saldo) &&
          !confirm("La cuenta " + c.nombre + " quedaría en negativo (tiene " + L.pesos(c.saldo) + "). ¿Guardar de todas formas?")) return;
      var foto = archivo ? await reducirFoto(archivo) : null;
      mov.id = id;
      mov.foto_path = foto ? estado.yo.id + "/" + id + ".jpg" : null;
      /* Primero queda guardado en el celular; luego se sube. */
      await Almacen.guardarPendiente({ id: id, usuario: estado.yo.id, anotado: Date.now(), mov: mov, foto: foto });
      localStorage.setItem("cont.cuenta." + estado.yo.id, mov.cuenta_id);
      await leerPendientes();
      avisar(navigator.onLine ? "Guardado." : "Guardado en el celular. Se subirá cuando haya señal.");
      location.hash = "#inicio";
      actualizar();
    });
  }

  function buscarMovimiento(id) {
    return movimientosConPendientes().find(function (m) { return m.id === id; });
  }

  function detalle(id) {
    var m = buscarMovimiento(id);
    if (!m) { pintar(h`${cabecera("Movimiento", "#movimientos")}<p class="vacio">No se encontró.</p>`); return; }
    var dato = function (k, v) { return v ? h`<div><dt>${k}</dt><dd>${v}</dd></div>` : ""; };
    var autor = usuario(m.creado_por);
    var fila = libro("").find(function (f) { return f.mov.id === id; });
    pintar(h`
      ${cabecera(m.concepto, "#movimientos")}
      <div class="saldo-total"><small>${m.tipo}${m.anulado ? " · anulado" : ""}</small>
        <b class="${m.tipo}">${L.pesos(m.valor)}</b></div>
      ${m.rechazo ? h`<div class="franja mala"><span>El servidor no lo aceptó: ${m.rechazo}</span></div>` : ""}
      <dl class="datos">
        ${dato("Número", m.numero ? String(m.numero) : "Se asigna al subir")}
        ${dato("Fecha", L.fechaCorta(m.fecha))}
        ${dato("Cuenta", nombreCuenta(m.cuenta_id))}
        ${estado.rubros.length ? dato("Rubro", nombreRubro(m.rubro_id)) : ""}
        ${dato("Saldo de la caja", fila && fila.saldo !== null && L.pesos(fila.saldo))}
        ${dato("Recibe", m.cuenta_destino_id && nombreCuenta(m.cuenta_destino_id))}
        ${m.placa ? h`<div><dt>Placa</dt><dd><a class="placa" href="${(estado.yo.es_admin ? "#carro/" : "#placa/") + m.placa}">${m.placa}</a></dd></div>` : ""}
        ${m.placa && tituloCarro(m.placa) ? dato("Carro", tituloCarro(m.placa)) : ""}
        ${dato("Registrado por", autor && autor.nombre)}
        ${dato("Estado", m.pendiente ? "Sin subir" : "")}
        ${dato("Corregido", m.editado_en && new Date(m.editado_en).toLocaleString("es-CO"))}
        ${dato("Motivo de anulación", m.motivo_anulacion)}
      </dl>
      <div id="zona-foto">${m.foto_path ? h`<button class="boton neutro" id="ver-foto">Ver foto del recibo</button>` : ""}</div>
      ${m.rechazo ? h`<button class="boton primario" id="reintentar">Reintentar</button>
        <button class="boton peligro" id="descartar">Descartar este movimiento</button>` : ""}
      ${estado.yo.es_admin && !m.pendiente && !m.anulado ? h`
        ${m.tipo === "traspaso" ? "" : h`<a class="boton neutro" href="#corregir/${m.id}">Corregir</a>`}
        <button class="boton peligro" id="anular">Anular</button>
        <form id="form-anular" hidden>
          <label>¿Por qué se anula?<input name="motivo" maxlength="200" required></label>
          <p class="error-texto" role="alert"></p>
          <button class="boton peligro">Confirmar anulación</button>
        </form>` : ""}`);

    var verFoto = $("#ver-foto");
    if (verFoto) verFoto.addEventListener("click", async function () {
      verFoto.disabled = true;
      try {
        var p = estado.pendientes.find(function (x) { return x.id === id; });
        var src = p && p.foto ? URL.createObjectURL(p.foto) : await Api.enlaceFoto(m.foto_path);
        $("#zona-foto").innerHTML = escapar(h`<img class="recibo" src="${src}" alt="Recibo">`);
      } catch (e) { avisar("No se pudo abrir la foto. Revise la conexión.", true); verFoto.disabled = false; }
    });

    var reintentar = $("#reintentar");
    if (reintentar) {
      reintentar.addEventListener("click", async function () {
        var p = estado.pendientes.find(function (x) { return x.id === id; });
        delete p.error;
        await Almacen.guardarPendiente(p);
        await leerPendientes();
        location.hash = "#inicio";
        actualizar();
      });
      $("#descartar").addEventListener("click", async function () {
        if (!confirm("Este movimiento nunca llegó al servidor. ¿Borrarlo del celular?")) return;
        await Almacen.quitarPendiente(id);
        await leerPendientes();
        location.hash = "#inicio";
      });
    }

    var anular = $("#anular");
    if (anular) {
      var fa = $("#form-anular");
      anular.addEventListener("click", function () { fa.hidden = false; anular.hidden = true; fa.motivo.focus(); });
      fa.addEventListener("submit", async function (e) {
        e.preventDefault();
        var motivo = fa.motivo.value.trim(), error = fa.querySelector(".error-texto");
        if (!motivo) { error.textContent = "Escriba el motivo."; return; }
        try {
          await Api.corregir(id, { anulado: true, motivo_anulacion: motivo });
          fa.hidden = true;
          await actualizar();
          avisar("Movimiento anulado.");
          mostrar();
        } catch (err) {
          error.textContent = L.clasificarError(err) === "reintentar" ? "No hay conexión. Anular necesita internet." : err.message;
        }
      });
    }
  }

  function corregir(id) {
    var m = buscarMovimiento(id);
    if (!m || !estado.yo.es_admin || m.pendiente || m.anulado || m.tipo === "traspaso") { location.hash = "#movimientos"; return; }
    pintar(h`${cabecera("Corregir", "#mov/" + id)}${formulario(m, true)}`);
    var f = activarFormulario(async function (cambios) {
      await Api.corregir(id, cambios);
      pintar(h`<p class="vacio">Guardando…</p>`);
      await actualizar();
      avisar("Corrección guardada.");
      location.hash = "#mov/" + id;
    });
    f.dataset.correccion = "1";
    $("#saldo-previo").hidden = true;
  }

  /* ---------- Placas ---------- */
  var busqueda = "";
  function pintarListaPlacas() {
    var q = L.normalizarPlaca(busqueda);
    var todas = L.resumenPlacas(movimientosConPendientes()).filter(function (p) { return p.placa.indexOf(q) !== -1; });
    $("#lista-placas").innerHTML = escapar(todas.length ? h`<div class="lista">${todas.map(function (p) {
      return h`<a class="fila" href="#placa/${p.placa}">
        <div class="fila-texto"><span class="placa">${p.placa}</span>
          ${tituloCarro(p.placa) ? h`<strong>${tituloCarro(p.placa)}</strong>` : ""}
          <small>${p.cantidad} ${p.cantidad === 1 ? "movimiento" : "movimientos"} · último ${L.fechaCorta(p.ultima)}</small></div>
        <div class="doble"><span class="ingreso">+ ${L.pesos(p.ingresos)}</span><span class="egreso">− ${L.pesos(p.egresos)}</span></div></a>`;
    })}</div>` : h`<p class="vacio">${q ? "No hay movimientos con esa placa." : "Aún no hay movimientos con placa."}</p>`);
  }
  function placas() {
    pintar(h`
      ${cabecera("Placas")}
      ${franjaEstado()}
      <input id="buscar" class="mayus grande" type="search" placeholder="Buscar placa" aria-label="Buscar placa" autocomplete="off" autocapitalize="characters" value="${busqueda}">
      ${estado.yo.es_admin ? "" : h`<p class="tenue">Aquí aparecen sus movimientos de cada placa.</p>`}
      <div id="lista-placas"></div>`);
    $("#buscar").addEventListener("input", function (e) { busqueda = e.target.value; pintarListaPlacas(); });
    pintarListaPlacas();
  }
  function placa(p) {
    var filas = libro("").filter(function (f) { return f.mov.placa === p; });
    pintar(h`${cabecera("Placa " + p, "#placas")}${franjaEstado()}${cajaTotales(filas.map(function (f) { return f.mov; }))}
      ${estado.yo.es_admin ? "" : h`<p class="tenue">Solo se muestran sus movimientos.</p>`}
      ${lista(filas, "No hay movimientos con esta placa.")}`);
  }

  /* ---------- Más y cuentas ---------- */
  function mas() {
    var instalada = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone;
    pintar(h`
      ${cabecera("Más")}
      ${franjaEstado()}
      <p class="tenue">${estado.yo.nombre} · ${estado.yo.es_admin ? "Administrador" : "Asesor"}<br>
        ${estado.actualizado ? "Última actualización: " + new Date(estado.actualizado).toLocaleString("es-CO") : ""}</p>
      <button class="boton neutro" data-accion="actualizar">Actualizar ahora</button>
      ${estado.yo.es_admin ? h`<a class="boton neutro" href="#cuentas">Cuentas</a>
        <a class="boton neutro" href="#rubros-admin">Rubros</a>
        <section><h2>Descargar en Excel</h2>
          ${cajasConCuentas().map(function (k) { return h`<button class="boton neutro" data-accion="excel" data-caja="${k}">Excel de ${nombreCaja(k)}</button>`; })}
          <button class="boton neutro" data-accion="excel">Excel completo (todas las cajas)</button></section>` : ""}
      ${instalada ? "" : h`<div class="nota"><strong>Instalar en el celular</strong>
        <p><b>iPhone:</b> en Safari, botón Compartir → “Agregar a inicio”.</p>
        <p><b>Android:</b> en Chrome, menú ⋮ → “Instalar app” o “Agregar a pantalla principal”.</p></div>`}
      <button class="boton peligro" data-accion="salir">Cerrar sesión</button>
      <p class="vacio">Versión ${VERSION_APP}</p>`);
  }

  function cuentas() {
    if (!estado.yo.es_admin) { location.hash = "#inicio"; return; }
    var todas = cuentasConSaldo();
    pintar(h`${cabecera("Cuentas", "#mas")}
      <a class="boton primario" href="#cuenta/nueva">+ Nueva cuenta</a>
      <div class="lista">${todas.map(function (c) {
        return h`<a class="fila ${c.activa ? "" : "anulado"}" href="#cuenta/${c.id}">
          <div class="fila-texto"><strong>${c.nombre}</strong><small>${dueno(c)}${c.activa ? "" : " · inactiva"}</small></div>
          <div class="valor">${L.pesos(c.saldo)}</div></a>`;
      })}</div>`);
  }

  function editarCuenta(id) {
    if (!estado.yo.es_admin) { location.hash = "#inicio"; return; }
    var c = id === "nueva" ? { tipo: "efectivo", activa: true, saldo_inicial: 0 } : cuenta(id);
    if (!c) { location.hash = "#cuentas"; return; }
    pintar(h`${cabecera(id === "nueva" ? "Nueva cuenta" : "Editar cuenta", "#cuentas")}
      <form id="form-cuenta" novalidate>
        <label>Nombre<input name="nombre" maxlength="60" placeholder="Efectivo, Nequi, Bancolombia…" value="${c.nombre || ""}"></label>
        <label>Tipo<select name="tipo">${opciones([["efectivo", "Efectivo"], ["billetera", "Nequi / Daviplata"], ["banco", "Banco"]], c.tipo)}</select></label>
        <label>De quién es<select name="propietario"><option value="">Empresa</option>
          ${opciones(estado.usuarios.map(function (u) { return [u.id, u.nombre]; }), c.propietario)}</select></label>
        <label>Saldo inicial<input name="saldo" inputmode="numeric" autocomplete="off" value="${(c.saldo_inicial < 0 ? "-" : "") + L.miles(c.saldo_inicial || 0)}">
          <small class="ayuda">La plata de la empresa que había en esta cuenta antes del primer movimiento.</small></label>
        <label class="linea"><input name="activa" type="checkbox" ${c.activa ? new Html("checked") : ""}> Cuenta activa</label>
        <p class="error-texto" role="alert"></p>
        <button class="boton primario">Guardar cuenta</button>
      </form>`);
    var f = $("#form-cuenta");
    f.addEventListener("submit", async function (e) {
      e.preventDefault();
      var error = f.querySelector(".error-texto"), boton = f.querySelector("button");
      if (!f.nombre.value.trim()) { error.textContent = "Escriba el nombre."; return; }
      boton.disabled = true;
      try {
        await Api.guardarCuenta(id === "nueva" ? null : id, {
          nombre: f.nombre.value.trim(), tipo: f.tipo.value, propietario: f.propietario.value || null,
          saldo_inicial: (f.saldo.value.trim().startsWith("-") ? -1 : 1) * L.leerValor(f.saldo.value),
          activa: f.activa.checked
        });
        pintar(h`<p class="vacio">Guardando…</p>`);
        await actualizar();
        avisar("Cuenta guardada.");
        location.hash = "#cuentas";
      } catch (err) {
        error.textContent = L.clasificarError(err) === "reintentar" ? "No hay conexión." : err.message;
        boton.disabled = false;
      }
    });
  }

  /* ---------- Exportar ---------- */
  function cajasConCuentas() {
    var claves = new Set(estado.cuentas.map(function (c) { return "p:" + (c.propietario || "empresa"); }));
    return Array.from(claves).sort(function (a, b) { return nombreCaja(a).localeCompare(nombreCaja(b)); });
  }
  /* Una hoja por caja y por mes, con el formato del libro de la empresa. */
  async function exportar(caja, mes) {
    var hojas = Excel.hojas(movimientosConPendientes(), estado.cuentas, estado.usuarios, caja ? [caja] : cajasConCuentas(), mes, estado.rubros);
    if (!hojas.length) return avisar("No hay movimientos para descargar.", true);
    var quien = caja ? nombreCaja(caja) : "completa";
    var nombre = ("Contabilidad TCTA " + quien + " " + (mes || L.hoy())).replace(/[^\wáéíóúñÁÉÍÓÚÑ -]+/g, " ") + ".xlsx";
    descargar(Excel.archivo(hojas), nombre);
  }

  /* Entrega el .xlsx: en el iPhone instalado, "compartir" es la forma de guardar. */
  async function descargar(bytes, nombre) {
    var tipo = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    var archivo = new File([bytes], nombre, { type: tipo });
    if (/iphone|ipad/i.test(navigator.userAgent) && navigator.canShare && navigator.canShare({ files: [archivo] })) {
      try { await navigator.share({ files: [archivo] }); } catch (e) { /* cancelado */ }
      return;
    }
    var a = document.createElement("a");
    a.href = URL.createObjectURL(archivo);
    a.download = nombre;
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000);
  }

  /* Excel de carros: todos los activos o uno solo, con su costo y gastos. */
  function exportarCarros(placa) {
    var costos = extras.costos();
    var elegidos = Array.from(costos.values()).filter(function (r) {
      return placa ? r.vehiculo.placa === placa : L.pestanaDeCarro(r.vehiculo) === "activo";
    }).sort(function (a, b) { return a.vehiculo.placa.localeCompare(b.vehiculo.placa); });
    if (!elegidos.length) return avisar("No hay carros para descargar.", true);
    var carros = elegidos.map(function (r) {
      var v = r.vehiculo;
      return {
        placa: v.placa, titulo: extras.titulo(v), estado: v.estado, color: v.color || "",
        compra: r.compra, fechaCompra: r.fin && r.fin.fecha_compra || "", gastosAdmin: r.gastosAdmin, gastosCaja: r.gastosCaja,
        costoReal: r.costoReal, precioVenta: r.precioVenta, utilidad: r.utilidad,
        partidas: L.partidasDeCarro(v, estado.gastos, L.visibles(estado.movimientos)).map(function (p) {
          return { fecha: p.fecha, origen: p.origen === "admin" ? "Admin contable" : nombreCuenta(p.cuenta_id), tipo: p.tipo,
                   rubro: nombreRubro(p.rubro_id), concepto: p.concepto, valor: p.valor, anulado: p.anulado };
        })
      };
    });
    var titulo = placa ? "Carro " + placa : "Carros activos";
    descargar(Excel.archivo(Excel.hojasCarros(carros, titulo)), "Contabilidad TCTA " + titulo + " " + L.hoy() + ".xlsx");
  }

  vista.addEventListener("click", async function (e) {
    var boton = e.target.closest("[data-accion]");
    if (!boton) return;
    var accion = boton.dataset.accion;
    if (accion === "actualizar") { boton.disabled = true; await actualizar(); boton.disabled = false; }
    if (accion === "excel") exportar(boton.dataset.caja || "", "");
    if (accion === "exportar-filtro") exportar(estado.filtro.caja, estado.filtro.mes);
    if (accion === "salir") {
      var n = estado.pendientes.length;
      var texto = n ? "Hay " + n + " movimiento(s) sin subir. Quedan en este celular y se suben cuando vuelva a entrar con la misma cuenta. ¿Cerrar sesión?"
                    : "¿Cerrar sesión?";
      if (confirm(texto)) cerrarSesion();
    }
  });

  /* ---------- Arranque ---------- */
  /* Que un celular no se quede mostrando una versión vieja: se busca la nueva
     al volver a la app y, cuando llega, se recarga (sin pisar un formulario). */
  function prepararActualizaciones() {
    var sw = navigator.serviceWorker;
    var habiaVersion = !!sw.controller, porRecargar = false;
    function recargar() {
      if (!porRecargar || vista.querySelector("#form-mov, #form-cuenta, #form-carro, #form-gasto, #form-venta, #form-rubro, #form-anular:not([hidden])")) return;
      porRecargar = false;
      location.reload();
    }
    sw.addEventListener("controllerchange", function () {
      if (habiaVersion) { porRecargar = true; recargar(); }
      habiaVersion = true;
    });
    window.addEventListener("hashchange", function () { setTimeout(recargar, 0); });
    sw.register("sw.js").then(function (registro) {
      document.addEventListener("visibilitychange", function () {
        if (!document.hidden) registro.update().catch(function () {});
      });
    }).catch(function () {});
  }

  window.addEventListener("online", actualizar);
  window.addEventListener("offline", function () { if (estado.yo) { estado.sinConexion = true; refrescarPantalla(); } });
  /* Se baja todo de nuevo solo si hay algo por subir o la copia ya está vieja. */
  function revisar(minutos) {
    if (document.hidden || !estado.yo) return;
    var porSubir = estado.pendientes.some(function (p) { return !p.error; });
    if (porSubir || !estado.actualizado || Date.now() - estado.actualizado > minutos * 60000) actualizar();
  }
  document.addEventListener("visibilitychange", function () { revisar(1); });
  setInterval(function () { revisar(5); }, 60000);

  extras = Carros.instalar({
    L: L, h: h, Html: Html, escapar: escapar, estado: estado, vista: vista, Api: Api, $: $,
    pintar: pintar, avisar: avisar, actualizar: actualizarLigero, cabecera: cabecera, franjaEstado: franjaEstado,
    opciones: opciones, opcionesCajas: opcionesCajas, nombreCuenta: nombreCuenta, nombreRubro: nombreRubro,
    rubrosDe: rubrosDe, libro: libro, movimientosConPendientes: movimientosConPendientes, exportarCarros: exportarCarros
  });

  (async function arrancar() {
    if ("serviceWorker" in navigator) prepararActualizaciones();
    var guardado = null;
    try { guardado = JSON.parse(localStorage.getItem(CLAVE_PERFIL)); } catch (e) { /* dañado */ }
    if (guardado && Api.haySesionGuardada()) {
      estado.yo = guardado;
      try { await cargarCopia(); } catch (e) { avisar("No se pudo leer la memoria del celular.", true); }
      mostrar();
      actualizar();
    } else {
      pantallaEntrar();
      if (Api.haySesionGuardada()) {
        Api.sesionDeFamilia().then(function (si) { if (si && !estado.yo) location.replace("familia/"); }).catch(function () {});
      }
    }
  })();
})();
