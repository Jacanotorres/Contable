# App de contabilidad — Te Compro Tu Auto

App web instalable (Android y iPhone) para llevar la plata de cada persona,
con ingresos, egresos y traspasos por placa. Usa el mismo proyecto de
Supabase de la página web (la conexión está en `js/config.js`).

## Puesta en marcha (una sola vez)

1. **Base de datos.** En Supabase → SQL Editor → New query, pegar todo
   `supabase/supabase-contabilidad.sql` y dar Run.
2. **Usuarios.** En Supabase → Authentication → Users → Add user, crear a las
   3 personas (marcar *Auto Confirm User*). Si alguien ya entra al panel de la
   web, se usa esa misma cuenta.
3. **Permisos.** Abrir `supabase/supabase-contabilidad-usuarios.sql`, pegarlo en el SQL
   Editor, cambiar allí los correos y nombres, y dar Run. La consulta final
   debe mostrar las 3 personas. `true` = administrador.
4. **Publicar.** Es una página estática, sin compilación: se publica la raíz
   de este repositorio en un hosting con HTTPS (GitHub Pages, Vercel o
   Netlify). El enlace que entregue el hosting es el de la app.
5. **Cuentas.** El administrador entra a la app → Más → Cuentas y crea el
   efectivo, Nequi y bancos de cada persona y de la empresa, con la plata que
   hay hoy en cada una (saldo inicial).

## Instalar en los celulares

- **iPhone:** abrir el enlace en Safari → botón Compartir → *Agregar a inicio*.
  Luego abrir el ícono nuevo e iniciar sesión **desde ahí**.
- **Android:** abrir el enlace en Chrome → menú ⋮ → *Instalar app* (o
  *Agregar a pantalla principal*).

## Cómo funciona

| | Administrador | Asesor |
|---|---|---|
| Ver saldos | Todos | Solo sus cuentas |
| Ver movimientos | Todos | Los que anotó y los que tocan sus cuentas |
| Anotar desde | Cualquier cuenta | Sus cuentas y las de la empresa |
| Pasar plata a | Cualquier cuenta | Cualquier cuenta |
| Corregir / anular | Sí | No |
| Crear cuentas y exportar a Excel | Sí | No |

- Un **traspaso** cambia dos saldos y no cuenta como ingreso ni egreso.
- **Nada se borra.** Anular pide un motivo; cada corrección guarda cómo estaba
  antes (tabla `cont_historial`).
- La **foto** del recibo se agrega al anotar el movimiento. Queda privada.
- Tener cuenta en el panel de la web **no** da acceso a la contabilidad.

## Sin internet

- La primera vez hay que iniciar sesión con internet.
- Sin señal se puede anotar: queda marcado *Sin subir* y se sube solo cuando
  vuelve la conexión, con la app abierta.
- Mientras haya algo *Sin subir*, no desinstalar la app ni borrar los datos del
  navegador: ese movimiento solo está en el celular.
- Corregir, anular y manejar cuentas necesitan internet.

## Recomendaciones

- Exportar a Excel cada mes (Más → Exportar todo a Excel) como respaldo.
- Si alguien deja la empresa, quitarle el acceso con la línea comentada al
  final de `supabase/supabase-contabilidad-usuarios.sql`.
- Si se cambia algo de la app, subir el número de `VERSION` en `sw.js`.

## Pruebas

```bash
npm test
```

Prueba los cálculos y la subida de pendientes. Los permisos de la base de datos
se prueban en una base local (la primera vez requiere `npm install`):

```bash
npm run test:permisos
```
