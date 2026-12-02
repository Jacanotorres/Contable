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

    async sesionLista(usuario) {
      if (!navigator.onLine) return false;
      var r = await cliente.auth.getSession();
      return !!(r.data.session && r.data.session.user.id === usuario);
    },

    async datos() {
      var r = await Promise.all([
        cliente.from("cont_usuarios").select("id,nombre,es_admin,activo").order("nombre").then(exigir),
        cliente.rpc("cont_cuentas_visibles").then(exigir),
        todosLosMovimientos()
      ]);
      return { usuarios: r[0], cuentas: r[1], movimientos: r[2] };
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

    async enlaceFoto(ruta) {
      return exigir(await cliente.storage.from("recibos").createSignedUrl(ruta, 600)).signedUrl;
    }
  };
})(globalThis);
