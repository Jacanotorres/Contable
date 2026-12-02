/* Sube los movimientos pendientes, en el orden en que se anotaron.
   Un movimiento solo se quita del celular cuando el servidor lo confirma. */
(function (g) {
  "use strict";

  g.crearSincronizador = function (almacen, api, logica) {
    var enCurso = null;

    async function recorrer(usuario) {
      var resultado = { subidos: 0, rechazados: 0, sinConexion: false };
      /* Sin sesión válida no se envía nada: el servidor lo rechazaría. */
      if (!(await api.sesionLista(usuario))) { resultado.sinConexion = true; return resultado; }
      var lista = await almacen.pendientes(usuario);
      for (var item of lista) {
        if (item.error) continue;
        try {
          await api.subir(item);
        } catch (e) {
          var clase = logica.clasificarError(e);
          if (clase === "reintentar") { resultado.sinConexion = true; break; }
          if (clase === "rechazado") {
            item.error = e.message || "El servidor rechazó el movimiento.";
            await almacen.guardarPendiente(item);
            resultado.rechazados++;
            continue;
          }
        }
        await almacen.quitarPendiente(item.id);
        resultado.subidos++;
      }
      return resultado;
    }

    return function sincronizar(usuario) {
      if (enCurso) return enCurso.then(function () { return sincronizar(usuario); });
      enCurso = recorrer(usuario).finally(function () { enCurso = null; });
      return enCurso;
    };
  };
})(globalThis);
