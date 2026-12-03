# App de contabilidad — Te Compro Tu Auto

App web instalable (Android y iPhone) para llevar la plata de cada persona,
con ingresos y egresos por placa. Usa el mismo proyecto de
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
4. **Actualización 1.** Pegar `supabase/supabase-contabilidad-actualizacion-1.sql`
   en el SQL Editor y dar Run. Numera los movimientos y le crea a cada persona
   su caja de *Efectivo*.
5. **Actualización 2.** Pegar `supabase/supabase-contabilidad-actualizacion-2.sql`
   en el SQL Editor y dar Run. Deja solo ingresos y egresos.
6. **Publicar.** Es una página estática, sin compilación: se publica la raíz
   de este repositorio en un hosting con HTTPS (GitHub Pages, Vercel o
   Netlify). El enlace que entregue el hosting es el de la app.
7. **Cuentas.** El administrador entra a la app → Más → Cuentas, pone en cada
   caja la plata que hay hoy (saldo inicial) y crea Nequi y bancos.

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
| Corregir / anular | Sí | No |
| Crear cuentas y exportar a Excel | Sí | No |

- Cada movimiento muestra **número, fecha, concepto, placa, ingreso, egreso y
  saldo**. El número lo asigna la base de datos al subir. El saldo es el de la
  caja de la persona (o de la empresa) después de ese movimiento; al filtrar
  por una cuenta, es el de esa cuenta.
- Pasar plata entre personas se anota como un egreso de quien entrega y un
  ingreso de quien recibe.
- **Nada se borra.** Anular pide un motivo; cada corrección guarda cómo estaba
  antes (tabla `cont_historial`).
- **Excel:** se descarga con el formato del libro de la empresa, una hoja por
  caja y por mes ("Richard - Enero"). En *Codigo* va la placa y al final el
  número del movimiento. Lo anulado y lo sin subir no sale.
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

- Exportar a Excel cada mes (Más → Excel completo) como respaldo.
- Si alguien deja la empresa, quitarle el acceso con la línea comentada al
  final de `supabase/supabase-contabilidad-usuarios.sql`.
- Si se cambia algo de la app, subir el número de `VERSION` en `sw.js` y
  `VERSION_APP` en `js/app.js` (se ve en *Más*).

## Pruebas

```bash
npm test
```

Prueba los cálculos y la subida de pendientes. Los permisos de la base de datos
se prueban en una base local (la primera vez requiere `npm install`):

```bash
npm run test:permisos
```
