/* Lo que habla con Supabase en la contabilidad familiar.
   Usa la misma sesión de la app principal. */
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
      e.status = r.status || r.error.status;
      throw e;
    }
    return r.data;
  }
  /* Supabase entrega máximo 1000 filas por consulta. */
  async function todo(tabla, orden) {
    var filas = [], paso = 1000;
    for (var desde = 0; ; desde += paso) {
      var lote = exigir(await cliente.from(tabla).select("*").order(orden, { ascending: false })
        .order("id").range(desde, desde + paso - 1));
      filas = filas.concat(lote);
      if (lote.length < paso) return filas;
    }
  }
  async function guardar(consulta) {
    var filas = exigir(await consulta.select("id"));
    if (!filas.length) throw new Error("No tiene permiso para guardar esto.");
    return filas[0].id;
  }

  g.FamApi = {
    async entrar(correo, clave) {
      var data = exigir(await cliente.auth.signInWithPassword({ email: correo, password: clave }));
      return data.user.id;
    },
    async salir() {
      try { await cliente.auth.signOut({ scope: "local" }); } catch (e) { /* sin señal */ }
      localStorage.removeItem(cfg.CLAVE_SESION);
    },
    async usuarioActual() {
      var r = await cliente.auth.getSession();
      return r.data.session ? r.data.session.user.id : null;
    },
    /* La ficha de la persona en la contabilidad familiar, o null. */
    async miFicha(id) {
      var filas = exigir(await cliente.from("fam_usuarios").select("id,nombre,activo").eq("id", id));
      return filas.length && filas[0].activo ? filas[0] : null;
    },
    async datos() {
      var r = await Promise.all([
        todo("fam_areas", "creado_en"), todo("fam_movimientos", "fecha"),
        todo("fam_prestamos", "fecha"), todo("fam_abonos", "fecha")
      ]);
      return { areas: r[0].reverse(), movimientos: r[1], prestamos: r[2], abonos: r[3] };
    },
    guardarArea(id, datos) {
      return guardar(id ? cliente.from("fam_areas").update(datos).eq("id", id) : cliente.from("fam_areas").insert(datos));
    },
    crear(tabla, datos) {
      return guardar(cliente.from(tabla).insert(datos));
    },
    anular(tabla, id, motivo) {
      return guardar(cliente.from(tabla).update({ anulado: true, motivo_anulacion: motivo }).eq("id", id));
    }
  };
})(globalThis);
