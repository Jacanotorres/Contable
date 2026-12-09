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
  assert.ok(L.validarMovimiento({ ...b, tipo: "traspaso", cuenta_destino_id: "z" }));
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
test("libro: número, ingreso, egreso y saldo de la caja", () => {
  const cuentas = [{ id: "e", propietario: "u", saldo_inicial: 1000 }, { id: "n", propietario: "u", saldo_inicial: 500 },
                   { id: "x", propietario: null, saldo_inicial: null }];
  const m = (numero, fecha, tipo, valor, cuenta_id, extra) => ({ numero, fecha, tipo, valor, cuenta_id, ...extra });
  const movs = [
    m(2, "2026-12-02", "egreso", 300, "e"),
    m(1, "2026-12-01", "ingreso", 200, "n"),
    m(3, "2026-12-02", "egreso", 999, "e", { anulado: true }),
    m(4, "2026-12-02", "egreso", 50, "x"),
    m(null, "2026-12-02", "ingreso", 100, "e", { pendiente: true }),
  ];
  const ver = v => L.libro(movs, cuentas, v).map(f => [f.mov.numero, f.ingreso, f.egreso, f.saldo]);
  assert.deepEqual(ver(""), [[null, 100, 0, 1500], [4, 0, 50, null], [3, 0, 999, null], [2, 0, 300, 1400], [1, 200, 0, 1700]]);
  assert.deepEqual(ver("e"), [[null, 100, 0, 800], [3, 0, 999, null], [2, 0, 300, 700]]);
  assert.deepEqual(ver("p:u").map(f => f[0]), [null, 3, 2, 1]);
  /* el saldo final del libro coincide con el de la cuenta */
  assert.equal(L.libro(movs, cuentas, "e")[0].saldo, L.aplicarPendientes([{ id: "e", saldo: 1000 }], movs)[0].saldo);
});
test("excel: una hoja por caja y mes, con saldo de apertura", () => {
  require("../js/excel-estilos.js"); require("../js/excel.js");
  const cuentas = [{ id: "r", nombre: "Efectivo", propietario: "R", saldo_inicial: 100 }, { id: "s", nombre: "Efectivo", propietario: "S", saldo_inicial: 10 }];
  const usuarios = [{ id: "R", nombre: "Richard" }, { id: "S", nombre: "Stiven" }];
  const m = (numero, fecha, tipo, valor, cuenta_id, extra) => ({ numero, fecha, tipo, valor, cuenta_id, concepto: "=1+1 <x>", ...extra });
  const movs = [m(1, "2026-01-05", "egreso", 30, "r"), m(2, "2026-02-01", "ingreso", 5, "r", { placa: "ABC123" }),
    m(3, "2026-02-02", "egreso", 999, "r", { anulado: true }), m(4, "2026-01-07", "ingreso", 1, "s"), m(null, "2026-02-03", "egreso", 2, "r", { pendiente: true })];
  const h = globalThis.Excel.hojas(movs.map(x => x.placa ? { ...x, rubro_id: "r1" } : x), cuentas, usuarios, ["p:R", "p:S"], "", [{ id: "r1", nombre: "Combustible" }]);
  assert.equal(h[2].filas[0].rubro, "Combustible");
  assert.deepEqual(h.map(x => [x.nombre, x.inicio, x.filas.map(f => f.saldo)]),
    [["Richard - Enero", 100, [70]], ["Stiven - Enero", 10, [11]], ["Richard - Febrero", 70, [75]]]);
  assert.equal(globalThis.Excel.hojas(movs, cuentas, usuarios, ["p:R"], "2026-02").length, 1);
  const bytes = globalThis.Excel.archivo(h);
  assert.equal(String.fromCharCode(bytes[0], bytes[1]), "PK");
  const crudo = Buffer.from(bytes).toString("utf8");
  assert.ok(crudo.includes("=1+1 &lt;x&gt;") && !crudo.includes("<f>1+1") && crudo.includes("ABC123"));
});

