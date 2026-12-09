/* Pantallas del administrador: carros (costo real y utilidad), gastos por
   carro y rubros. Las instala app.js pasándole sus herramientas. */
(function (g) {
  "use strict";

  var MARCAS = ["Audi", "BMW", "Chery", "Chevrolet", "Citroën", "Fiat", "Ford", "Honda", "Hyundai", "Jeep", "Kia",
                "Mazda", "Mercedes-Benz", "Mini", "Mitsubishi", "Nissan", "Peugeot", "Renault", "Subaru", "Suzuki",
                "Toyota", "Volkswagen", "Volvo"];

  g.Carros = {
    instalar: function (ctx) {
      var L = ctx.L, h = ctx.h, Html = ctx.Html, e = ctx.estado, $ = ctx.$;
      e.carros = { estado: "activo", q: "", sel: null };
      e.filtroRubros = { mes: "", caja: "" };

      /* ---------- Utilidades ---------- */
      function titulo(v) {
        return [v.marca, v.linea, v.modelo].filter(Boolean).join(" ") || "Faltan los datos del carro";
      }
      function subidos() { return L.visibles(e.movimientos); }
      function costos() { return L.costosPorPlaca(e.vehiculos, e.finanzas, e.gastos, subidos()); }
      function carro(placa) { return e.vehiculos.find(function (v) { return v.placa === placa; }); }
      function dinero(input, despues) {
        input.addEventListener("input", function () {
          var n = L.leerValor(input.value);
          input.value = n ? L.miles(n) : "";
          if (despues) despues();
        });
      }
      function sinTablas() {
        ctx.pintar(h`${ctx.cabecera("Carros")}
          <p class="vacio">Falta ejecutar la actualización 3 en Supabase (carros y rubros).</p>`);
      }
      function volverA(placa) { location.hash = "#carro/" + encodeURIComponent(placa); }
      function soloAdmin() {
        if (e.yo.es_admin) return false;
        location.hash = "#inicio";
        return true;
      }

      /* ---------- Lista de carros ---------- */
      function contenidoCarro(r) {
        var v = r.vehiculo, vendido = v.estado === "vendido";
        var columnas = vendido
          ? [["Costo real", L.pesos(r.costoReal), ""], ["Venta", r.precioVenta === null ? "—" : L.pesos(r.precioVenta), ""],
             ["Utilidad", r.utilidad === null ? "—" : L.pesos(r.utilidad), r.utilidad !== null && r.utilidad < 0 ? "egreso" : "ingreso"]]
          : [["Compra", r.compra ? L.pesos(r.compra) : "—", ""], ["Gastos", L.pesos(r.gastosAdmin + r.gastosCaja), ""],
             ["Costo real", L.pesos(r.costoReal), ""]];
        return h`<div class="asiento-arriba"><span class="placa">${v.placa}</span>
            ${v.archivado && vendido ? h`<span class="marca gris">Vendido</span>` : ""}
            ${!vendido && !v.archivado && !r.compra ? h`<span class="marca">Falta el costo</span>` : ""}</div>
          <strong>${titulo(v)}</strong>
          <small>${r.cantidad} ${r.cantidad === 1 ? "movimiento" : "movimientos"}${r.ultima ? " · último " + L.fechaCorta(r.ultima) : ""}</small>
          <div class="columnas">${columnas.map(function (c) {
            return h`<div><small>${c[0]}</small><b class="${c[2]}">${c[1]}</b></div>`;
          })}</div>`;
      }
      function tarjetaCarro(r) {
        var v = r.vehiculo;
        if (e.carros.sel) {
          var on = e.carros.sel.has(v.placa);
          return h`<button type="button" class="asiento elegible ${on ? "elegido" : ""}" data-carros="elegir" data-placa="${v.placa}"
            aria-pressed="${on}">${contenidoCarro(r)}</button>`;
        }
        return h`<a class="asiento" href="#carro/${v.placa}">${contenidoCarro(r)}</a>`;
      }

      function filasCarros() {
        var q = L.normalizarPlaca(e.carros.q), txt = e.carros.q.trim().toLowerCase();
        return Array.from(costos().values()).filter(function (r) {
          var v = r.vehiculo;
          if (L.pestanaDeCarro(v) !== e.carros.estado) return false;
          if (!txt) return true;
          return (q && v.placa.indexOf(q) !== -1) || titulo(v).toLowerCase().indexOf(txt) !== -1;
        }).sort(function (a, b) { return b.ultima.localeCompare(a.ultima) || a.vehiculo.placa.localeCompare(b.vehiculo.placa); });
      }

      function pintarLista() {
        var filas = filasCarros(), sel = e.carros.sel, archivados = e.carros.estado === "archivado";
        $("#lista-carros").innerHTML = ctx.escapar(filas.length
          ? h`<div class="asientos">${filas.map(tarjetaCarro)}</div>`
          : h`<p class="vacio">${e.carros.q ? "No hay carros con esa búsqueda." :
              e.carros.estado === "activo" ? "No hay carros activos." :
              e.carros.estado === "vendido" ? "Todavía no hay carros vendidos." : "No hay carros archivados."}</p>`);
        $("#acciones-lista").innerHTML = ctx.escapar(!filas.length ? "" : sel
          ? h`<div class="seleccion"><strong>${sel.size} ${sel.size === 1 ? "elegido" : "elegidos"}</strong>
              <button type="button" class="enlace" data-carros="elegir-todos">Elegir todos los de la lista</button>
              <div class="acciones">
                <button type="button" class="boton primario" data-carros="archivar-elegidos" ${sel.size ? "" : new Html("disabled")}>
                  ${archivados ? "Sacar del archivo" : "Archivar"} (${sel.size})</button>
                <button type="button" class="boton neutro" data-carros="cancelar-elegir">Cancelar</button></div></div>`
          : h`<button type="button" class="boton neutro" data-carros="modo-elegir">${archivados ? "Elegir varios para sacar del archivo" : "Elegir varios para archivar"}</button>`);
      }

      function inicio() {
        if (!e.rubros.length && !e.vehiculos.length) return sinTablas();
        var todos = Array.from(costos().values());
        var de = function (p) { return todos.filter(function (r) { return L.pestanaDeCarro(r.vehiculo) === p; }); };
        var activos = de("activo"), vendidos = de("vendido").length, archivados = de("archivado").length;
        var invertido = activos.reduce(function (s, r) { return s + r.costoReal; }, 0);
        var sinCosto = activos.filter(function (r) { return !r.compra; }).length;
        var sinDatos = activos.filter(function (r) { return !r.vehiculo.marca; }).length;
        var pestana = function (clave, texto, n) {
          return h`<button type="button" role="tab" data-carros="pestana" data-estado="${clave}" aria-selected="${e.carros.estado === clave}">${texto} (${n})</button>`;
        };
        ctx.pintar(h`
          ${ctx.cabecera("Hola, " + e.yo.nombre)}
          ${ctx.franjaEstado()}
          <div class="saldo-total"><small>Invertido en los ${activos.length} carros activos (costo real)</small>
            <b>${L.pesos(invertido)}</b></div>
          ${sinCosto || sinDatos ? h`<p class="tenue">${sinDatos ? sinDatos + " sin marca ni modelo. " : ""}${sinCosto ? sinCosto + " sin costo de compra." : ""}</p>` : ""}
          <div class="acciones">
            <a class="boton primario" href="#carro-editar/nuevo">+ Agregar carro</a>
            <a class="boton neutro" href="#gasto/nuevo">+ Gasto a un carro</a>
          </div>
          <div class="pestanas" role="tablist">
            ${pestana("activo", "Activos", activos.length)}${pestana("vendido", "Vendidos", vendidos)}${pestana("archivado", "Archivados", archivados)}
          </div>
          <input id="buscar-carro" type="search" placeholder="Buscar placa, marca o modelo" aria-label="Buscar carro" autocomplete="off" value="${e.carros.q}">
          <div id="acciones-lista"></div>
          <div id="lista-carros"></div>
          <button class="boton neutro" data-carros="excel-activos">Descargar los carros activos en Excel</button>`);
        $("#buscar-carro").addEventListener("input", function (ev) { e.carros.q = ev.target.value; pintarLista(); });
        pintarLista();
      }

      /* ---------- Ficha de un carro ---------- */
      function ficha(placa) {
        var v = carro(placa);
        if (!v) {
          ctx.pintar(h`${ctx.cabecera("Placa " + placa, "#inicio")}
            <p class="vacio">Ese carro no está registrado.</p>
            <a class="boton primario" href="#carro-editar/nuevo">Agregar carro</a>`);
          return;
        }
        var r = costos().get(placa);
        var partidas = L.partidasDeCarro(v, e.gastos, subidos());
        var porRubro = L.gastosPorRubro(partidas);
        var vendido = v.estado === "vendido";
        var fila = function (k, x, clase) { return h`<div class="${clase || ""}"><dt>${k}</dt><dd>${x}</dd></div>`; };
        ctx.pintar(h`
          ${ctx.cabecera("Placa " + placa, "#inicio")}
          ${ctx.franjaEstado()}
          <div class="saldo-total"><small>${titulo(v)}${v.color ? " · " + v.color : ""}</small>
            <b>${L.pesos(r.costoReal)}</b><small>Costo real${vendido ? " · vendido" : " · activo"}${v.archivado ? " · archivado" : ""}</small></div>
          <div class="acciones">
            <a class="boton primario" href="#gasto/${v.placa}">+ Gasto</a>
            <a class="boton neutro" href="#carro-editar/${v.placa}">Editar datos</a>
          </div>
          ${vendido
            ? h`<button class="boton neutro" data-carros="reabrir" data-placa="${v.placa}">Volver a activos</button>`
            : h`<a class="boton neutro" href="#vendido/${v.placa}">Marcar como vendido</a>`}
          ${v.archivado
            ? h`<button class="boton neutro" data-carros="desarchivar" data-ids="${v.id}">Sacar de archivados</button>`
            : h`<button class="boton neutro" data-carros="archivar" data-ids="${v.id}">Archivar este carro</button>`}
          <dl class="datos">
            ${fila("Costo de compra", r.compra ? L.pesos(r.compra) + (r.fin && r.fin.fecha_compra ? " · " + L.fechaCorta(r.fin.fecha_compra) : "") : "Sin anotar")}
            ${fila("Gastos anotados por el administrador", L.pesos(r.gastosAdmin))}
            ${fila("Gastos pagados desde las cajas", L.pesos(r.gastosCaja))}
            ${fila("Costo real", L.pesos(r.costoReal), "total")}
            ${vendido ? fila("Precio de venta", r.precioVenta === null ? "Sin anotar" : L.pesos(r.precioVenta) + (r.fin && r.fin.fecha_venta ? " · " + L.fechaCorta(r.fin.fecha_venta) : "")) : ""}
            ${vendido && r.utilidad !== null ? fila(r.utilidad < 0 ? "Pérdida" : "Utilidad", L.pesos(r.utilidad), "total " + (r.utilidad < 0 ? "egreso" : "ingreso")) : ""}
          </dl>
          ${r.fin && r.fin.notas ? h`<p class="tenue">${r.fin.notas}</p>` : ""}
          ${porRubro.length ? h`<section><h2>Gastos por rubro</h2><div class="lista">
            ${porRubro.map(function (x) {
              return h`<div class="fila"><div class="fila-texto"><strong>${ctx.nombreRubro(x.rubro_id)}</strong></div>
                <div class="valor egreso">${L.pesos(x.total)}</div></div>`;
            })}</div></section>` : ""}
          <section><h2>Movimientos de este carro</h2>
            <p class="tenue">Los ingresos de las cajas con esta placa se muestran pero no se restan del costo.</p>
            ${partidas.length ? h`<div class="lista">${partidas.map(partida)}</div>` : h`<p class="vacio">Todavía no hay gastos ni movimientos.</p>`}
          </section>
          <button class="boton neutro" data-carros="excel-carro" data-placa="${v.placa}">Descargar este carro en Excel</button>`);
      }

      function partida(p) {
        var signo = p.tipo === "ingreso" ? "+" : "−";
        var origen = p.origen === "admin" ? "Admin contable" : ctx.nombreCuenta(p.cuenta_id);
        var cuerpo = h`<div class="fila-texto"><strong>${p.concepto}</strong>
          <small>${L.fechaCorta(p.fecha)} · ${ctx.nombreRubro(p.rubro_id)} · ${origen}${p.anulado ? " · ANULADO: " + (p.motivo || "") : ""}</small>
          ${p.origen === "admin" && !p.anulado
            ? h`<button type="button" class="enlace" data-carros="anular-gasto" data-id="${p.id}">Anular</button>` : ""}</div>
          <div class="valor ${p.tipo}">${signo} ${L.pesos(p.valor)}</div>`;
        return p.origen === "caja"
          ? h`<a class="fila ${p.anulado ? "anulado" : ""}" href="#mov/${p.id}">${cuerpo}</a>`
          : h`<div class="fila ${p.anulado ? "anulado" : ""}">${cuerpo}</div>`;
      }

      /* ---------- Crear o editar un carro ---------- */
      function editar(arg) {
        if (soloAdmin()) return;
        var nuevo = !arg || arg === "nuevo";
        var v = nuevo ? {} : carro(arg);
        if (!nuevo && !v) { location.hash = "#inicio"; return; }
        var fin = (!nuevo && e.finanzas.find(function (x) { return x.vehiculo_id === v.id; })) || {};
        var marcas = Array.from(new Set(MARCAS.concat(e.vehiculos.map(function (x) { return x.marca; }).filter(Boolean)))).sort();
        var historia = !nuevo && L.partidasDeCarro(v, e.gastos, subidos()).length;
        ctx.pintar(h`${ctx.cabecera(nuevo ? "Nuevo carro" : "Datos del carro", nuevo ? "#inicio" : "#carro/" + v.placa)}
          <form id="form-carro" novalidate>
            <label>Placa<input name="placa" class="mayus grande" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false"
              placeholder="ABC123" value="${v.placa || ""}" ${nuevo ? "" : new Html("readonly")}></label>
            <label>Marca<input name="marca" list="marcas" maxlength="40" autocomplete="off" placeholder="Nissan" value="${v.marca || ""}"></label>
            <datalist id="marcas">${marcas.map(function (m) { return h`<option value="${m}"></option>`; })}</datalist>
            <label>Línea o referencia<input name="linea" maxlength="60" autocomplete="off" placeholder="Sentra" value="${v.linea || ""}"></label>
            <label>Modelo (año)<input name="modelo" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="2018" value="${v.modelo || ""}"></label>
            <label>Color<input name="color" maxlength="30" autocomplete="off" value="${v.color || ""}"></label>
            <label>Cuánto costó (compra)<input name="compra" class="grande" inputmode="numeric" autocomplete="off" placeholder="$ 0"
              value="${fin.costo_compra ? L.miles(Number(fin.costo_compra)) : ""}"></label>
            <label>Fecha de compra<input name="fecha" type="date" value="${fin.fecha_compra || ""}"></label>
            <label>Notas (opcional)<input name="notas" maxlength="500" autocomplete="off" value="${fin.notas || ""}"></label>
            <p class="error-texto" role="alert"></p>
            <button class="boton primario">Guardar carro</button>
            ${!nuevo && !historia ? h`<button type="button" class="boton peligro" data-carros="eliminar" data-placa="${v.placa}">Eliminar este carro</button>` : ""}
          </form>`);
        var f = $("#form-carro");
        dinero(f.compra);
        f.placa.addEventListener("input", function () {
          var p = L.normalizarPlaca(f.placa.value);
          if (f.placa.value !== p) f.placa.value = p;
        });
        f.addEventListener("submit", async function (ev) {
          ev.preventDefault();
          var error = f.querySelector(".error-texto"), boton = f.querySelector(".boton.primario");
          var placa = nuevo ? L.normalizarPlaca(f.placa.value) : v.placa;
          var anio = f.modelo.value.trim() ? Number(f.modelo.value) : null;
          if (!/^[A-Z0-9]{5,7}$/.test(placa)) return void (error.textContent = "La placa debe tener entre 5 y 7 letras o números.");
          if (anio !== null && !(anio >= 1950 && anio <= 2100)) return void (error.textContent = "Escriba el modelo como año, por ejemplo 2018.");
          if (nuevo && carro(placa)) { location.hash = "#carro-editar/" + placa; return; }
          boton.disabled = true; error.textContent = "";
          try {
            var datos = { marca: f.marca.value.trim() || null, linea: f.linea.value.trim() || null, modelo: anio, color: f.color.value.trim() || null };
            if (nuevo) datos.placa = placa;
            var id = await ctx.Api.guardarVehiculo(nuevo ? null : v.id, datos);
            await ctx.Api.guardarFinanzas(id, {
              costo_compra: L.leerValor(f.compra.value) || null, fecha_compra: f.fecha.value || null, notas: f.notas.value.trim() || null });
            await ctx.actualizar();
            ctx.avisar("Carro guardado.");
            volverA(placa);
          } catch (err) {
            error.textContent = L.clasificarError(err) === "reintentar" ? "No hay conexión. Guardar un carro necesita internet." : err.message;
            boton.disabled = false;
          }
        });
      }

      /* ---------- Gasto de un carro ---------- */
      function gasto(arg) {
        if (soloAdmin()) return;
        var placa = arg && arg !== "nuevo" ? arg : "";
        var rubros = ctx.rubrosDe("egreso", true);
        ctx.pintar(h`${ctx.cabecera("Gasto de un carro", placa ? "#carro/" + placa : "#inicio")}
          <form id="form-gasto" novalidate>
            <label>Placa del carro<input name="placa" class="mayus grande" list="placas-carros" maxlength="8" autocomplete="off"
              autocapitalize="characters" spellcheck="false" placeholder="ABC123" value="${placa}"></label>
            <datalist id="placas-carros">${e.vehiculos.filter(function (x) { return x.estado === "activo" && !x.archivado; }).map(function (x) {
              return h`<option value="${x.placa}" label="${titulo(x)}"></option>`; })}</datalist>
            <small class="ayuda" id="ayuda-carro"></small>
            <label>Rubro<select name="rubro"><option value="">Elija…</option>${ctx.opciones(rubros.map(function (x) { return [x.id, x.nombre]; }), "")}</select></label>
            <label>Concepto<input name="concepto" maxlength="300" autocomplete="off" placeholder="Pintura de la puerta"></label>
            <label>Valor<input name="valor" class="grande" inputmode="numeric" autocomplete="off" placeholder="$ 0"></label>
            <label>Fecha<input name="fecha" type="date" value="${L.hoy()}"></label>
            <p class="error-texto" role="alert"></p>
            <button class="boton primario">Guardar gasto</button>
          </form>`);
        var f = $("#form-gasto");
        dinero(f.valor);
        var ayuda = function () {
          var p = L.normalizarPlaca(f.placa.value), v = carro(p);
          if (f.placa.value !== p) f.placa.value = p;
          $("#ayuda-carro").textContent = v ? titulo(v) : p.length >= 5 ? "Carro nuevo: se agregará con esta placa." : "";
        };
        f.placa.addEventListener("input", ayuda);
        ayuda();
        f.addEventListener("submit", async function (ev) {
          ev.preventDefault();
          var error = f.querySelector(".error-texto"), boton = f.querySelector(".boton.primario");
          var p = L.normalizarPlaca(f.placa.value), valor = L.leerValor(f.valor.value);
          if (!/^[A-Z0-9]{5,7}$/.test(p)) return void (error.textContent = "Escriba la placa del carro.");
          if (!f.rubro.value && rubros.length) return void (error.textContent = "Elija el rubro.");
          if (!f.concepto.value.trim()) return void (error.textContent = "Escriba el concepto.");
          if (!(valor > 0)) return void (error.textContent = "Escriba el valor.");
          if (!f.fecha.value) return void (error.textContent = "Elija la fecha.");
          boton.disabled = true; error.textContent = "";
          try {
            var v = carro(p);
            var id = v ? v.id : await ctx.Api.guardarVehiculo(null, { placa: p });
            await ctx.Api.crearGasto({ vehiculo_id: id, rubro_id: f.rubro.value || null,
              concepto: f.concepto.value.trim(), valor: valor, fecha: f.fecha.value });
            await ctx.actualizar();
            ctx.avisar("Gasto guardado.");
            volverA(p);
          } catch (err) {
            error.textContent = L.clasificarError(err) === "reintentar" ? "No hay conexión. Los gastos de carros necesitan internet." : err.message;
            boton.disabled = false;
          }
        });
      }

      /* ---------- Venta ---------- */
      function vendido(placa) {
        if (soloAdmin()) return;
        var v = carro(placa);
        if (!v) { location.hash = "#inicio"; return; }
        var r = costos().get(placa);
        ctx.pintar(h`${ctx.cabecera("Marcar como vendido", "#carro/" + placa)}
          <div class="saldo-total"><small>${placa} · ${titulo(v)}</small><b>${L.pesos(r.costoReal)}</b><small>Costo real hasta hoy</small></div>
          <form id="form-venta" novalidate>
            <label>Precio de venta<input name="precio" class="grande" inputmode="numeric" autocomplete="off" placeholder="$ 0"></label>
            <p class="tenue" id="resultado-venta"></p>
            <label>Fecha de venta<input name="fecha" type="date" value="${L.hoy()}"></label>
            <p class="error-texto" role="alert"></p>
            <button class="boton primario">Marcar como vendido</button>
          </form>`);
        var f = $("#form-venta");
        var calcular = function () {
          var precio = L.leerValor(f.precio.value);
          $("#resultado-venta").textContent = precio ? (precio - r.costoReal < 0 ? "Pérdida: " : "Utilidad: ") + L.pesos(precio - r.costoReal) : "Puede dejar el precio vacío si aún no lo sabe.";
        };
        dinero(f.precio, calcular);
        calcular();
        f.addEventListener("submit", async function (ev) {
          ev.preventDefault();
          var error = f.querySelector(".error-texto"), boton = f.querySelector(".boton.primario");
          boton.disabled = true; error.textContent = "";
          try {
            await ctx.Api.guardarFinanzas(v.id, { precio_venta: L.leerValor(f.precio.value) || null, fecha_venta: f.fecha.value || null });
            await ctx.Api.guardarVehiculo(v.id, { estado: "vendido" });
            await ctx.actualizar();
            ctx.avisar("Carro marcado como vendido.");
            volverA(placa);
          } catch (err) {
            error.textContent = L.clasificarError(err) === "reintentar" ? "No hay conexión." : err.message;
            boton.disabled = false;
          }
        });
      }

      /* ---------- Rubros: informe y administración ---------- */
      function informeRubros() {
        if (soloAdmin()) return;
        var fl = e.filtroRubros;
        var filas = ctx.libro(fl.caja).filter(function (x) { return !fl.mes || x.mov.fecha.slice(0, 7) === fl.mes; })
          .map(function (x) { return x.mov; });
        var meses = Array.from(new Set(ctx.movimientosConPendientes().map(function (m) { return m.fecha.slice(0, 7); }))).sort().reverse();
        var bloque = function (tipo, titulo2, clase) {
          var res = L.resumenRubros(filas, tipo), total = res.reduce(function (s, x) { return s + x.total; }, 0);
          return h`<section><div class="titulo-grupo"><h2>${titulo2}</h2><span class="${clase}">${L.pesos(total)}</span></div>
            ${res.length ? h`<div class="lista">${res.map(function (x) {
              var pct = total ? Math.round(x.total * 100 / total) : 0;
              return h`<a class="fila barra-rubro" href="#movimientos" data-carros="ver-rubro" data-tipo="${tipo}" data-rubro="${x.rubro_id || "none"}"
                  style="background-size:${pct}% 100%">
                <div class="fila-texto"><strong>${ctx.nombreRubro(x.rubro_id)}</strong><small>${x.cantidad} mov. · ${pct}%</small></div>
                <div class="valor ${clase}">${L.pesos(x.total)}</div></a>`;
            })}</div>` : h`<p class="vacio">Sin movimientos.</p>`}</section>`;
        };
        ctx.pintar(h`${ctx.cabecera("Rubros")}
          ${ctx.franjaEstado()}
          <div class="filtros">
            <select id="r-mes" aria-label="Mes"><option value="">Todos los meses</option>
              ${ctx.opciones(meses.map(function (m) { return [m, L.fechaCorta(m + "-01").slice(2)]; }), fl.mes)}</select>
            <select id="r-caja" aria-label="Caja">${ctx.opcionesCajas(fl.caja)}</select>
          </div>
          <p class="tenue">Lo que pagaron y recibieron las cajas, por rubro. Toque uno para ver sus movimientos.</p>
          ${bloque("egreso", "Egresos por rubro", "egreso")}
          ${bloque("ingreso", "Ingresos por rubro", "ingreso")}
          <a class="boton neutro" href="#rubros-admin">Administrar los rubros</a>`);
        [["#r-mes", "mes"], ["#r-caja", "caja"]].forEach(function (par) {
          var s = $(par[0]);
          s.addEventListener("change", function () { fl[par[1]] = s.value; informeRubros(); });
        });
      }

      function administrarRubros() {
        if (soloAdmin()) return;
        var grupo = function (tipo, nombre) {
          var lista = e.rubros.filter(function (x) { return x.tipo === tipo; });
          return h`<section><h2>${nombre}</h2><div class="lista">${lista.map(function (x) {
            return h`<div class="fila ${x.activo ? "" : "anulado"}">
              <div class="fila-texto"><strong>${x.nombre}</strong><small>${x.activo ? "Activo" : "Desactivado"}</small></div>
              <div><button type="button" class="enlace" data-carros="rubro-nombre" data-id="${x.id}">Renombrar</button>
                <button type="button" class="enlace" data-carros="rubro-activo" data-id="${x.id}">${x.activo ? "Desactivar" : "Activar"}</button></div></div>`;
          })}</div></section>`;
        };
        ctx.pintar(h`${ctx.cabecera("Rubros", "#mas")}
          <form id="form-rubro" novalidate>
            <label>Nuevo rubro<input name="nombre" maxlength="60" autocomplete="off" placeholder="Extintores, Dotación…"></label>
            <label>Tipo<select name="tipo">${ctx.opciones([["egreso", "Egreso (gasto)"], ["ingreso", "Ingreso"]], "egreso")}</select></label>
            <p class="error-texto" role="alert"></p>
            <button class="boton primario">Agregar rubro</button>
          </form>
          ${grupo("egreso", "Egresos")}${grupo("ingreso", "Ingresos")}
          <p class="tenue">Un rubro desactivado deja de aparecer al anotar, pero los movimientos que ya lo tienen lo conservan.</p>`);
        var f = $("#form-rubro");
        f.addEventListener("submit", async function (ev) {
          ev.preventDefault();
          var error = f.querySelector(".error-texto"), nombre = f.nombre.value.trim();
          if (!nombre) return void (error.textContent = "Escriba el nombre del rubro.");
          try {
            await ctx.Api.guardarRubro(null, { nombre: nombre, tipo: f.tipo.value, orden: 50 });
            await ctx.actualizar();
            ctx.avisar("Rubro agregado.");
            administrarRubros();
          } catch (err) {
            error.textContent = /duplicate|unique/i.test(err.message) ? "Ya existe un rubro con ese nombre." : err.message;
          }
        });
      }

      /* ---------- Botones de estas pantallas ---------- */
      ctx.vista.addEventListener("click", async function (ev) {
        var b = ev.target.closest("[data-carros]");
        if (!b) return;
        var accion = b.dataset.carros;
        try {
          if (accion === "pestana") { e.carros.estado = b.dataset.estado; e.carros.sel = null; inicio(); }
          else if (accion === "modo-elegir") { e.carros.sel = new Set(); pintarLista(); }
          else if (accion === "cancelar-elegir") { e.carros.sel = null; pintarLista(); }
          else if (accion === "elegir") {
            var pl = b.dataset.placa;
            if (e.carros.sel.has(pl)) e.carros.sel.delete(pl); else e.carros.sel.add(pl);
            pintarLista();
          } else if (accion === "elegir-todos") {
            filasCarros().forEach(function (r) { e.carros.sel.add(r.vehiculo.placa); });
            pintarLista();
          } else if (accion === "archivar-elegidos") {
            var volver = e.carros.estado === "archivado";
            var ids = filasCarros().filter(function (r) { return e.carros.sel.has(r.vehiculo.placa); })
              .map(function (r) { return r.vehiculo.id; });
            if (!ids.length) return;
            if (!volver && !confirm("¿Archivar " + ids.length + (ids.length === 1 ? " carro" : " carros") + "? Dejan de aparecer en Activos y Vendidos; su historial se conserva.")) return;
            await ctx.Api.archivarVehiculos(ids, !volver);
            e.carros.sel = null;
            await ctx.actualizar();
            ctx.avisar(volver ? "Listo: volvieron de los archivados." : "Carros archivados.");
          } else if (accion === "archivar" || accion === "desarchivar") {
            await ctx.Api.archivarVehiculos([b.dataset.ids], accion === "archivar");
            await ctx.actualizar();
            ctx.avisar(accion === "archivar" ? "Carro archivado." : "El carro salió de los archivados.");
          }
          else if (accion === "excel-activos") ctx.exportarCarros(null);
          else if (accion === "excel-carro") ctx.exportarCarros(b.dataset.placa);
          else if (accion === "ver-rubro") {
            e.filtro = { mes: e.filtroRubros.mes, caja: e.filtroRubros.caja, rubro: b.dataset.rubro };
            e.limite = 60;
          } else if (accion === "anular-gasto") {
            var motivo = (prompt("¿Por qué se anula este gasto?") || "").trim();
            if (!motivo) return;
            await ctx.Api.anularGasto(b.dataset.id, motivo);
            await ctx.actualizar();
            ctx.avisar("Gasto anulado.");
          } else if (accion === "reabrir") {
            if (!confirm("¿Volver este carro a activos? Se borra el precio de venta anotado.")) return;
            var v = carro(b.dataset.placa);
            await ctx.Api.guardarFinanzas(v.id, { precio_venta: null, fecha_venta: null });
            await ctx.Api.guardarVehiculo(v.id, { estado: "activo" });
            await ctx.actualizar();
            ctx.avisar("El carro volvió a activos.");
          } else if (accion === "eliminar") {
            if (!confirm("¿Eliminar este carro? Solo se puede si no tiene movimientos ni gastos.")) return;
            await ctx.Api.eliminarVehiculo(carro(b.dataset.placa).id);
            await ctx.actualizar();
            ctx.avisar("Carro eliminado.");
            location.hash = "#inicio";
          } else if (accion === "rubro-activo") {
            var rb = e.rubros.find(function (x) { return x.id === b.dataset.id; });
            await ctx.Api.guardarRubro(rb.id, { activo: !rb.activo });
            await ctx.actualizar();
          } else if (accion === "rubro-nombre") {
            var r2 = e.rubros.find(function (x) { return x.id === b.dataset.id; });
            var nombre = (prompt("Nuevo nombre del rubro", r2.nombre) || "").trim();
            if (!nombre || nombre === r2.nombre) return;
            await ctx.Api.guardarRubro(r2.id, { nombre: nombre });
            await ctx.actualizar();
          }
        } catch (err) {
          ctx.avisar(L.clasificarError(err) === "reintentar" ? "No hay conexión."
            : /archivado/i.test(err.message) ? "Falta ejecutar la actualización 4 en Supabase (carros archivados)." : err.message, true);
        }
      });

      return {
        pantallas: {
          carros: inicio, carro: ficha, "carro-editar": editar, gasto: gasto, vendido: vendido,
          rubros: informeRubros, "rubros-admin": administrarRubros
        },
        pintarLista: pintarLista,
        titulo: titulo,
        costos: costos
      };
    }
  };
})(globalThis);
