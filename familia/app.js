/* Pantallas de la contabilidad familiar. */
(function () {
  "use strict";
  var L = Logica, F = Familia, Api = FamApi;
  var vista = document.getElementById("vista"), barra = document.getElementById("barra");
  var e = { yo: null, areas: [], movimientos: [], prestamos: [], abonos: [], mes: "", pestanaCarros: "activo", pestanaPrestamos: "me_deben" };

  var TIPOS = {
    casa: { nombre: "Casa", icono: "⌂" }, carro: { nombre: "Carro", icono: "▭" }, maquina: { nombre: "Máquina", icono: "⚙" },
    obra: { nombre: "Obra", icono: "▦" }, otro: { nombre: "Otro", icono: "•" }
  };
  var CATEGORIAS = {
    casa: { egreso: ["Mercado", "Servicios públicos", "Administración", "Internet y celular", "Salud", "Educación", "Empleada", "Aseo", "Reparaciones", "Impuestos", "Otros"],
            ingreso: ["Arriendo", "Reembolso", "Otros"] },
    carro: { egreso: ["Combustible", "Mantenimiento", "SOAT", "Tecnomecánica", "Seguro", "Impuestos", "Parqueadero", "Lavado", "Multas", "Otros"],
             ingreso: ["Arriendo del carro", "Otros"] },
    maquina: { egreso: ["Combustible", "Operario", "Repuestos", "Mantenimiento", "Transporte de la máquina", "Seguro", "Impuestos", "Otros"],
               ingreso: ["Trabajo por horas", "Trabajo por días", "Contrato", "Otros"] },
    obra: { egreso: ["Materiales", "Mano de obra", "Maestro de obra", "Planos y licencias", "Transporte", "Herramientas", "Acabados", "Servicios", "Otros"],
            ingreso: ["Aporte", "Venta", "Arriendo", "Otros"] },
    otro: { egreso: ["Otros"], ingreso: ["Otros"] }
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
  function pintar(x) { vista.innerHTML = escapar(x); }
  function $(sel) { return vista.querySelector(sel); }
  var marcado = new Html("selected");
  function opciones(lista, elegido) {
    return lista.map(function (o) { return h`<option value="${o[0]}" ${o[0] === elegido ? marcado : ""}>${o[1]}</option>`; });
  }

  var reloj;
  function avisar(texto, error) {
    var a = document.getElementById("aviso");
    a.textContent = texto;
    a.className = error ? "visible error" : "visible";
    clearTimeout(reloj);
    reloj = setTimeout(function () { a.className = ""; }, 3500);
  }
  function mensajeDe(err) {
    return L.clasificarError(err) === "reintentar" ? "No hay conexión. Para guardar se necesita internet." : err.message;
  }

  /* ---------- Datos ---------- */
  function area(id) { return e.areas.find(function (a) { return a.id === id; }); }
  function movsDe(id) { return e.movimientos.filter(function (m) { return m.area_id === id; }); }
  function carros(pestana) {
    return e.areas.filter(function (a) {
      if (a.tipo !== "carro") return false;
      return (a.archivado ? "archivado" : a.vendido ? "vendido" : "activo") === pestana;
    });
  }
  async function actualizar() {
    Object.assign(e, await Api.datos());
  }

  /* ---------- Navegación ---------- */
  function ruta() {
    return location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  }
  function mostrar() {
    if (!e.yo) return entrar();
    barra.hidden = false;
    var r = ruta(), nombre = r[0] || "inicio";
    var pantallas = {
      inicio: inicio, area: verArea, carros: listaCarros, editar: editarArea, anotar: anotar, vender: vender,
      prestamos: listaPrestamos, prestamo: verPrestamo, "nuevo-prestamo": nuevoPrestamo, abono: abonar, mas: mas
    };
    (pantallas[nombre] || inicio)(r[1], r[2]);
    var seccion = { carros: "carros", prestamos: "prestamos", prestamo: "prestamos", "nuevo-prestamo": "prestamos", abono: "prestamos", mas: "mas", anotar: "anotar" }[nombre]
      || (nombre === "area" && area(r[1]) && area(r[1]).tipo === "carro" ? "carros" : "inicio");
    barra.querySelectorAll("a").forEach(function (a) { a.classList.toggle("activo", a.dataset.seccion === seccion); });
  }
  function ir(hash) {
    if (location.hash === hash) mostrar(); else location.hash = hash;
  }
  window.addEventListener("hashchange", function () { mostrar(); window.scrollTo(0, 0); });

  function cabecera(titulo, volver) {
    return h`<header class="cabecera">${volver ? h`<a class="volver" href="${volver}" aria-label="Volver">‹</a>` : ""}<h1>${titulo}</h1></header>`;
  }
  function columnas(lista) {
    return h`<div class="columnas">${lista.map(function (c) { return h`<div><small>${c[0]}</small><b class="${c[2] || ""}">${c[1]}</b></div>`; })}</div>`;
  }

  /* ---------- Entrar ---------- */
  function entrar(mensaje) {
    barra.hidden = true;
    pintar(h`<div class="entrar">
      <img src="icono-192.png" alt="" width="84" height="84">
      <h1>Mi contabilidad</h1>
      <form id="f">
        <label>Correo<input name="correo" type="email" autocomplete="username" required></label>
        <label>Contraseña<input name="clave" type="password" autocomplete="current-password" required></label>
        <p class="error-texto" role="alert">${mensaje || ""}</p>
        <button class="boton primario">Entrar</button>
      </form></div>`);
    $("#f").addEventListener("submit", async function (ev) {
      ev.preventDefault();
      var f = ev.target, boton = f.querySelector("button"), error = f.querySelector(".error-texto");
      boton.disabled = true; error.textContent = "";
      try {
        var id = await Api.entrar(f.correo.value.trim(), f.clave.value);
        await abrir(id);
      } catch (err) {
        error.textContent = /invalid login/i.test(err.message) ? "Correo o contraseña incorrectos." : mensajeDe(err);
        boton.disabled = false;
      }
    });
  }

  /* Si la persona no es de la contabilidad familiar, va a la app principal. */
  async function abrir(id) {
    var ficha = await Api.miFicha(id);
    if (!ficha) { location.replace("../"); return; }
    await actualizar();
    e.yo = ficha;
    ir(location.hash || "#inicio");
  }

  /* ---------- Inicio ---------- */
  function tarjetaArea(a) {
    var movs = movsDe(a.id), t = F.totales(movs), mes = L.hoy().slice(0, 7);
    var delMes = F.totales(movs.filter(function (m) { return m.fecha.slice(0, 7) === mes; }));
    var cols = a.tipo === "casa" ? [["Gastos este mes", L.pesos(delMes.egresos), "egreso"], ["Gastos en total", L.pesos(t.egresos)]]
      : a.tipo === "obra" ? [["Invertido", L.pesos(t.egresos), "egreso"], ["Este mes", L.pesos(delMes.egresos)]]
      : [["Ingresos", L.pesos(t.ingresos), "ingreso"], ["Gastos", L.pesos(t.egresos), "egreso"],
         ["Ha dejado", L.pesos(t.ingresos - t.egresos), t.ingresos - t.egresos < 0 ? "egreso" : ""]];
    return h`<a class="asiento" href="#area/${a.id}">
      <strong><span aria-hidden="true">${TIPOS[a.tipo].icono}</span> ${a.nombre}</strong>${columnas(cols)}</a>`;
  }
  function inicio() {
    var otras = e.areas.filter(function (a) { return a.tipo !== "carro" && !a.archivado; });
    var activos = carros("activo");
    var invertido = activos.reduce(function (s, a) { return s + F.resumenCarro(a, movsDe(a.id)).costo; }, 0);
    var p = F.resumenPrestamos(e.prestamos, e.abonos, L.hoy());
    pintar(h`
      ${cabecera("Hola, " + e.yo.nombre)}
      <div class="acciones">
        <a class="boton egreso" href="#anotar/egreso">− Gasto</a>
        <a class="boton ingreso" href="#anotar/ingreso">+ Ingreso</a>
      </div>
      <section><h2>Mis cosas</h2>
        ${otras.map(tarjetaArea)}
        <a class="asiento" href="#carros"><strong><span aria-hidden="true">▭</span> Mis carros</strong>
          ${columnas([["Carros", String(activos.length)], ["Invertido", L.pesos(invertido)]])}</a>
        <a class="asiento" href="#prestamos"><strong><span aria-hidden="true">$</span> Préstamos</strong>
          ${columnas([["Me deben", L.pesos(p.me_deben), "ingreso"], ["Debo", L.pesos(p.debo), "egreso"]])}</a>
      </section>
      <a class="boton neutro" href="#editar/obra">+ Agregar obra, máquina u otra cuenta</a>`);
  }

  /* ---------- Una casa, carro, máquina u obra ---------- */
  function filaMovimiento(m) {
    var detalle = [L.fechaCorta(m.fecha), m.categoria, m.cliente, m.cantidad ? Number(m.cantidad) + " " + m.unidad : ""].filter(Boolean).join(" · ");
    return h`<div class="fila ${m.anulado ? "anulado" : ""}">
      <div class="fila-texto"><strong>${m.concepto}</strong><small>${detalle}${m.anulado ? " · ANULADO: " + m.motivo_anulacion : ""}</small>
        ${m.anulado ? "" : h`<button type="button" class="enlace" data-anular="fam_movimientos" data-id="${m.id}">Anular</button>`}</div>
      <div class="valor ${m.tipo}">${m.tipo === "ingreso" ? "+" : "−"} ${L.pesos(Number(m.valor))}</div></div>`;
  }
  function verArea(id) {
    var a = area(id);
    if (!a) return ir("#inicio");
    var todos = movsDe(id);
    var meses = Array.from(new Set(todos.map(function (m) { return m.fecha.slice(0, 7); }))).sort().reverse();
    if (meses.indexOf(e.mes) === -1) e.mes = "";
    var movs = todos.filter(function (m) { return !e.mes || m.fecha.slice(0, 7) === e.mes; });
    var t = F.totales(movs), cab, resumen;
    if (a.tipo === "carro") {
      var c = F.resumenCarro(a, todos);
      cab = h`<div class="saldo-total"><small>${[a.placa, a.marca, a.linea, a.modelo, a.color].filter(Boolean).join(" · ") || "Carro"}</small>
        <b>${L.pesos(c.costo)}</b><small>Costo con gastos${a.vendido ? " · vendido" : ""}${a.archivado ? " · archivado" : ""}</small></div>`;
      resumen = h`<dl class="datos">
        <div><dt>Compra</dt><dd>${c.compra ? L.pesos(c.compra) : "Sin anotar"}</dd></div>
        <div><dt>Gastos</dt><dd>${L.pesos(c.gastos)}</dd></div>
        ${c.ingresos ? h`<div><dt>Ingresos</dt><dd>${L.pesos(c.ingresos)}</dd></div>` : ""}
        ${a.vendido ? h`<div><dt>Venta</dt><dd>${c.venta === null ? "Sin anotar" : L.pesos(c.venta)}</dd></div>` : ""}
        ${c.utilidad !== null ? h`<div class="total ${c.utilidad < 0 ? "egreso" : "ingreso"}"><dt>${c.utilidad < 0 ? "Pérdida" : "Ganancia"}</dt><dd>${L.pesos(c.utilidad)}</dd></div>` : ""}
      </dl>`;
    } else if (a.tipo === "maquina") {
      var tiempo = F.tiempoTrabajado(movs);
      cab = h`<div class="saldo-total"><small>Ha dejado${e.mes ? " en el mes" : ""}</small><b class="${t.ingresos - t.egresos < 0 ? "egreso" : "ingreso"}">${L.pesos(t.ingresos - t.egresos)}</b>
        ${tiempo.horas || tiempo.dias ? h`<small>Trabajó ${[tiempo.horas ? tiempo.horas + " horas" : "", tiempo.dias ? tiempo.dias + " días" : ""].filter(Boolean).join(" y ")}</small>` : ""}</div>`;
      resumen = h`<div class="totales"><div><small>Ingresos</small><b class="ingreso">${L.pesos(t.ingresos)}</b></div>
        <div><small>Gastos</small><b class="egreso">${L.pesos(t.egresos)}</b></div></div>`;
    } else {
      cab = h`<div class="saldo-total"><small>${a.tipo === "obra" ? "Invertido" : "Gastos"}${e.mes ? " en el mes" : " en total"}</small><b>${L.pesos(t.egresos)}</b></div>`;
      resumen = t.ingresos ? h`<div class="totales"><div><small>Ingresos</small><b class="ingreso">${L.pesos(t.ingresos)}</b></div>
        <div><small>Gastos</small><b class="egreso">${L.pesos(t.egresos)}</b></div></div>` : "";
    }
    var categorias = F.porCategoria(movs, "egreso");
    pintar(h`
      ${cabecera(a.nombre, a.tipo === "carro" ? "#carros" : "#inicio")}
      ${cab}
      <div class="acciones">
        <a class="boton egreso" href="#anotar/egreso/${a.id}">− Gasto</a>
        <a class="boton ingreso" href="#anotar/ingreso/${a.id}">+ Ingreso</a>
      </div>
      ${resumen}
      ${a.notas ? h`<p class="tenue">${a.notas}</p>` : ""}
      ${meses.length > 1 ? h`<div class="filtros"><select id="mes" aria-label="Mes"><option value="">Todos los meses</option>
        ${opciones(meses.map(function (m) { return [m, L.fechaCorta(m + "-01").slice(2)]; }), e.mes)}</select></div>` : ""}
      ${categorias.length ? h`<section><h2>En qué se ha gastado</h2><div class="lista">${categorias.map(function (x) {
        return h`<div class="fila"><div class="fila-texto"><strong>${x.categoria}</strong></div><div class="valor egreso">${L.pesos(x.total)}</div></div>`;
      })}</div></section>` : ""}
      <section><h2>Movimientos</h2>
        ${movs.length ? h`<div class="lista">${movs.map(filaMovimiento)}</div>` : h`<p class="vacio">Todavía no hay nada anotado.</p>`}</section>
      <a class="boton neutro" href="#editar/${a.id}">Editar datos</a>
      ${a.tipo === "carro" && !a.vendido ? h`<a class="boton neutro" href="#vender/${a.id}">Marcar como vendido</a>` : ""}
      ${a.tipo === "carro" && a.vendido ? h`<button class="boton neutro" data-estado="no-vendido" data-id="${a.id}">Quitar la venta</button>` : ""}
      <button class="boton neutro" data-estado="${a.archivado ? "desarchivar" : "archivar"}" data-id="${a.id}">${a.archivado ? "Sacar de archivados" : "Archivar"}</button>`);
    var s = $("#mes");
    if (s) s.addEventListener("change", function () { e.mes = s.value; verArea(id); });
  }

  /* ---------- Carros ---------- */
  function listaCarros() {
    var lista = carros(e.pestanaCarros);
    var pestana = function (k, texto) {
      return h`<button type="button" role="tab" data-pestana-carros="${k}" aria-selected="${e.pestanaCarros === k}">${texto} (${carros(k).length})</button>`;
    };
    pintar(h`
      ${cabecera("Mis carros", "#inicio")}
      <a class="boton primario" href="#editar/carro">+ Agregar carro</a>
      <div class="pestanas" role="tablist">${pestana("activo", "Los tengo")}${pestana("vendido", "Vendidos")}${pestana("archivado", "Archivados")}</div>
      ${lista.length ? lista.map(function (a) {
        var c = F.resumenCarro(a, movsDe(a.id));
        return h`<a class="asiento" href="#area/${a.id}">
          <div class="asiento-arriba">${a.placa ? h`<span class="placa">${a.placa}</span>` : ""}</div>
          <strong>${a.nombre}</strong><small>${[a.marca, a.linea, a.modelo].filter(Boolean).join(" ")}</small>
          ${columnas(a.vendido
            ? [["Costo", L.pesos(c.costo)], ["Venta", c.venta === null ? "—" : L.pesos(c.venta)], ["Ganancia", c.utilidad === null ? "—" : L.pesos(c.utilidad), c.utilidad < 0 ? "egreso" : "ingreso"]]
            : [["Compra", c.compra ? L.pesos(c.compra) : "—"], ["Gastos", L.pesos(c.gastos)], ["Costo", L.pesos(c.costo)]])}</a>`;
      }) : h`<p class="vacio">No hay carros aquí.</p>`}`);
  }

  /* ---------- Crear o editar ---------- */
  function editarArea(clave) {
    var nueva = !!TIPOS[clave];
    var a = nueva ? { tipo: clave } : area(clave);
    if (!a) return ir("#inicio");
    var carro = a.tipo === "carro";
    var campo = function (nombre, texto, valor, extra) {
      return h`<label>${texto}<input name="${nombre}" autocomplete="off" value="${valor || ""}" ${new Html(extra || "")}></label>`;
    };
    pintar(h`${cabecera(nueva ? (carro ? "Nuevo carro" : "Nueva cuenta") : "Editar datos", nueva ? (carro ? "#carros" : "#inicio") : "#area/" + a.id)}
      <form id="f" novalidate>
        ${nueva && !carro ? h`<label>Qué es<select name="tipo">${opciones([["obra", "Una obra"], ["maquina", "Una máquina"], ["casa", "Una casa"], ["otro", "Otra cosa"]], a.tipo)}</select></label>` : ""}
        ${campo("nombre", "Nombre", a.nombre, 'maxlength="60" placeholder="' + (carro ? "El carro blanco" : "Nombre de la obra o máquina") + '"')}
        ${carro ? [
          campo("placa", "Placa", a.placa, 'maxlength="8" autocapitalize="characters" class="mayus"'),
          campo("marca", "Marca", a.marca, 'maxlength="40"'),
          campo("linea", "Línea o referencia", a.linea, 'maxlength="60"'),
          campo("modelo", "Modelo (año)", a.modelo, 'maxlength="4" inputmode="numeric"'),
          campo("color", "Color", a.color, 'maxlength="30"')
        ] : ""}
        ${carro || a.tipo === "maquina" ? [
          campo("compra", "Cuánto costó", a.valor_compra ? L.miles(Number(a.valor_compra)) : "", 'inputmode="numeric" data-dinero'),
          campo("fecha", "Fecha de compra", a.fecha_compra, 'type="date"')
        ] : ""}
        ${campo("notas", "Notas (opcional)", a.notas, 'maxlength="500"')}
        <p class="error-texto" role="alert"></p>
        <button class="boton primario">Guardar</button>
      </form>`);
    var f = $("#f");
    conDinero(f);
    f.addEventListener("submit", async function (ev) {
      ev.preventDefault();
      var error = f.querySelector(".error-texto"), boton = f.querySelector(".boton.primario");
      var valor = function (n) { return f[n] && f[n].value.trim() ? f[n].value.trim() : null; };
      var datos = { nombre: valor("nombre"), notas: valor("notas") };
      if (nueva) datos.tipo = f.tipo && f.tipo.value ? f.tipo.value : a.tipo;
      if (carro) {
        datos.placa = valor("placa") ? L.normalizarPlaca(valor("placa")) : null;
        datos.marca = valor("marca"); datos.linea = valor("linea"); datos.color = valor("color");
        datos.modelo = valor("modelo") ? Number(valor("modelo")) : null;
        if (datos.modelo !== null && !(datos.modelo >= 1950 && datos.modelo <= 2100)) return void (error.textContent = "Escriba el modelo como año, por ejemplo 2018.");
        if (!datos.nombre) datos.nombre = [datos.marca, datos.linea].filter(Boolean).join(" ") || datos.placa;
      }
      if (f.compra) { datos.valor_compra = L.leerValor(f.compra.value) || null; datos.fecha_compra = valor("fecha"); }
      if (!datos.nombre) return void (error.textContent = "Escriba un nombre.");
      boton.disabled = true; error.textContent = "";
      try {
        var id = await Api.guardarArea(nueva ? null : a.id, datos);
        await actualizar();
        avisar("Guardado.");
        ir("#area/" + id);
      } catch (err) { error.textContent = mensajeDe(err); boton.disabled = false; }
    });
  }

  function conDinero(f, despues) {
    f.querySelectorAll("[data-dinero]").forEach(function (i) {
      i.addEventListener("input", function () {
        var n = L.leerValor(i.value);
        i.value = n ? L.miles(n) : "";
        if (despues) despues();
      });
    });
  }

  function vender(id) {
    var a = area(id);
    if (!a) return ir("#carros");
    pintar(h`${cabecera("Marcar como vendido", "#area/" + id)}
      <form id="f" novalidate>
        <label>Precio de venta<input name="venta" class="grande" inputmode="numeric" autocomplete="off" placeholder="$ 0" data-dinero></label>
        <label>Fecha de venta<input name="fecha" type="date" value="${L.hoy()}"></label>
        <p class="error-texto" role="alert"></p>
        <button class="boton primario">Marcar como vendido</button>
      </form>`);
    var f = $("#f");
    conDinero(f);
    f.addEventListener("submit", async function (ev) {
      ev.preventDefault();
      try {
        await Api.guardarArea(id, { vendido: true, valor_venta: L.leerValor(f.venta.value) || null, fecha_venta: f.fecha.value || null });
        await actualizar();
        avisar("Carro marcado como vendido.");
        ir("#area/" + id);
      } catch (err) { f.querySelector(".error-texto").textContent = mensajeDe(err); }
    });
  }

  /* ---------- Anotar un gasto o ingreso ---------- */
  function anotar(tipo, areaId) {
    tipo = tipo === "ingreso" ? "ingreso" : "egreso";
    var usables = e.areas.filter(function (a) { return !a.archivado || a.id === areaId; });
    if (!usables.length) {
      return pintar(h`${cabecera("Anotar", "#inicio")}<p class="vacio">Primero agregue una casa, un carro, una máquina o una obra.</p>
        <a class="boton primario" href="#editar/obra">Agregar</a><a class="boton neutro" href="#editar/carro">Agregar un carro</a>`);
    }
    var volver = areaId ? "#area/" + areaId : "#inicio";
    pintar(h`${cabecera("Anotar", volver)}
      <form id="f" novalidate>
        <div class="selector" role="radiogroup" aria-label="Tipo">
          ${[["egreso", "Gasto"], ["ingreso", "Ingreso"]].map(function (t) {
            return h`<label class="${t[0]}"><input type="radio" name="tipo" value="${t[0]}" ${tipo === t[0] ? new Html("checked") : ""}><span>${t[1]}</span></label>`;
          })}</div>
        <label>De qué<select name="area"><option value="">Elija…</option>
          ${opciones(usables.map(function (a) { return [a.id, a.nombre + (a.tipo === "carro" && a.placa ? " (" + a.placa + ")" : "")]; }), areaId)}</select></label>
        <label>Valor<input name="valor" class="grande" inputmode="numeric" autocomplete="off" placeholder="$ 0" data-dinero></label>
        <label>Categoría<input name="categoria" list="categorias" maxlength="60" autocomplete="off"></label>
        <datalist id="categorias"></datalist>
        <div class="sugerencias" id="sugerencias"></div>
        <label>Concepto<input name="concepto" maxlength="300" autocomplete="off" placeholder="Qué fue"></label>
        <div id="trabajo">
          <label>Cliente (opcional)<input name="cliente" maxlength="80" autocomplete="off"></label>
          <div class="filtros">
            <label>Cuánto tiempo<input name="cantidad" inputmode="decimal" autocomplete="off" placeholder="8"></label>
            <label>Medido en<select name="unidad">${opciones([["horas", "Horas"], ["días", "Días"]], "horas")}</select></label>
          </div>
        </div>
        <label>Fecha<input name="fecha" type="date" value="${L.hoy()}"></label>
        <p class="error-texto" role="alert"></p>
        <button class="boton primario">Guardar</button>
      </form>`);
    var f = $("#f");
    conDinero(f);
    var elTipo = function () { return f.querySelector("[name=tipo]:checked").value; };
    function ajustar() {
      var a = area(f.area.value), lista = CATEGORIAS[a ? a.tipo : "otro"][elTipo()];
      $("#sugerencias").innerHTML = escapar(lista.map(function (c) { return h`<button type="button">${c}</button>`; }));
      $("#categorias").innerHTML = escapar(lista.map(function (c) { return h`<option value="${c}"></option>`; }));
      $("#trabajo").hidden = !(a && a.tipo === "maquina" && elTipo() === "ingreso");
    }
    f.area.addEventListener("change", ajustar);
    f.querySelectorAll("[name=tipo]").forEach(function (r) { r.addEventListener("change", ajustar); });
    $("#sugerencias").addEventListener("click", function (ev) {
      if (ev.target.tagName === "BUTTON") f.categoria.value = ev.target.textContent;
    });
    ajustar();
    f.addEventListener("submit", async function (ev) {
      ev.preventDefault();
      var error = f.querySelector(".error-texto"), boton = f.querySelector(".boton.primario");
      var valor = L.leerValor(f.valor.value), categoria = f.categoria.value.trim();
      if (!f.area.value) return void (error.textContent = "Elija de qué es.");
      if (!(valor > 0)) return void (error.textContent = "Escriba el valor.");
      var concepto = f.concepto.value.trim() || categoria;
      if (!concepto) return void (error.textContent = "Escriba qué fue o elija una categoría.");
      if (!f.fecha.value) return void (error.textContent = "Elija la fecha.");
      var mov = { area_id: f.area.value, tipo: elTipo(), valor: valor, fecha: f.fecha.value, concepto: concepto, categoria: categoria || null };
      if (!$("#trabajo").hidden) {
        var cantidad = Number(f.cantidad.value.replace(",", "."));
        if (f.cantidad.value.trim() && !(cantidad > 0)) return void (error.textContent = "El tiempo debe ser un número.");
        mov.cliente = f.cliente.value.trim() || null;
        if (cantidad > 0) { mov.cantidad = cantidad; mov.unidad = f.unidad.value; }
      }
      boton.disabled = true; error.textContent = "";
      try {
        await Api.crear("fam_movimientos", mov);
        await actualizar();
        avisar("Guardado.");
        ir("#area/" + mov.area_id);
      } catch (err) { error.textContent = mensajeDe(err); boton.disabled = false; }
    });
  }

  /* ---------- Préstamos ---------- */
  function listaPrestamos() {
    var d = e.pestanaPrestamos, hoy = L.hoy();
    var lista = e.prestamos.filter(function (p) { return p.direccion === d && !p.anulado; })
      .map(function (p) { return { p: p, s: F.estadoPrestamo(p, e.abonos, hoy) }; })
      .sort(function (a, b) { return a.s.pagado - b.s.pagado || b.s.total - a.s.total; });
    var r = F.resumenPrestamos(e.prestamos, e.abonos, hoy);
    pintar(h`
      ${cabecera("Préstamos", "#inicio")}
      <div class="pestanas dos" role="tablist">
        <button type="button" role="tab" data-pestana-prestamos="me_deben" aria-selected="${d === "me_deben"}">Me deben</button>
        <button type="button" role="tab" data-pestana-prestamos="debo" aria-selected="${d === "debo"}">Yo debo</button>
      </div>
      <div class="saldo-total"><small>${d === "me_deben" ? "Me deben (con intereses pendientes)" : "Debo (con intereses pendientes)"}</small><b>${L.pesos(r[d])}</b></div>
      <a class="boton primario" href="#nuevo-prestamo/${d}">+ Nuevo préstamo</a>
      ${lista.length ? lista.map(function (x) {
        return h`<a class="asiento" href="#prestamo/${x.p.id}">
          <strong>${x.p.persona}</strong>
          <small>${L.pesos(Number(x.p.capital))} el ${L.fechaCorta(x.p.fecha)} · ${Number(x.p.interes_mensual) ? Number(x.p.interes_mensual) + "% mensual" : "sin interés"}</small>
          ${x.s.pagado ? h`<span class="etiquetas"><span class="marca gris">Pagado</span></span>` : ""}
          ${columnas([["Capital", L.pesos(x.s.saldo)], ["Interés pendiente", L.pesos(x.s.interesPendiente)], ["Total", L.pesos(x.s.total)]])}</a>`;
      }) : h`<p class="vacio">No hay préstamos aquí.</p>`}`);
  }

  function verPrestamo(id) {
    var p = e.prestamos.find(function (x) { return x.id === id; });
    if (!p) return ir("#prestamos");
    var s = F.estadoPrestamo(p, e.abonos, L.hoy());
    var abonos = e.abonos.filter(function (a) { return a.prestamo_id === id; });
    var dato = function (k, v) { return h`<div><dt>${k}</dt><dd>${v}</dd></div>`; };
    pintar(h`
      ${cabecera(p.persona, "#prestamos")}
      <div class="saldo-total"><small>${p.anulado ? "Anulado" : s.pagado ? "Pagado" : p.direccion === "me_deben" ? "Me debe" : "Le debo"}</small>
        <b>${L.pesos(p.anulado ? 0 : s.total)}</b></div>
      ${!p.anulado && !s.pagado ? h`<a class="boton primario" href="#abono/${id}">+ Registrar abono</a>` : ""}
      <dl class="datos">
        ${dato("Prestado", L.pesos(Number(p.capital)) + " · " + L.fechaCorta(p.fecha))}
        ${dato("Interés", Number(p.interes_mensual) ? Number(p.interes_mensual) + "% mensual" : "Sin interés")}
        ${dato("Capital que falta", L.pesos(s.saldo))}
        ${Number(p.interes_mensual) ? [dato("Interés de cada mes", L.pesos(s.cuotaMensual)),
          dato("Interés pendiente", L.pesos(s.interesPendiente) + (s.interesAdelantado ? " (adelantado " + L.pesos(s.interesAdelantado) + ")" : "")),
          dato("Interés pagado", L.pesos(s.interesPagado)),
          s.proximoCorte ? dato("Próximo interés", L.fechaCorta(s.proximoCorte)) : ""] : ""}
      </dl>
      ${p.notas ? h`<p class="tenue">${p.notas}</p>` : ""}
      <section><h2>Abonos</h2>
        ${abonos.length ? h`<div class="lista">${abonos.map(function (a) {
          var partes = [Number(a.capital) ? "capital " + L.pesos(Number(a.capital)) : "", Number(a.interes) ? "interés " + L.pesos(Number(a.interes)) : ""].filter(Boolean).join(" · ");
          return h`<div class="fila ${a.anulado ? "anulado" : ""}">
            <div class="fila-texto"><strong>${L.fechaCorta(a.fecha)}</strong><small>${partes}${a.nota ? " · " + a.nota : ""}${a.anulado ? " · ANULADO: " + a.motivo_anulacion : ""}</small>
              ${a.anulado ? "" : h`<button type="button" class="enlace" data-anular="fam_abonos" data-id="${a.id}">Anular</button>`}</div>
            <div class="valor">${L.pesos(Number(a.capital) + Number(a.interes))}</div></div>`;
        })}</div>` : h`<p class="vacio">Todavía no hay abonos.</p>`}</section>
      ${p.anulado ? h`<p class="tenue">Anulado: ${p.motivo_anulacion}</p>` : h`<button class="boton peligro" data-anular="fam_prestamos" data-id="${id}">Anular este préstamo</button>`}`);
  }

  function nuevoPrestamo(direccion) {
    pintar(h`${cabecera("Nuevo préstamo", "#prestamos")}
      <form id="f" novalidate>
        <label>Tipo<select name="direccion">${opciones([["me_deben", "Yo presté (me deben)"], ["debo", "Me prestaron (yo debo)"]], direccion || "me_deben")}</select></label>
        <label>Persona o banco<input name="persona" maxlength="80" autocomplete="off"></label>
        <label>Cuánto<input name="capital" class="grande" inputmode="numeric" autocomplete="off" placeholder="$ 0" data-dinero></label>
        <label>Interés mensual (%)<input name="interes" inputmode="decimal" autocomplete="off" placeholder="0"></label>
        <p class="tenue" id="cuota"></p>
        <label>Fecha del préstamo<input name="fecha" type="date" value="${L.hoy()}"></label>
        <label>Notas (opcional)<input name="notas" maxlength="500" autocomplete="off"></label>
        <p class="error-texto" role="alert"></p>
        <button class="boton primario">Guardar préstamo</button>
      </form>`);
    var f = $("#f");
    var tasa = function () { return Number(f.interes.value.replace(",", ".") || 0); };
    var cuota = function () {
      var c = L.leerValor(f.capital.value), t = tasa();
      $("#cuota").textContent = c && t > 0 ? "Interés de cada mes: " + L.pesos(Math.round(c * t / 100)) : "Deje 0 si no cobra interés.";
    };
    conDinero(f, cuota);
    f.interes.addEventListener("input", cuota);
    cuota();
    f.addEventListener("submit", async function (ev) {
      ev.preventDefault();
      var error = f.querySelector(".error-texto"), boton = f.querySelector(".boton.primario");
      var capital = L.leerValor(f.capital.value), t = tasa();
      if (!f.persona.value.trim()) return void (error.textContent = "Escriba la persona o el banco.");
      if (!(capital > 0)) return void (error.textContent = "Escriba cuánto fue.");
      if (!(t >= 0 && t <= 100)) return void (error.textContent = "El interés debe ser un número entre 0 y 100.");
      if (!f.fecha.value) return void (error.textContent = "Elija la fecha.");
      boton.disabled = true; error.textContent = "";
      try {
        var id = await Api.crear("fam_prestamos", { direccion: f.direccion.value, persona: f.persona.value.trim(), capital: capital,
          interes_mensual: t, fecha: f.fecha.value, notas: f.notas.value.trim() || null });
        await actualizar();
        e.pestanaPrestamos = f.direccion.value;
        avisar("Préstamo guardado.");
        ir("#prestamo/" + id);
      } catch (err) { error.textContent = mensajeDe(err); boton.disabled = false; }
    });
  }

  function abonar(id) {
    var p = e.prestamos.find(function (x) { return x.id === id; });
    if (!p) return ir("#prestamos");
    var s = F.estadoPrestamo(p, e.abonos, L.hoy());
    pintar(h`${cabecera("Abono · " + p.persona, "#prestamo/" + id)}
      <p class="tenue">Falta de capital ${L.pesos(s.saldo)}${Number(p.interes_mensual) ? " · interés pendiente " + L.pesos(s.interesPendiente) : ""}</p>
      <form id="f" novalidate>
        ${Number(p.interes_mensual) ? h`<label>Pago de interés<input name="interes" class="grande" inputmode="numeric" autocomplete="off" placeholder="$ 0"
          value="${s.interesPendiente ? L.miles(s.interesPendiente) : ""}" data-dinero></label>` : ""}
        <label>Abono a capital<input name="capital" class="grande" inputmode="numeric" autocomplete="off" placeholder="$ 0" data-dinero></label>
        <p class="tenue" id="queda"></p>
        <label>Fecha<input name="fecha" type="date" value="${L.hoy()}"></label>
        <label>Nota (opcional)<input name="nota" maxlength="300" autocomplete="off"></label>
        <p class="error-texto" role="alert"></p>
        <button class="boton primario">Guardar abono</button>
      </form>`);
    var f = $("#f");
    var queda = function () { $("#queda").textContent = "Quedará faltando de capital: " + L.pesos(s.saldo - L.leerValor(f.capital.value)); };
    conDinero(f, queda);
    queda();
    f.addEventListener("submit", async function (ev) {
      ev.preventDefault();
      var error = f.querySelector(".error-texto"), boton = f.querySelector(".boton.primario");
      var capital = L.leerValor(f.capital.value), interes = f.interes ? L.leerValor(f.interes.value) : 0;
      if (!(capital + interes > 0)) return void (error.textContent = "Escriba cuánto se abonó.");
      if (capital > s.saldo) return void (error.textContent = "El abono a capital es mayor que lo que falta.");
      if (!f.fecha.value) return void (error.textContent = "Elija la fecha.");
      boton.disabled = true; error.textContent = "";
      try {
        await Api.crear("fam_abonos", { prestamo_id: id, fecha: f.fecha.value, capital: capital, interes: interes, nota: f.nota.value.trim() || null });
        await actualizar();
        avisar("Abono guardado.");
        ir("#prestamo/" + id);
      } catch (err) { error.textContent = mensajeDe(err); boton.disabled = false; }
    });
  }

  /* ---------- Más ---------- */
  function mas() {
    var instalada = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone;
    pintar(h`${cabecera("Más")}
      <p class="tenue">${e.yo.nombre}</p>
      <button class="boton neutro" data-accion="excel">Descargar todo en Excel</button>
      <button class="boton neutro" data-accion="actualizar">Actualizar ahora</button>
      <a class="boton neutro" href="#editar/obra">+ Agregar obra, máquina u otra cuenta</a>
      ${instalada ? "" : h`<div class="nota"><strong>Instalar en el celular</strong>
        <p><b>iPhone:</b> en Safari, botón Compartir → “Agregar a inicio”.</p>
        <p><b>Android:</b> en Chrome, menú ⋮ → “Instalar app” o “Agregar a pantalla principal”.</p></div>`}
      <button class="boton peligro" data-accion="salir">Cerrar sesión</button>`);
  }

  async function excel() {
    var T = function (v, s) { return { t: "s", v: v, s: s || 39 }; };
    var N = function (v, s) { return { t: "n", v: v, s: s || 17 }; };
    var D = function (iso) { var p = iso.split("-").map(Number); return N((Date.UTC(p[0], p[1] - 1, p[2]) - Date.UTC(1899, 11, 30)) / 86400000, 29); };
    var titulos = function (l) { return l.map(function (x) { return T(x, 8); }); };
    var usados = new Set(["resumen", "préstamos"]);
    var nombreHoja = function (n) {
      var base = n.replace(/[\[\]:*?\/\\']/g, " ").slice(0, 28).trim() || "Hoja", nombre = base;
      for (var i = 2; usados.has(nombre.toLowerCase()); i++) nombre = base + " " + i;
      usados.add(nombre.toLowerCase());
      return nombre;
    };
    var resumen = [titulos(["Cuenta:", "Tipo:", "Ingresos:", "Gastos:", "Compra:"])];
    var hojas = [];
    e.areas.forEach(function (a) {
      var movs = movsDe(a.id).filter(function (m) { return !m.anulado; }), t = F.totales(movs);
      resumen.push([T(a.nombre), T(TIPOS[a.tipo].nombre), N(t.ingresos), N(t.egresos), a.valor_compra ? N(Number(a.valor_compra)) : T("")]);
      if (!movs.length) return;
      var filas = [titulos(["Fecha:", "Categoría:", "Concepto:", "Cliente:", "Tiempo:", "Ingreso:", "Gasto:"])];
      movs.slice().reverse().forEach(function (m) {
        filas.push([D(m.fecha), T(m.categoria || ""), T(m.concepto), T(m.cliente || ""), T(m.cantidad ? Number(m.cantidad) + " " + m.unidad : ""),
          m.tipo === "ingreso" ? N(Number(m.valor)) : T(""), m.tipo === "egreso" ? N(Number(m.valor)) : T("")]);
      });
      hojas.push({ nombre: nombreHoja(a.nombre), generica: true, filas: filas, anchos: [12, 22, 40, 22, 12, 16, 16] });
    });
    var prestamos = [titulos(["Tipo:", "Persona:", "Fecha:", "Prestado:", "Interés %:", "Capital pagado:", "Interés pagado:", "Capital que falta:", "Interés pendiente:"])];
    e.prestamos.filter(function (p) { return !p.anulado; }).forEach(function (p) {
      var s = F.estadoPrestamo(p, e.abonos, L.hoy());
      prestamos.push([T(p.direccion === "me_deben" ? "Me deben" : "Debo"), T(p.persona), D(p.fecha), N(Number(p.capital)),
        N(Number(p.interes_mensual), 26), N(s.capitalPagado), N(s.interesPagado), N(s.saldo), N(s.interesPendiente)]);
    });
    var libro = [{ nombre: "Resumen", generica: true, filas: resumen, anchos: [30, 12, 16, 16, 16] }].concat(hojas,
      [{ nombre: "Préstamos", generica: true, filas: prestamos, anchos: [12, 28, 12, 16, 10, 16, 16, 18, 18] }]);
    var nombre = "Mi contabilidad " + L.hoy() + ".xlsx";
    var archivo = new File([Excel.archivo(libro)], nombre, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    if (/iphone|ipad/i.test(navigator.userAgent) && navigator.canShare && navigator.canShare({ files: [archivo] })) {
      try { await navigator.share({ files: [archivo] }); } catch (err) { /* cancelado */ }
      return;
    }
    var enlace = document.createElement("a");
    enlace.href = URL.createObjectURL(archivo);
    enlace.download = nombre;
    enlace.click();
    setTimeout(function () { URL.revokeObjectURL(enlace.href); }, 10000);
  }

  /* ---------- Botones ---------- */
  vista.addEventListener("click", async function (ev) {
    var b = ev.target.closest("button");
    if (!b) return;
    var d = b.dataset;
    try {
      if (d.pestanaCarros) { e.pestanaCarros = d.pestanaCarros; listaCarros(); }
      else if (d.pestanaPrestamos) { e.pestanaPrestamos = d.pestanaPrestamos; listaPrestamos(); }
      else if (d.anular) {
        var motivo = (prompt("¿Por qué se anula?") || "").trim();
        if (!motivo) return;
        await Api.anular(d.anular, d.id, motivo);
        await actualizar();
        avisar("Anulado.");
        mostrar();
      } else if (d.estado) {
        var cambios = d.estado === "archivar" ? { archivado: true } : d.estado === "desarchivar" ? { archivado: false }
          : { vendido: false, valor_venta: null, fecha_venta: null };
        if (d.estado === "archivar" && !confirm("¿Archivar? Deja de salir en la lista; su historial se conserva.")) return;
        if (d.estado === "no-vendido" && !confirm("¿Quitar la venta de este carro?")) return;
        await Api.guardarArea(d.id, cambios);
        await actualizar();
        avisar("Listo.");
        mostrar();
      } else if (d.accion === "excel") await excel();
      else if (d.accion === "actualizar") { await actualizar(); avisar("Actualizado."); mostrar(); }
      else if (d.accion === "salir" && confirm("¿Cerrar sesión?")) {
        e.yo = null; e.areas = []; e.movimientos = []; e.prestamos = []; e.abonos = [];
        await Api.salir();
        location.hash = "";
        entrar();
      }
    } catch (err) { avisar(mensajeDe(err), true); }
  });

  /* Al volver a la app, traer lo nuevo (sin pisar un formulario). */
  document.addEventListener("visibilitychange", async function () {
    if (document.hidden || !e.yo || vista.querySelector("form")) return;
    try { await actualizar(); mostrar(); } catch (err) { /* sin señal */ }
  });

  (async function arrancar() {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("../sw.js").catch(function () {});
    try {
      var id = await Api.usuarioActual();
      if (!id) return entrar();
      await abrir(id);
    } catch (err) {
      pintar(h`<p class="vacio">${mensajeDe(err)}</p><button class="boton primario" id="otra">Reintentar</button>`);
      $("#otra").addEventListener("click", function () { location.reload(); });
    }
  })();
})();