test("excel de carros: resumen y una hoja por placa", () => {
  require("../js/excel-estilos.js"); require("../js/excel.js");
  const carros = [{ placa: "ABC123", titulo: "Nissan Sentra 2018", estado: "activo", color: "", compra: 10000, fechaCompra: "2026-12-01", gastosAdmin: 700,
    gastosCaja: 300, costoReal: 11000, precioVenta: null, utilidad: null,
    partidas: [{ fecha: "2026-12-02", origen: "Admin contable", tipo: "egreso", rubro: "Pintura", concepto: "=cmd <b>", valor: 700, anulado: false },
               { fecha: "2026-12-03", origen: "Caja", tipo: "ingreso", rubro: "", concepto: "abono", valor: 50, anulado: false }] }];
  const hojas = globalThis.Excel.hojasCarros(carros, "Carros activos");
  assert.deepEqual(hojas.map(x => x.nombre), ["Carros activos", "ABC123"]);
  const bytes = globalThis.Excel.archivo(hojas), crudo = Buffer.from(bytes).toString("utf8");
  assert.ok(crudo.includes("=cmd &lt;b&gt;") && !crudo.includes("<f>cmd") && crudo.includes("SUM(E4:E4)") && crudo.includes("Ingresos de las cajas"));
});

test("carros archivados van aparte de activos y vendidos", () => {
  assert.equal(L.pestanaDeCarro({ estado: "activo" }), "activo");
  assert.equal(L.pestanaDeCarro({ estado: "vendido" }), "vendido");
  assert.equal(L.pestanaDeCarro({ estado: "vendido", archivado: true }), "archivado");
  assert.equal(L.pestanaDeCarro({ estado: "activo", archivado: false }), "activo");
});

test("los traspasos anulados no se muestran", () => {
  const movs = [{ id: 1, tipo: "traspaso", anulado: true }, { id: 2, tipo: "egreso", anulado: true }, { id: 3, tipo: "ingreso" }];
  assert.deepEqual(L.visibles(movs).map(m => m.id), [2, 3]);
});

test("carros: costo real, gastos por rubro y utilidad", () => {
  const vehiculos = [{ id: "v1", placa: "ABC123", estado: "activo" }, { id: "v2", placa: "XYZ789", estado: "vendido" }];
  const finanzas = [{ vehiculo_id: "v1", costo_compra: 10000 }, { vehiculo_id: "v2", costo_compra: 5000, precio_venta: 9000 }];
  const gastos = [{ vehiculo_id: "v1", valor: 700, fecha: "2026-12-02", rubro_id: "r1" },
                  { vehiculo_id: "v1", valor: 999, fecha: "2026-12-03", rubro_id: "r1", anulado: true }];
  const movs = [{ id: 1, placa: "ABC123", tipo: "egreso", valor: 300, fecha: "2026-12-01", rubro_id: "r2" },
                { id: 2, placa: "ABC123", tipo: "ingreso", valor: 50, fecha: "2026-12-04" },
                { id: 3, placa: "ABC123", tipo: "egreso", valor: 40, fecha: "2026-12-05", anulado: true },
                { id: 4, placa: "ABC123", tipo: "egreso", valor: 20, fecha: "2026-12-06", pendiente: true },
                { id: 5, placa: "XYZ789", tipo: "egreso", valor: 1000, fecha: "2026-11-01" }];
  const c = L.costosPorPlaca(vehiculos, finanzas, gastos, movs);
  const a = c.get("ABC123"), b = c.get("XYZ789");
  assert.deepEqual([a.compra, a.gastosAdmin, a.gastosCaja, a.ingresosCaja, a.costoReal, a.utilidad], [10000, 700, 300, 50, 11000, null]);
  assert.deepEqual([b.costoReal, b.precioVenta, b.utilidad], [6000, 9000, 3000]);
  assert.equal(a.ultima, "2026-12-04");
  const partidas = L.partidasDeCarro(vehiculos[0], gastos, movs);
  assert.deepEqual(partidas.map(p => p.valor), [40, 50, 999, 700, 300]);
  assert.deepEqual(L.gastosPorRubro(partidas), [{ rubro_id: "r1", total: 700 }, { rubro_id: "r2", total: 300 }]);
  assert.deepEqual(L.resumenRubros(movs, "egreso"), [{ rubro_id: null, total: 1020, cantidad: 2 }, { rubro_id: "r2", total: 300, cantidad: 1 }]);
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
