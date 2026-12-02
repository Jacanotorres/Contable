const test = require("node:test"), assert = require("node:assert");
require("../js/logica.js"); require("../js/sync.js");
const L = globalThis.Logica;

test("placas, valores y fechas", () => {
  assert.equal(L.normalizarPlaca(" abc-123 "), "ABC123");
  assert.ok(L.placaHabitual("ABC123") && L.placaHabitual("ABC12D") && !L.placaHabitual("AB1234"));
  assert.equal(L.leerValor("$ 1.250.000"), 1250000);
  assert.equal(L.pesos(-1250000), "-$ 1.250.000");
  assert.equal(L.pesos(null), "—");
  assert.equal(L.hoy(new Date(2026, 11, 2, 23, 30)), "2026-12-02");
});

const movs = [
  { tipo: "ingreso", valor: 1000, cuenta_id: "a", placa: "ABC123", fecha: "2026-12-01" },
  { tipo: "egreso", valor: 300, cuenta_id: "a", placa: "ABC123", fecha: "2026-12-02" },
  { tipo: "traspaso", valor: 200, cuenta_id: "a", cuenta_destino_id: "b", fecha: "2026-12-02" },
  { tipo: "egreso", valor: 999, cuenta_id: "a", placa: "ABC123", fecha: "2026-12-02", anulado: true },
];
test("saldos, totales y placas", () => {
  const r = L.aplicarPendientes([{ id: "a", saldo: 0 }, { id: "b", saldo: 50 }, { id: "c", saldo: null }], movs);
  assert.deepEqual(r.map(c => c.saldo), [500, 250, null]);
  assert.deepEqual(L.totales(movs), { ingresos: 1000, egresos: 300 });
  assert.deepEqual(L.resumenPlacas(movs), [{ placa: "ABC123", ingresos: 1000, egresos: 300, cantidad: 2, ultima: "2026-12-02" }]);
});
test("validación", () => {
  const b = { tipo: "egreso", valor: 1, cuenta_id: "a", concepto: "x", fecha: "2026-12-02" };
  assert.equal(L.validarMovimiento(b), null);
  assert.ok(L.validarMovimiento({ ...b, valor: 0 }));
  assert.ok(L.validarMovimiento({ ...b, tipo: "traspaso", cuenta_destino_id: "a" }));
  assert.ok(L.validarMovimiento({ ...b, placa: "AB1" }));
  assert.ok(L.validarMovimiento({ ...b, concepto: "  " }));
});
test("errores de subida", () => {
  const c = L.clasificarError;
  assert.equal(c({ code: "23505", status: 409 }), "duplicado");
  assert.equal(c({ statusCode: "409", error: "Duplicate", message: "The resource already exists" }), "duplicado");
  assert.equal(c({ code: "23503", status: 409, message: "violates foreign key" }), "rechazado");
  assert.equal(c({ status: 0, code: "", message: "TypeError: Failed to fetch" }), "reintentar");
  assert.equal(c({ message: "TypeError: Load failed" }), "reintentar");
  assert.equal(c({ status: 401, code: "PGRST301", message: "JWT expired" }), "reintentar");
  assert.equal(c({ status: 503, message: "x" }), "reintentar");
  assert.equal(c({ status: 403, code: "42501", message: "new row violates row-level security policy" }), "rechazado");
});
test("csv protegido contra fórmulas", () => {
  const csv = L.csvMovimientos([{ tipo: "egreso", valor: 5, cuenta_id: "a", concepto: '=HYPERLINK("x");y', fecha: "2026-12-02", creado_por: "u" }],
    [{ id: "a", nombre: "Caja", propietario: null }], [{ id: "u", nombre: "Ana" }]);
  assert.ok(csv.startsWith("﻿") && csv.includes(`"'=HYPERLINK(""x"");y"`) && csv.includes("Caja (Empresa)"));
});

function cola(items) {
  const m = new Map(items.map(i => [i.id, i]));
  return { m, pendientes: async () => [...m.values()], quitarPendiente: async id => m.delete(id), guardarPendiente: async i => m.set(i.id, i) };
}
test("sincronizar: sube, tolera duplicado, marca rechazo y no pierde sin señal", async () => {
  const a = cola([{ id: "1" }, { id: "2" }, { id: "3" }, { id: "4" }, { id: "5" }]);
  const err = o => Object.assign(new Error(o.message || "x"), o);
  const enviados = [];
  const api = { sesionLista: async () => true, subir: async i => {
    enviados.push(i.id);
    if (i.id === "2") throw err({ code: "23505" });
    if (i.id === "3") throw err({ code: "42501", status: 403 });
    if (i.id === "4") throw err({ message: "TypeError: Failed to fetch" });
  } };
  const s = globalThis.crearSincronizador(a, api, L);
  assert.deepEqual(await s("u"), { subidos: 2, rechazados: 1, sinConexion: true });
  assert.deepEqual([...a.m.keys()], ["3", "4", "5"]);
  assert.deepEqual(enviados, ["1", "2", "3", "4"]);
});
test("sincronizar: sin sesión no envía; llamadas simultáneas no duplican", async () => {
  const a = cola([{ id: "1" }]); let n = 0;
  const sin = globalThis.crearSincronizador(a, { sesionLista: async () => false, subir: async () => n++ }, L);
  await sin("u"); assert.equal(n, 0); assert.equal(a.m.size, 1);
  const s = globalThis.crearSincronizador(a, { sesionLista: async () => true, subir: async () => { await new Promise(r => setTimeout(r, 20)); n++; } }, L);
  await Promise.all([s("u"), s("u"), s("u")]); assert.equal(n, 1);
});
