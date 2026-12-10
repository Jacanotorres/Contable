/* Todo lo que habla con Supabase. */
(function (g) {
  "use strict";
  var cfg = g.CONFIG;
  var cliente = g.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_PUBLIC_KEY, {
    auth: { storageKey: cfg.CLAVE_SESION }
  });

  function exigir(r) {
    if (r.error) {
      var e = new Error(r.error.message || "Error de conexión");
      e.code = r.error.code;
      e.status = r.status || r.error.status || r.error.statusCode;
      e.error = r.error.error;
      throw e;
    }
    return r.data;
  }

  /* Supabase entrega máximo 1000 filas por consulta. */
  async function todosLosMovimientos() {
    var filas = [], paso = 1000;
    for (var desde = 0; ; desde += paso) {
      var lote = exigir(await cliente.from("cont_movimientos").select("*")
        .order("fecha", { ascending: false }).order("creado_en", { ascending: false })
        .order("id").range(desde, desde + paso - 1));
      filas = filas.concat(lote);
      if (lote.length < paso) return filas;
    }
  }

  /* Las tablas nuevas pueden no existir todavía (antes de correr el SQL):
     en ese caso la app sigue funcionando sin carros ni rubros. */
  async function tolerante(consulta) {
    try { return exigir(await consulta); }
    catch (e) {
      if (e.code === "42P01" || e.code === "PGRST205" || /does not exist|schema cache/i.test(e.message)) return [];
      throw e;
    }
  }
  async function unaFila(consulta, mensaje) {
    var filas = exigir(await consulta);
    if (!filas.length) throw new Error(mensaje);
    return filas[0];
  }

  g.Api = {
    async entrar(correo, clave) {
      var data = exigir(await cliente.auth.signInWithPassword({ email: correo, password: clave }));
      return data.user.id;
    },

    async salir() {
      /* "local": no cierra la sesión de esa persona en otros equipos. */
      try { await cliente.auth.signOut({ scope: "local" }); } catch (e) { /* sin señal */ }
      localStorage.removeItem(cfg.CLAVE_SESION);
    },

    /* false solo si la sesión se cerró de verdad (no por falta de señal). */
    haySesionGuardada() {
      return localStorage.getItem(cfg.CLAVE_SESION) !== null;
    },

    /* ¿Esta persona es de la contabilidad familiar (carpeta familia/)? */
    async esFamilia(id) {
      var r = await cliente.from("fam_usuarios").select("id").eq("id", id);
      return !r.error && r.data.length > 0;
    },

    async sesionDeFamilia() {
      var r = await cliente.auth.getSession();
      return !!r.data.session && this.esFamilia(r.data.session.user.id);
    },

    async sesionLista(usuario) {
      if (!navigator.onLine) return false;
      var r = await cliente.auth.getSession();
      return !!(r.data.session && r.data.session.user.id === usuario);
    },

    async datos() {
      var r = await Promise.all([
        cliente.from("cont_usuarios").select("id,nombre,es_admin,activo").order("nombre").then(exigir),
        cliente.rpc("cont_cuentas_visibles").then(exigir),
        todosLosMovimientos(),
        tolerante(cliente.from("cont_rubros").select("*").order("tipo").order("orden").order("nombre")),
        tolerante(cliente.from("cont_vehiculos").select("*").order("placa")),
        tolerante(cliente.from("cont_vehiculo_finanzas").select("*")),
        tolerante(cliente.from("cont_vehiculo_gastos").select("*").order("fecha", { ascending: false }))
      ]);
      return { usuarios: r[0], cuentas: r[1], movimientos: r[2], rubros: r[3], vehiculos: r[4], finanzas: r[5], gastos: r[6] };
    },

    /* Solo lo de carros y rubros (poco): se usa tras guardar algo ahí. */
    async datosCarros() {
      var r = await Promise.all([
        tolerante(cliente.from("cont_rubros").select("*").order("tipo").order("orden").order("nombre")),
        tolerante(cliente.from("cont_vehiculos").select("*").order("placa")),
        tolerante(cliente.from("cont_vehiculo_finanzas").select("*")),
        tolerante(cliente.from("cont_vehiculo_gastos").select("*").order("fecha", { ascending: false }))
      ]);
      return { rubros: r[0], vehiculos: r[1], finanzas: r[2], gastos: r[3] };
    },

    async subir(item) {
      if (item.foto) {
        var s = await cliente.storage.from("recibos")
          .upload(item.mov.foto_path, item.foto, { contentType: "image/jpeg" });
        if (s.error) {
          var e = new Error(s.error.message);
          e.status = s.error.statusCode || s.error.status;
          e.error = s.error.error;
          if (g.Logica.clasificarError(e) !== "duplicado") throw e;
        }
      }
      exigir(await cliente.from("cont_movimientos").insert(item.mov));
    },

    async corregir(id, cambios) {
      var filas = exigir(await cliente.from("cont_movimientos").update(cambios).eq("id", id).select("id"));
      if (!filas.length) throw new Error("No tiene permiso para cambiar este movimiento.");
    },

    async guardarCuenta(id, cuenta) {
      var q = id ? cliente.from("cont_cuentas").update(cuenta).eq("id", id)
                 : cliente.from("cont_cuentas").insert(cuenta);
      var filas = exigir(await q.select("id"));
      if (!filas.length) throw new Error("No tiene permiso para cambiar cuentas.");
    },

    async guardarRubro(id, rubro) {
      var q = id ? cliente.from("cont_rubros").update(rubro).eq("id", id) : cliente.from("cont_rubros").insert(rubro);
      await unaFila(q.select("id"), "No tiene permiso para cambiar rubros.");
    },

    /* Devuelve el id del carro (nuevo o existente). */
    async guardarVehiculo(id, datos) {
      var q = id ? cliente.from("cont_vehiculos").update(datos).eq("id", id) : cliente.from("cont_vehiculos").insert(datos);
      return (await unaFila(q.select("id"), "No tiene permiso para cambiar carros.")).id;
    },

    async guardarFinanzas(vehiculoId, datos) {
      var fila = Object.assign({ vehiculo_id: vehiculoId }, datos);
      await unaFila(cliente.from("cont_vehiculo_finanzas").upsert(fila, { onConflict: "vehiculo_id" }).select("vehiculo_id"),
        "No tiene permiso para anotar costos.");
    },

    /* Archivar o sacar del archivo a varios carros a la vez. */
    async archivarVehiculos(ids, archivado) {
      var filas = exigir(await cliente.from("cont_vehiculos").update({ archivado: archivado }).in("id", ids).select("id"));
      if (filas.length !== ids.length) throw new Error("No tiene permiso para archivar carros.");
    },

    async eliminarVehiculo(id) {
      await unaFila(cliente.from("cont_vehiculos").delete().eq("id", id).select("id"),
        "Este carro ya tiene movimientos o gastos y no se puede eliminar.");
    },

    async crearGasto(gasto) {
      await unaFila(cliente.from("cont_vehiculo_gastos").insert(gasto).select("id"), "No tiene permiso para anotar gastos.");
    },

    async anularGasto(id, motivo) {
      await unaFila(cliente.from("cont_vehiculo_gastos").update({ anulado: true, motivo_anulacion: motivo }).eq("id", id).select("id"),
        "No tiene permiso para anular este gasto.");
    },

    async enlaceFoto(ruta) {
      return exigir(await cliente.storage.from("recibos").createSignedUrl(ruta, 600)).signedUrl;
    }
  };
})(globalThis);
