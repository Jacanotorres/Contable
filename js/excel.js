/* Genera el .xlsx con el mismo formato del libro de la empresa: una hoja por
   caja y por mes ("Richard - Enero"). No usa librerías, funciona sin internet. */
(function (g) {
  "use strict";
  var MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
               "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

  /* cajas: "p:<usuario>", "p:empresa" o el id de una cuenta.
     mes: "AAAA-MM" o "" para todos. Lo anulado y lo sin subir no va. */
  function hojas(movs, cuentas, usuarios, cajas, mes, rubros) {
    var L = g.Logica;
    var rubroDe = new Map((rubros || []).map(function (r) { return [r.id, r.nombre]; }));
    var validos = movs.filter(function (m) { return !m.pendiente && !m.rechazo; });
    var nombreDe = function (id) {
      var u = usuarios.find(function (x) { return x.id === id; });
      return u ? u.nombre : "Empresa";
    };
    var salida = [];
    cajas.forEach(function (caja) {
      var porCuenta = caja.indexOf("p:") !== 0;
      var suyas = cuentas.filter(function (c) {
        return porCuenta ? c.id === caja : "p:" + (c.propietario || "empresa") === caja;
      });
      if (!suyas.length || suyas.some(function (c) { return c.saldo_inicial === null; })) return;
      var titulo = porCuenta ? suyas[0].nombre + " " + nombreDe(suyas[0].propietario)
        : caja === "p:empresa" ? "Empresa" : nombreDe(caja.slice(2));
      var saldo = suyas.reduce(function (s, c) { return s + Number(c.saldo_inicial); }, 0);
      var actual = null;
      L.libro(validos, cuentas, caja).reverse().forEach(function (f) {
        if (f.mov.anulado) return;
        var clave = f.mov.fecha.slice(0, 7);
        if (!actual || actual.clave !== clave) {
          actual = { clave: clave, caja: titulo, inicio: saldo, filas: [] };
          salida.push(actual);
        }
        saldo += f.ingreso - f.egreso;
        actual.filas.push({
          numero: f.mov.numero ? Number(f.mov.numero) : null, fecha: f.mov.fecha,
          placa: f.mov.placa || "", concepto: f.mov.concepto, rubro: rubroDe.get(f.mov.rubro_id) || "",
          ingreso: f.ingreso, egreso: f.egreso, saldo: saldo
        });
      });
    });
    if (mes) salida = salida.filter(function (h) { return h.clave === mes; });
    salida.sort(function (a, b) { return a.clave.localeCompare(b.clave) || a.caja.localeCompare(b.caja); });
    var anios = new Set(salida.map(function (h) { return h.clave.slice(0, 4); }));
    var usados = new Set();
    salida.forEach(function (h) {
      h.anio = Number(h.clave.slice(0, 4));
      h.mes = MESES[Number(h.clave.slice(5, 7)) - 1];
      var fin = " - " + h.mes + (anios.size > 1 ? " " + h.anio : "");
      var base = h.caja.replace(/[\[\]:*?\/\\']/g, " ").slice(0, 31 - fin.length);
      var nombre = base + fin;
      for (var i = 2; usados.has(nombre.toLowerCase()); i++) nombre = base.slice(0, 29 - fin.length) + " " + i + fin;
      usados.add(nombre.toLowerCase());
      h.nombre = nombre;
    });
    return salida;
  }

  function xml(t) {
    return String(t).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  /* Los textos van como texto (inlineStr): nada se interpreta como fórmula. */
  function texto(ref, estilo, t) {
    if (!t) return '<c r="' + ref + '" s="' + estilo + '"/>';
    return '<c r="' + ref + '" s="' + estilo + '" t="inlineStr"><is><t xml:space="preserve">' + xml(t) + "</t></is></c>";
  }
  function numero(ref, estilo, n, formula) {
    return '<c r="' + ref + '" s="' + estilo + '">' + (formula ? "<f>" + formula + "</f>" : "") +
      (n === null || n === "" ? "" : "<v>" + n + "</v>") + "</c>";
  }
  function serial(iso) {
    var p = iso.split("-").map(Number);
    return (Date.UTC(p[0], p[1] - 1, p[2]) - Date.UTC(1899, 11, 30)) / 86400000;
  }

  function hojaXml(h) {
    var filas = [], uniones = ["D1:E1", "D2:E2", "C4:E4", "C5:E5"];
    var fila = function (r, celdas, extra) { filas.push('<row r="' + r + '"' + (extra || "") + ">" + celdas + "</row>"); };
    var alto = ' ht="15" customHeight="1"';
    fila(1, texto("A1", 1, "Mes:") + texto("B1", 2, "Año:") + texto("D1", 42, "Saldo Inicio De Mes:") + texto("E1", 43, ""));
    fila(2, texto("A2", 6, h.mes) + numero("B2", 7, h.anio) + numero("D2", 44, h.inicio) + numero("E2", 45, null));
    fila(4, texto("A4", 8, "Fecha:") + texto("B4", 8, "Codigo:") + texto("C4", 46, "Concepto:") + texto("D4", 46, "") +
      texto("E4", 46, "") + texto("F4", 9, "Ingresos:") + texto("G4", 9, "Egresos:") + texto("H4", 9, "Saldo:") + texto("I4", 8, "N.º:") + texto("J4", 8, "Rubro:"), alto);
    fila(5, texto("A5", 10, "") + texto("B5", 11, "") + texto("C5", 47, "Inicio De Mes:") + texto("D5", 48, "") + texto("E5", 49, "") +
      numero("F5", 12, null) + numero("G5", 12, null) + numero("H5", 13, h.inicio, "D2-G5+F5") + texto("I5", 26, "") + texto("J5", 28, ""), alto);
    var ultima = Math.max(200, h.filas.length + 8), saldo = h.inicio;
    for (var r = 6; r <= ultima; r++) {
      var m = h.filas[r - 6], fin = r === ultima;
      if (m) saldo = m.saldo;
      uniones.push("C" + r + ":E" + r);
      fila(r,
        (m ? numero("A" + r, 29, serial(m.fecha)) : texto("A" + r, fin ? 6 : 29, "")) +
        texto("B" + r, fin ? 19 : 15, m ? m.placa : "") +
        texto("C" + r, fin ? 36 : 39, m ? m.concepto : "") +
        texto("D" + r, fin ? 37 : 40, "") + texto("E" + r, fin ? 38 : 41, "") +
        numero("F" + r, fin ? 20 : 17, m && m.ingreso ? m.ingreso : null) +
        numero("G" + r, fin ? 20 : 17, m && m.egreso ? m.egreso : null) +
        numero("H" + r, fin ? 21 : 18, saldo, "H" + (r - 1) + "-G" + r + "+F" + r) +
        (m && m.numero ? numero("I" + r, 26, m.numero) : texto("I" + r, 26, "")) +
        texto("J" + r, 28, m ? m.rubro : ""), alto);
    }
    var col = function (a, b, ancho, estilo) {
      return '<col min="' + a + '" max="' + b + '" width="' + ancho + '" style="' + estilo + '" customWidth="1"/>';
    };
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="5" topLeftCell="A6" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      '<sheetFormatPr defaultColWidth="11.5" defaultRowHeight="13"/><cols>' +
      col(1, 1, 11, 26) + col(2, 2, 11.5, 27) + col(3, 3, 24, 16) + col(4, 4, 6.7, 28) + col(5, 5, 20, 28) +
      col(6, 8, 14.7, 17) + col(9, 9, 8, 26) + col(10, 10, 26, 28) +
      "</cols><sheetData>" + filas.join("") + "</sheetData>" +
      '<mergeCells count="' + uniones.length + '">' + uniones.map(function (u) { return '<mergeCell ref="' + u + '"/>'; }).join("") + "</mergeCells>" +
      '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>' +
      '<pageSetup orientation="portrait" fitToHeight="0"/></worksheet>';
  }

  /* Hoja libre: filas de celdas {t: "s"|"n", v, s, f}, anchos y celdas unidas. */
  function hojaLibreXml(h) {
    var letra = function (n) { return String.fromCharCode(64 + n); };
    var filas = h.filas.map(function (fila, i) {
      var r = i + 1;
      return '<row r="' + r + '">' + fila.map(function (c, j) {
        if (!c) return "";
        var ref = letra(j + 1) + r;
        return c.t === "n" ? numero(ref, c.s, c.v, c.f) : texto(ref, c.s, c.v);
      }).join("") + "</row>";
    });
    var unir = h.uniones || [];
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetFormatPr defaultColWidth="11.5" defaultRowHeight="15"/><cols>' +
      h.anchos.map(function (a, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + a + '" customWidth="1"/>'; }).join("") +
      "</cols><sheetData>" + filas.join("") + "</sheetData>" +
      (unir.length ? '<mergeCells count="' + unir.length + '">' + unir.map(function (u) { return '<mergeCell ref="' + u + '"/>'; }).join("") + "</mergeCells>" : "") +
      '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/></worksheet>';
  }

  /* carros: [{placa, titulo, estado, compra, fechaCompra, gastosAdmin, gastosCaja, costoReal,
              precioVenta, utilidad, partidas: [{fecha, origen, tipo, rubro, concepto, valor, anulado}]}] */
  function hojasCarros(carros, titulo) {
    var T = function (v, s) { return { t: "s", v: v, s: s }; };
    var N = function (v, s, f) { return { t: "n", v: v, s: s, f: f }; };
    var resumen = [[T(titulo + " — Te Compro Tu Auto", 46), T("", 46), T("", 46), T("", 46), T("", 46), T("", 46), T("", 46), T("", 46), T("", 46), T("", 46), T("", 46)], [],
      ["Placa:", "Carro:", "Color:", "Estado:", "Compra:", "Gastos admin:", "Gastos cajas:", "Costo real:", "Venta:", "Utilidad:"].map(function (x) { return T(x, 8); })];
    var primera = 4;
    carros.forEach(function (c, i) {
      var r = primera + i;
      resumen.push([T(c.placa, 39), T(c.titulo, 39), T(c.color, 39), T(c.estado === "vendido" ? "Vendido" : "Activo", 39),
        N(c.compra, 17), N(c.gastosAdmin, 17), N(c.gastosCaja, 17), N(c.costoReal, 18, "E" + r + "+F" + r + "+G" + r),
        c.precioVenta === null ? T("", 17) : N(c.precioVenta, 17),
        c.precioVenta === null ? T("", 18) : N(c.utilidad, 18, "I" + r + "-H" + r)]);
    });
    var ultima = primera + carros.length - 1, tot = ultima + 1;
    var suma = function (col, v) { return N(v, 20, "SUM(" + col + primera + ":" + col + ultima + ")"); };
    var sum = function (k) { return carros.reduce(function (s, c) { return s + c[k]; }, 0); };
    resumen.push([T("TOTAL", 36), T("", 37), T("", 37), T("", 38), suma("E", sum("compra")), suma("F", sum("gastosAdmin")),
      suma("G", sum("gastosCaja")), suma("H", sum("costoReal")), T("", 20), T("", 21)]);
    var lista = [{ nombre: titulo.slice(0, 31), generica: true, filas: resumen, anchos: [11, 34, 12, 11, 16, 16, 16, 16, 16, 16],
                   uniones: ["A1:K1"] }];
    var usados = new Set([lista[0].nombre.toLowerCase()]);
    carros.forEach(function (c) {
      var f = [[T("Placa:", 8), T(c.placa, 39)], [T("Carro:", 8), T(c.titulo + (c.color ? " · " + c.color : ""), 39)],
               [T("Estado:", 8), T(c.estado === "vendido" ? "Vendido" : "Activo", 39)], [],
               ["Fecha:", "Origen:", "Rubro:", "Concepto:", "Valor:"].map(function (x) { return T(x, 8); })];
      var desde = f.length + 1;
      var filaDe = function (fecha, origen, rubro, concepto, valor) {
        return [fecha ? N(serial(fecha), 29) : T("", 29), T(origen, 39), T(rubro, 39), T(concepto, 39), N(valor, 17)];
      };
      if (c.compra) f.push(filaDe(c.fechaCompra, "Compra", "Costo de compra", "Compra del vehículo", c.compra));
      c.partidas.filter(function (p) { return p.tipo === "egreso" && !p.anulado; }).slice().reverse().forEach(function (p) {
        f.push(filaDe(p.fecha, p.origen, p.rubro, p.concepto, p.valor));
      });
      var hasta = f.length;
      var final = hasta + 1;
      f.push([T("", 36), T("", 37), T("", 37), T("Costo real", 8), N(c.costoReal, 21, "SUM(E" + desde + ":E" + Math.max(hasta, desde) + ")")]);
      if (c.estado === "vendido" && c.precioVenta !== null) {
        f.push([T("", 39), T("", 39), T("", 39), T("Precio de venta", 8), N(c.precioVenta, 17)]);
        f.push([T("", 39), T("", 39), T("", 39), T(c.utilidad < 0 ? "Pérdida" : "Utilidad", 8), N(c.utilidad, 18, "E" + (final + 1) + "-E" + final)]);
      }
      var ing = c.partidas.filter(function (p) { return p.tipo === "ingreso" && !p.anulado; });
      if (ing.length) {
        f.push([]);
        f.push([T("Ingresos de las cajas con esta placa (no se restan del costo)", 46), T("", 46), T("", 46), T("", 46), T("", 46)]);
        ing.slice().reverse().forEach(function (p) { f.push(filaDe(p.fecha, p.origen, p.rubro, p.concepto, p.valor)); });
      }
      var nombre = c.placa.slice(0, 31);
      for (var i = 2; usados.has(nombre.toLowerCase()); i++) nombre = c.placa + " " + i;
      usados.add(nombre.toLowerCase());
      lista.push({ nombre: nombre, generica: true, filas: f, anchos: [12, 24, 28, 44, 16], uniones: [] });
    });
    return lista;
  }

  var TABLA = (function () {
    var t = [];
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc(b) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < b.length; i++) c = TABLA[(c ^ b[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  /* ZIP sin compresión (un .xlsx es un ZIP). */
  function zip(archivos) {
    var cod = new TextEncoder(), partes = [], indice = [], pos = 0;
    var bloque = function (n) { var b = new Uint8Array(n); return { b: b, v: new DataView(b.buffer) }; };
    archivos.forEach(function (a) {
      var nombre = cod.encode(a[0]), datos = cod.encode(a[1]), suma = crc(datos);
      var l = bloque(30);
      l.v.setUint32(0, 0x04034b50, true); l.v.setUint16(4, 20, true); l.v.setUint16(6, 0x0800, true);
      l.v.setUint16(12, 0x21, true);
      l.v.setUint32(14, suma, true); l.v.setUint32(18, datos.length, true); l.v.setUint32(22, datos.length, true);
      l.v.setUint16(26, nombre.length, true);
      var c = bloque(46);
      c.v.setUint32(0, 0x02014b50, true); c.v.setUint16(4, 20, true); c.v.setUint16(6, 20, true); c.v.setUint16(8, 0x0800, true);
      c.v.setUint16(14, 0x21, true);
      c.v.setUint32(16, suma, true); c.v.setUint32(20, datos.length, true); c.v.setUint32(24, datos.length, true);
      c.v.setUint16(28, nombre.length, true); c.v.setUint32(42, pos, true);
      partes.push(l.b, nombre, datos);
      indice.push(c.b, nombre);
      pos += 30 + nombre.length + datos.length;
    });
    var largo = indice.reduce(function (s, p) { return s + p.length; }, 0);
    var f = bloque(22);
    f.v.setUint32(0, 0x06054b50, true); f.v.setUint16(8, archivos.length, true); f.v.setUint16(10, archivos.length, true);
    f.v.setUint32(12, largo, true); f.v.setUint32(16, pos, true);
    var todas = partes.concat(indice, [f.b]);
    var salida = new Uint8Array(pos + largo + 22), i = 0;
    todas.forEach(function (p) { salida.set(p, i); i += p.length; });
    return salida;
  }

  function archivo(lista) {
    var cab = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    var rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    var tipo = "application/vnd.openxmlformats-officedocument.spreadsheetml.";
    var partes = [
      ["[Content_Types].xml", cab + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="' + tipo + 'sheet.main+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="' + tipo + 'styles+xml"/>' +
        lista.map(function (h, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="' + tipo + 'worksheet+xml"/>'; }).join("") +
        "</Types>"],
      ["_rels/.rels", cab + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="' + rel + '/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ["xl/workbook.xml", cab + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="' + rel + '"><sheets>' +
        lista.map(function (h, i) { return '<sheet name="' + xml(h.nombre) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join("") +
        '</sheets><calcPr fullCalcOnLoad="1"/></workbook>'],
      ["xl/_rels/workbook.xml.rels", cab + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        lista.map(function (h, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="' + rel + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join("") +
        '<Relationship Id="rId' + (lista.length + 1) + '" Type="' + rel + '/styles" Target="styles.xml"/></Relationships>'],
      ["xl/styles.xml", g.EXCEL_ESTILOS]
    ];
    lista.forEach(function (h, i) { partes.push(["xl/worksheets/sheet" + (i + 1) + ".xml", h.generica ? hojaLibreXml(h) : hojaXml(h)]); });
    return zip(partes);
  }

  g.Excel = { hojas: hojas, hojasCarros: hojasCarros, archivo: archivo };
})(globalThis);
