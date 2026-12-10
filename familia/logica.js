/* Cálculos de la contabilidad familiar (sin pantalla ni red). */
(function (g) {
  "use strict";

  function totales(movs) {
    return movs.reduce(function (t, m) {
      if (m.anulado) return t;
      if (m.tipo === "ingreso") t.ingresos += Number(m.valor);
      else t.egresos += Number(m.valor);
      return t;
    }, { ingresos: 0, egresos: 0 });
  }

  /* Total de cada categoría de un tipo, de mayor a menor. */
  function porCategoria(movs, tipo) {
    var mapa = new Map();
    movs.forEach(function (m) {
      if (m.anulado || m.tipo !== tipo) return;
      var k = m.categoria || "Sin categoría";
      mapa.set(k, (mapa.get(k) || 0) + Number(m.valor));
    });
    return Array.from(mapa, function (p) { return { categoria: p[0], total: p[1] }; })
      .sort(function (a, b) { return b.total - a.total; });
  }

  /* Horas y días trabajados (para la máquina). */
  function tiempoTrabajado(movs) {
    return movs.reduce(function (t, m) {
      if (m.anulado || m.tipo !== "ingreso" || !m.cantidad) return t;
      if (m.unidad === "horas") t.horas += Number(m.cantidad);
      if (m.unidad === "días") t.dias += Number(m.cantidad);
      return t;
    }, { horas: 0, dias: 0 });
  }

  /* Un carro: lo que costó con sus gastos y, si se vendió, cuánto dejó. */
  function resumenCarro(area, movs) {
    var t = totales(movs);
    var compra = Number(area.valor_compra || 0);
    var costo = compra + t.egresos;
    var venta = area.vendido && area.valor_venta !== null && area.valor_venta !== undefined ? Number(area.valor_venta) : null;
    return { compra: compra, gastos: t.egresos, ingresos: t.ingresos, costo: costo, venta: venta,
             utilidad: venta === null ? null : venta - costo };
  }

  /* La misma fecha k meses después (31 de enero + 1 mes = último de febrero). */
  function sumarMeses(iso, k) {
    var p = iso.split("-").map(Number);
    var mes = p[1] - 1 + k;
    var anio = p[0] + Math.floor(mes / 12);
    mes = ((mes % 12) + 12) % 12;
    var ultimo = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
    var dos = function (n) { return String(n).padStart(2, "0"); };
    return anio + "-" + dos(mes + 1) + "-" + dos(Math.min(p[2], ultimo));
  }

  /* Interés simple mensual sobre el capital que falta. Cada mes cumplido
     causa el interés sobre lo que se debía al empezar ese mes. */
  function estadoPrestamo(prestamo, abonos, hoy) {
    var propios = abonos.filter(function (a) { return a.prestamo_id === prestamo.id && !a.anulado; });
    var suma = function (lista, campo) { return lista.reduce(function (s, a) { return s + Number(a[campo]); }, 0); };
    var capital = Number(prestamo.capital), tasa = Number(prestamo.interes_mensual) / 100;
    var capitalPagado = suma(propios, "capital"), interesPagado = suma(propios, "interes");
    var saldo = capital - capitalPagado;
    var causado = 0, meses = 0, proximo = null;
    if (tasa > 0) {
      for (var k = 1; k <= 1200; k++) {
        var corte = sumarMeses(prestamo.fecha, k);
        if (corte > hoy) { proximo = saldo > 0 ? corte : null; break; }
        var inicio = sumarMeses(prestamo.fecha, k - 1);
        var base = capital - suma(propios.filter(function (a) { return a.fecha <= inicio; }), "capital");
        if (base > 0) { causado += Math.round(base * tasa); meses++; }
      }
    }
    var pendiente = causado - interesPagado;
    return {
      saldo: saldo, capitalPagado: capitalPagado, interesPagado: interesPagado, interesCausado: causado,
      meses: meses, interesPendiente: Math.max(0, pendiente), interesAdelantado: Math.max(0, -pendiente),
      cuotaMensual: Math.round(Math.max(0, saldo) * tasa), proximoCorte: proximo,
      total: Math.max(0, saldo) + Math.max(0, pendiente),
      pagado: saldo <= 0 && pendiente <= 0
    };
  }

  /* Cuánto le deben y cuánto debe, contando intereses pendientes. */
  function resumenPrestamos(prestamos, abonos, hoy) {
    return prestamos.reduce(function (r, p) {
      if (p.anulado) return r;
      r[p.direccion] += estadoPrestamo(p, abonos, hoy).total;
      return r;
    }, { me_deben: 0, debo: 0 });
  }

  g.Familia = {
    totales: totales, porCategoria: porCategoria, tiempoTrabajado: tiempoTrabajado, resumenCarro: resumenCarro,
    sumarMeses: sumarMeses, estadoPrestamo: estadoPrestamo, resumenPrestamos: resumenPrestamos
  };
})(globalThis);
