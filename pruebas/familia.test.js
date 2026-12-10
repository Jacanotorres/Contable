const test = require("node:test"), assert = require("node:assert");
require("../familia/logica.js");
const F = globalThis.Familia;

test("familia: totales, categorías y tiempo de la máquina", () => {
  const movs = [
    { tipo: "ingreso", valor: 900, cantidad: 8, unidad: "horas" },
    { tipo: "ingreso", valor: 500, cantidad: 2, unidad: "días" },
    { tipo: "egreso", valor: 200, categoria: "Combustible" },
    { tipo: "egreso", valor: 300, categoria: "Operario" },
    { tipo: "egreso", valor: 150, categoria: "Combustible" },
    { tipo: "egreso", valor: 999, categoria: "Combustible", anulado: true },
  ];
  assert.deepEqual(F.totales(movs), { ingresos: 1400, egresos: 650 });
  assert.deepEqual(F.porCategoria(movs, "egreso"), [{ categoria: "Combustible", total: 350 }, { categoria: "Operario", total: 300 }]);
  assert.deepEqual(F.tiempoTrabajado(movs), { horas: 8, dias: 2 });
});

test("familia: costo y ganancia de un carro", () => {
  const movs = [{ tipo: "egreso", valor: 2 }];
  assert.equal(F.resumenCarro({ valor_compra: 10 }, movs).costo, 12);
  assert.equal(F.resumenCarro({ valor_compra: 10, vendido: true, valor_venta: 15 }, movs).utilidad, 3);
  assert.equal(F.resumenCarro({ valor_compra: 10, vendido: true, valor_venta: null }, movs).utilidad, null);
});

test("familia: sumar meses respeta el fin de mes", () => {
  assert.equal(F.sumarMeses("2026-01-31", 1), "2026-02-28");
  assert.equal(F.sumarMeses("2026-01-31", 2), "2026-03-31");
  assert.equal(F.sumarMeses("2026-11-15", 3), "2027-02-15");
});

test("familia: interés mensual sobre el capital que falta", () => {
  const p = { id: "p", direccion: "me_deben", capital: 1000000, interes_mensual: 2, fecha: "2026-01-10" };
  /* Antes de cumplir el primer mes no hay interés. */
  assert.equal(F.estadoPrestamo(p, [], "2026-02-09").interesPendiente, 0);
  let s = F.estadoPrestamo(p, [], "2026-04-10");
  assert.deepEqual([s.meses, s.interesPendiente, s.total, s.cuotaMensual, s.proximoCorte], [3, 60000, 1060000, 20000, "2026-05-10"]);
  /* Paga dos meses de interés y la mitad del capital el 10 de marzo: desde ahí causa sobre 500.000. */
  const abonos = [{ prestamo_id: "p", fecha: "2026-03-10", capital: 500000, interes: 40000 },
                  { prestamo_id: "p", fecha: "2026-03-11", capital: 100, interes: 0, anulado: true },
                  { prestamo_id: "otro", fecha: "2026-03-10", capital: 7, interes: 7 }];
  s = F.estadoPrestamo(p, abonos, "2026-04-10");
  assert.deepEqual([s.saldo, s.interesCausado, s.interesPendiente, s.total], [500000, 50000, 10000, 510000]);
  /* Pagado del todo: deja de causar. */
  s = F.estadoPrestamo(p, abonos.concat({ prestamo_id: "p", fecha: "2026-04-10", capital: 500000, interes: 10000 }), "2026-09-10");
  assert.deepEqual([s.saldo, s.total, s.pagado, s.proximoCorte], [0, 0, true, null]);
});

test("familia: sin interés, y resumen de lo que le deben y debe", () => {
  const prestamos = [
    { id: "a", direccion: "me_deben", capital: 100, interes_mensual: 0, fecha: "2026-01-01" },
    { id: "b", direccion: "debo", capital: 200, interes_mensual: 10, fecha: "2026-01-01" },
    { id: "c", direccion: "debo", capital: 999, interes_mensual: 0, fecha: "2026-01-01", anulado: true },
  ];
  assert.deepEqual(F.resumenPrestamos(prestamos, [], "2026-02-01"), { me_deben: 100, debo: 220 });
});
