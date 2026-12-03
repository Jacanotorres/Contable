/* Genera el .xlsx con el mismo formato del libro de la empresa: una hoja por
   caja y por mes ("Richard - Enero"). No usa librerías, funciona sin internet. */
(function (g) {
  "use strict";
  var MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
               "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

  /* cajas: "p:<usuario>", "p:empresa" o el id de una cuenta.
     mes: "AAAA-MM" o "" para todos. Lo anulado y lo sin subir no va. */
  function hojas(movs, cuentas, usuarios, cajas, mes) {
    var L = g.Logica;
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
          placa: f.mov.placa || "", concepto: f.mov.concepto,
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
      texto("E4", 46, "") + texto("F4", 9, "Ingresos:") + texto("G4", 9, "Egresos:") + texto("H4", 9, "Saldo:") + texto("I4", 8, "N.º:"), alto);
    fila(5, texto("A5", 10, "") + texto("B5", 11, "") + texto("C5", 47, "Inicio De Mes:") + texto("D5", 48, "") + texto("E5", 49, "") +
      numero("F5", 12, null) + numero("G5", 12, null) + numero("H5", 13, h.inicio, "D2-G5+F5") + texto("I5", 26, ""), alto);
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
        (m && m.numero ? numero("I" + r, 26, m.numero) : texto("I" + r, 26, "")), alto);
    }
    var col = function (a, b, ancho, estilo) {
      return '<col min="' + a + '" max="' + b + '" width="' + ancho + '" style="' + estilo + '" customWidth="1"/>';
    };
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="5" topLeftCell="A6" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      '<sheetFormatPr defaultColWidth="11.5" defaultRowHeight="13"/><cols>' +
      col(1, 1, 11, 26) + col(2, 2, 11.5, 27) + col(3, 3, 24, 16) + col(4, 4, 6.7, 28) + col(5, 5, 20, 28) +
      col(6, 8, 14.7, 17) + col(9, 9, 8, 26) +
      "</cols><sheetData>" + filas.join("") + "</sheetData>" +
      '<mergeCells count="' + uniones.length + '">' + uniones.map(function (u) { return '<mergeCell ref="' + u + '"/>'; }).join("") + "</mergeCells>" +
      '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>' +
      '<pageSetup orientation="portrait" fitToHeight="0"/></worksheet>';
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
    lista.forEach(function (h, i) { partes.push(["xl/worksheets/sheet" + (i + 1) + ".xml", hojaXml(h)]); });
    return zip(partes);
  }

  g.Excel = { hojas: hojas, archivo: archivo };
})(globalThis);
