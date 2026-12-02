/* Reglas de la contabilidad, sin pantalla ni red (se pueden probar solas). */
(function (g) {
  "use strict";

  function normalizarPlaca(texto) {
    return String(texto || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  }

  /* Carro AAA123 o moto AAA12A. Solo para avisar; no bloquea. */
  function placaHabitual(placa) {
    return /^[A-Z]{3}(\d{3}|\d{2}[A-Z])$/.test(placa);
  }

  /* "1.250.000" o "$ 1 250 000" -> 1250000 (pesos sin centavos). */
  function leerValor(texto) {
    var digitos = String(texto || "").replace(/\D/g, "");
    return digitos ? Number(digitos) : 0;
  }

  function miles(n) {
    return String(Math.abs(Math.trunc(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  }

  function pesos(n) {
    if (n === null || n === undefined) return "—";
    return (n < 0 ? "-$ " : "$ ") + miles(n);
  }

  /* Fecha del celular (no UTC: en Colombia de noche UTC ya es mañana). */
  function hoy(d) {
    d = d || new Date();
    var p = function (x) { return String(x).padStart(2, "0"); };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }

  function fechaCorta(iso) {
    var meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
    var p = String(iso || "").split("-");
    if (p.length !== 3) return iso || "";
    return Number(p[2]) + " " + meses[Number(p[1]) - 1] + " " + p[0];
  }

  function validarMovimiento(m) {
    if (["ingreso", "egreso", "traspaso"].indexOf(m.tipo) === -1) return "Elija el tipo de movimiento.";
    if (!(m.valor > 0)) return "Escriba el valor.";
    if (m.valor > 100000000000) return "El valor es demasiado grande.";
    if (!m.cuenta_id) return "Elija la cuenta.";
    if (m.tipo === "traspaso") {
      if (!m.cuenta_destino_id) return "Elija la cuenta que recibe.";
      if (m.cuenta_destino_id === m.cuenta_id) return "La cuenta que recibe debe ser distinta.";
    }
    if (m.placa && !/^[A-Z0-9]{5,7}$/.test(m.placa)) return "La placa debe tener entre 5 y 7 letras o números.";
    if (!String(m.concepto || "").trim()) return "Escriba el concepto.";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(m.fecha || "")) return "Elija la fecha.";
    return null;
  }

  /* Cuánto cambia el saldo de una cuenta por un movimiento. */
  function efecto(mov, cuentaId) {
    if (mov.anulado) return 0;
    if (mov.cuenta_id === cuentaId) return mov.tipo === "ingreso" ? mov.valor : -mov.valor;
    if (mov.cuenta_destino_id === cuentaId) return mov.valor;
    return 0;
  }

  /* Suma a los saldos del servidor lo que todavía está sin subir. */
  function aplicarPendientes(cuentas, pendientes) {
    return cuentas.map(function (c) {
      if (c.saldo === null || c.saldo === undefined) return c;
      var extra = pendientes.reduce(function (s, m) { return s + efecto(m, c.id); }, 0);
      return Object.assign({}, c, { saldo: Number(c.saldo) + extra });
    });
  }

  /* Totales de una lista: los traspasos y lo anulado no cuentan. */
  function totales(movs) {
    return movs.reduce(function (t, m) {
      if (m.anulado) return t;
      if (m.tipo === "ingreso") t.ingresos += m.valor;
      if (m.tipo === "egreso") t.egresos += m.valor;
      return t;
    }, { ingresos: 0, egresos: 0 });
  }

  function ordenar(movs) {
    return movs.slice().sort(function (a, b) {
      return String(b.fecha).localeCompare(String(a.fecha)) ||
             String(b.creado_en || "").localeCompare(String(a.creado_en || ""));
    });
  }

  function resumenPlacas(movs) {
    var mapa = new Map();
    movs.forEach(function (m) {
      if (!m.placa || m.anulado) return;
      if (!mapa.has(m.placa)) mapa.set(m.placa, []);
      mapa.get(m.placa).push(m);
    });
    return Array.from(mapa, function (par) {
      var t = totales(par[1]);
      var ultima = par[1].reduce(function (f, m) { return m.fecha > f ? m.fecha : f; }, "");
      return { placa: par[0], ingresos: t.ingresos, egresos: t.egresos, cantidad: par[1].length, ultima: ultima };
    }).sort(function (a, b) { return b.ultima.localeCompare(a.ultima) || a.placa.localeCompare(b.placa); });
  }

  /* Qué hacer cuando falla la subida de un movimiento.
     "duplicado": ya estaba arriba. "reintentar": sin señal, sesión o servidor.
     "rechazado": la base de datos dijo que no. */
  function clasificarError(e) {
    e = e || {};
    var estado = Number(e.status || e.statusCode || 0);
    var texto = String(e.message || "") + " " + String(e.error || "");
    if (e.code === "23505" || /already exists|duplicate/i.test(texto) && !e.code) return "duplicado";
    if (/failed to fetch|load failed|network|timeout|aborted|jwt/i.test(texto)) return "reintentar";
    if (e.code === "PGRST301" || e.code === "PGRST303") return "reintentar";
    if (!estado && !e.code) return "reintentar";
    if (estado >= 500 || estado === 401 || estado === 408 || estado === 429) return "reintentar";
    return "rechazado";
  }

  /* Excel en español de Colombia: separador ";" y marca BOM para las tildes. */
  function celda(v) {
    if (typeof v === "number") return String(v);
    var s = String(v === null || v === undefined ? "" : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function csvMovimientos(movs, cuentas, usuarios) {
    var porId = function (lista) { return new Map(lista.map(function (x) { return [x.id, x]; })); };
    var c = porId(cuentas), u = porId(usuarios);
    var nombreUsuario = function (id) { return u.has(id) ? u.get(id).nombre : ""; };
    var nombreCuenta = function (id) {
      var x = c.get(id);
      return x ? x.nombre + " (" + (x.propietario ? nombreUsuario(x.propietario) : "Empresa") + ")" : "";
    };
    var filas = [["Fecha", "Tipo", "Placa", "Concepto", "Ingreso", "Egreso", "Traspaso",
                  "Cuenta", "Cuenta que recibe", "Registrado por", "Estado", "Motivo de anulación", "Tiene foto"]];
    ordenar(movs).forEach(function (m) {
      filas.push([
        m.fecha, m.tipo, m.placa || "", m.concepto,
        m.tipo === "ingreso" && !m.anulado ? m.valor : "",
        m.tipo === "egreso" && !m.anulado ? m.valor : "",
        m.tipo === "traspaso" && !m.anulado ? m.valor : "",
        nombreCuenta(m.cuenta_id), nombreCuenta(m.cuenta_destino_id),
        nombreUsuario(m.creado_por),
        m.anulado ? "ANULADO (" + miles(m.valor) + ")" : "Vigente",
        m.motivo_anulacion || "", m.foto_path ? "Sí" : "No"
      ]);
    });
    return "﻿" + filas.map(function (f) { return f.map(celda).join(";"); }).join("\r\n");
  }

  g.Logica = {
    normalizarPlaca: normalizarPlaca, placaHabitual: placaHabitual, leerValor: leerValor,
    miles: miles, pesos: pesos, hoy: hoy, fechaCorta: fechaCorta,
    validarMovimiento: validarMovimiento, efecto: efecto, aplicarPendientes: aplicarPendientes,
    totales: totales, ordenar: ordenar, resumenPlacas: resumenPlacas,
    clasificarError: clasificarError, csvMovimientos: csvMovimientos
  };
})(globalThis);
