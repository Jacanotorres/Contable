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
    if (["ingreso", "egreso"].indexOf(m.tipo) === -1) return "Elija si es ingreso o egreso.";
    if (!(m.valor > 0)) return "Escriba el valor.";
    if (m.valor > 100000000000) return "El valor es demasiado grande.";
    if (!m.cuenta_id) return "Elija la cuenta.";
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

  /* Orden del libro: por fecha y, el mismo día, por número (lo que aún no
     tiene número va de último, en el orden en que se anotó). */
  function cronologico(a, b) {
    var n = function (m) { return m.numero ? Number(m.numero) : Number.MAX_SAFE_INTEGER; };
    return String(a.fecha).localeCompare(String(b.fecha)) || n(a) - n(b) ||
           String(a.creado_en || "").localeCompare(String(b.creado_en || ""));
  }
  function ordenar(movs) {
    return movs.slice().sort(function (a, b) { return cronologico(b, a); });
  }

  /* Libro de caja: cada movimiento con su ingreso, egreso y saldo.
     vista = ""           todas; el saldo es el de la caja del dueño de la cuenta
             "p:<id>"     la caja de una persona ("p:empresa" la de la empresa)
             "<cuenta>"   una sola cuenta
     El saldo es null si la persona no puede ver esa caja, o si el
     movimiento está anulado o rechazado. Devuelve lo más reciente primero. */
  function libro(movs, cuentas, vista) {
    var porCuenta = !!vista && vista.indexOf("p:") !== 0;
    var mapa = new Map(cuentas.map(function (c) { return [c.id, c]; }));
    var caja = function (id) {
      if (!mapa.has(id)) return null;
      return porCuenta ? id : "p:" + (mapa.get(id).propietario || "empresa");
    };
    var saldos = new Map();
    cuentas.forEach(function (c) {
      var k = caja(c.id);
      var previo = saldos.has(k) ? saldos.get(k) : 0;
      var oculto = c.saldo_inicial === null || c.saldo_inicial === undefined;
      saldos.set(k, oculto || previo === null ? null : previo + Number(c.saldo_inicial));
    });
    var filas = [];
    movs.slice().sort(cronologico).forEach(function (m) {
      var lados = [m.cuenta_id, m.cuenta_destino_id].filter(Boolean);
      var sinEfecto = !!(m.anulado || m.rechazo);
      if (!sinEfecto) lados.forEach(function (id) {
        var k = caja(id);
        if (saldos.has(k) && saldos.get(k) !== null) saldos.set(k, saldos.get(k) + efecto(m, id));
      });
      var mia = !vista ? caja(m.cuenta_id) : vista;
      if (vista && !lados.some(function (id) { return caja(id) === vista; })) return;
      var ingreso = 0, egreso = 0;
      if (m.tipo === "ingreso") ingreso = m.valor;
      else if (m.tipo === "egreso") egreso = m.valor;
      else { /* traspasos anotados con la versión anterior */
        if (caja(m.cuenta_id) === mia) egreso = m.valor;
        if (m.cuenta_destino_id && caja(m.cuenta_destino_id) === mia) ingreso = m.valor;
      }
      filas.push({ mov: m, caja: mia, ingreso: ingreso, egreso: egreso,
                   saldo: sinEfecto || !saldos.has(mia) ? null : saldos.get(mia) });
    });
    return filas.reverse();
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

  /* filas = resultado de libro(). En Excel van de la más antigua a la más nueva. */
  function csvLibro(filas, cuentas, usuarios) {
    var porId = function (lista) { return new Map(lista.map(function (x) { return [x.id, x]; })); };
    var c = porId(cuentas), u = porId(usuarios);
    var nombreUsuario = function (id) { return u.has(id) ? u.get(id).nombre : ""; };
    var salida = [["Número", "Fecha", "Concepto", "Placa", "Ingreso", "Egreso", "Saldo",
                   "Cuenta", "Caja de", "Registrado por", "Estado", "Motivo de anulación", "Tiene foto"]];
    filas.slice().reverse().forEach(function (f) {
      var m = f.mov, x = c.get(m.cuenta_id);
      var vale = function (n) { return n && !m.anulado ? n : ""; };
      salida.push([
        m.numero ? Number(m.numero) : "", m.fecha, m.concepto, m.placa || "",
        vale(f.ingreso), vale(f.egreso), f.saldo === null ? "" : f.saldo,
        x ? x.nombre : "", x ? (x.propietario ? nombreUsuario(x.propietario) : "Empresa") : "",
        nombreUsuario(m.creado_por),
        m.anulado ? "ANULADO (" + miles(m.valor) + ")" : "Vigente",
        m.motivo_anulacion || "", m.foto_path ? "Sí" : "No"
      ]);
    });
    return "\uFEFF" + salida.map(function (f) { return f.map(celda).join(";"); }).join("\r\n");
  }

  g.Logica = {
    normalizarPlaca: normalizarPlaca, placaHabitual: placaHabitual, leerValor: leerValor,
    miles: miles, pesos: pesos, hoy: hoy, fechaCorta: fechaCorta,
    validarMovimiento: validarMovimiento, efecto: efecto, aplicarPendientes: aplicarPendientes,
    totales: totales, ordenar: ordenar, libro: libro, resumenPlacas: resumenPlacas,
    clasificarError: clasificarError, csvLibro: csvLibro
  };
})(globalThis);
