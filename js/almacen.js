/* Memoria del celular (IndexedDB): movimientos por subir y la última copia
   de los datos, para poder trabajar sin internet. */
(function (g) {
  "use strict";
  var abierta = null;

  function abrir() {
    if (abierta) return abierta;
    abierta = new Promise(function (ok, mal) {
      var r = indexedDB.open("cont-tcta", 1);
      r.onupgradeneeded = function () {
        r.result.createObjectStore("pendientes", { keyPath: "id" });
        r.result.createObjectStore("copia", { keyPath: "usuario" });
      };
      r.onsuccess = function () { ok(r.result); };
      r.onerror = function () { abierta = null; mal(r.error); };
    });
    return abierta;
  }

  /* Resuelve cuando la transacción queda guardada de verdad. */
  function operar(almacen, modo, accion) {
    return abrir().then(function (db) {
      return new Promise(function (ok, mal) {
        var tx = db.transaction(almacen, modo);
        var peticion = accion(tx.objectStore(almacen));
        tx.oncomplete = function () { ok(peticion.result); };
        tx.onerror = tx.onabort = function () { mal(tx.error || peticion.error); };
      });
    });
  }

  g.Almacen = {
    guardarPendiente: function (item) {
      return operar("pendientes", "readwrite", function (s) { return s.put(item); });
    },
    pendientes: function (usuario) {
      return operar("pendientes", "readonly", function (s) { return s.getAll(); }).then(function (todos) {
        return todos.filter(function (p) { return p.usuario === usuario; })
                    .sort(function (a, b) { return a.anotado - b.anotado; });
      });
    },
    quitarPendiente: function (id) {
      return operar("pendientes", "readwrite", function (s) { return s.delete(id); });
    },
    guardarCopia: function (usuario, datos) {
      return operar("copia", "readwrite", function (s) { return s.put({ usuario: usuario, datos: datos }); });
    },
    leerCopia: function (usuario) {
      return operar("copia", "readonly", function (s) { return s.get(usuario); })
        .then(function (r) { return r ? r.datos : null; });
    },
    borrarCopia: function (usuario) {
      return operar("copia", "readwrite", function (s) { return s.delete(usuario); });
    }
  };
})(globalThis);
