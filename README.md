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
6. **Actualización 3.** Pegar `supabase/supabase-contabilidad-actualizacion-3.sql`
   en el SQL Editor y dar Run. Crea los rubros, los carros (a partir de las
   placas ya anotadas) y las tablas de costos, que solo ve el administrador.
7. **Actualización 4.** Pegar `supabase/supabase-contabilidad-actualizacion-4.sql`
   en el SQL Editor y dar Run. Permite archivar carros.
8. **Publicar.** Es una página estática, sin compilación: se publica la raíz
   de este repositorio en un hosting con HTTPS (GitHub Pages, Vercel o
   Netlify). El enlace que entregue el hosting es el de la app.
9. **Cuentas.** El administrador entra a la app → Más → Cuentas, pone en cada
   caja la plata que hay hoy (saldo inicial) y crea Nequi y bancos.

## Carros, costos y rubros

El administrador entra directo a **Carros**: cada carro (placa, marca, línea y
modelo) tiene su propia contabilidad.

- **Costo real** = lo que costó + los gastos que anota el administrador a esa
  placa (rubros a descontar) + los egresos que Richard y Stiven anotan con esa
  placa. No hay que repetirlos: lo que pagan las cajas con una placa cuenta solo.
- **Placas nuevas:** cuando alguien anota una placa que no existe, el carro se
  crea solo, sin marca ni modelo, y el administrador lo completa.
- **Vendidos:** al marcar un carro como vendido (precio y fecha) pasa a
  *Vendidos* con su utilidad o pérdida: precio de venta menos costo real.
- **Archivados:** los carros que ya no importan (por ejemplo, los de antes de
  empezar la contabilidad formal) se archivan, uno a uno desde su ficha o
  varios a la vez con *Elegir varios para archivar*. Dejan de salir en Activos
  y Vendidos y de sumar en lo invertido, pero conservan todo su historial y se
  pueden sacar del archivo cuando se quiera.
- **Rubros:** cada ingreso y egreso se clasifica en un rubro (transporte,
  combustible, parqueadero, trámites, oficina...). El administrador ve el
  informe por mes y por caja en *Rubros*, y agrega o desactiva rubros en
  *Más → Rubros*.
- Los asesores ven la placa, marca y modelo de los carros, pero **nunca** lo que
  costaron, los gastos del administrador ni la utilidad.
- **Excel de carros:** *Descargar los carros activos* (resumen y una hoja por
  placa) o el de un solo carro.

Para clasificar en rubros los movimientos que ya estaban cargados desde el
Excel de la empresa, se usa un script con palabras de su negocio. Está en
`privado/` (no se sube a GitHub).

## Contabilidad familiar (carpeta `familia/`)

Un espacio aparte para una persona de la familia: casa, carros propios,
máquinas, obras y préstamos. Comparte el hosting y el proyecto de Supabase,
pero no los datos: la empresa de carros no ve nada de aquí, ni al revés.

Puesta en marcha:

1. Correr `supabase/supabase-familia.sql` en el SQL Editor.
2. Crear el usuario en Authentication → Users → Add user (*Auto Confirm User*).
3. Darle acceso insertándolo en `fam_usuarios` (el script con su correo y sus
   primeras cuentas se guarda fuera del repositorio, en `privado/`).
4. Ella abre `https://SU-ENLACE/familia/` y la instala en su celular.

Cómo funciona:

- Cada **casa, carro, máquina u obra** lleva sus ingresos y gastos por
  categoría. En una máquina se anotan además el cliente y las horas o días.
- **Préstamos:** los que le deben y los que debe. El interés es mensual y
  simple, sobre el capital que falta, y se causa al cumplirse cada mes. Cada
  abono se separa en interés y capital.
- No maneja saldos de cuentas y necesita internet para guardar.
- Nada se borra: se anula con un motivo. Se descarga todo en Excel desde *Más*.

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
| Carros, costos, ventas y rubros | Sí | Solo placa, marca y modelo |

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
- Corregir, anular y manejar cuentas, carros, gastos de carros y rubros
  necesitan internet.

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
