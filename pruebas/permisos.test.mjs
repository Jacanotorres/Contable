import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import assert from "node:assert";
const R = new URL("../supabase", import.meta.url).pathname;
const db = new PGlite();
const A = "00000000-0000-0000-0000-00000000000a", B = "00000000-0000-0000-0000-00000000000b",
      C = "00000000-0000-0000-0000-00000000000c", X = "00000000-0000-0000-0000-00000000000f";
/* Imitación mínima de lo que Supabase ya trae. */
await db.exec(`
create role anon; create role authenticated;
create schema auth; create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (bucket_id text, name text);
create function storage.foldername(n text) returns text[] language sql immutable as $$ select (string_to_array(n,'/'))[1:array_length(string_to_array(n,'/'),1)-1] $$;
alter table storage.objects enable row level security;
grant usage on schema public, auth, storage to anon, authenticated;
grant execute on all functions in schema auth, storage to anon, authenticated;
grant select, insert, update, delete on storage.objects to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
insert into auth.users values ('${A}','correo-admin@ejemplo.com'),('${B}','correo-persona2@ejemplo.com'),('${C}','correo-persona3@ejemplo.com'),('${X}','web@ejemplo.com');
`);
await db.exec(fs.readFileSync(R + "/supabase-contabilidad.sql", "utf8"));
await db.exec(fs.readFileSync(R + "/supabase-contabilidad-usuarios.sql", "utf8"));

let n = 0; const ok = (m) => console.log("✔", ++n, m);
async function como(uid, rol = "authenticated") { await db.exec(`reset role; set test.uid = '${uid || ""}'; set role ${rol};`); }
const q = async (s, p) => (await db.query(s, p)).rows;
const falla = async (s, re) => assert.rejects(() => db.query(s), re);

await como(null, "anon");
for (const t of ["cont_usuarios", "cont_cuentas", "cont_movimientos", "cont_historial"]) await falla(`select * from ${t}`, /permission denied/);
await falla(`select * from cont_cuentas_visibles()`, /permission denied/);
await falla(`insert into cont_movimientos(tipo,valor,cuenta_id,concepto,fecha) values('egreso',1,gen_random_uuid(),'x','2026-12-02')`, /permission denied/);
assert.equal((await q(`select * from storage.objects`)).length, 0);
ok("sin sesión no se lee ni escribe nada");

await como(A);
const cta = async (nom, dueno, saldo) => (await q(`insert into cont_cuentas(nombre,tipo,propietario,saldo_inicial) values($1,'efectivo',$2,$3) returning id`, [nom, dueno, saldo]))[0].id;
const ca = await cta("A", A, 5000), cb = await cta("B", B, 2000), cc = await cta("C", C, 700), emp = await cta("Empresa", null, 90000);
ok("el administrador crea cuentas");

const mov = (tipo, valor, o, d, extra = {}) => `insert into cont_movimientos(id,tipo,valor,cuenta_id,cuenta_destino_id,placa,concepto,fecha,foto_path,creado_por)
 values(${extra.id ? `'${extra.id}'` : "gen_random_uuid()"},'${tipo}',${valor},'${o}',${d ? `'${d}'` : "null"},${extra.placa ? `'${extra.placa}'` : "null"},'x','2026-12-02',${extra.foto ? `'${extra.foto}'` : "null"},'${extra.por || B}')`;

await como(X);
assert.equal((await q(`select * from cont_cuentas`)).length, 0);
assert.equal((await q(`select * from cont_cuentas_visibles()`)).length, 0);
assert.equal((await q(`select * from cont_usuarios`)).length, 0);
await falla(mov("egreso", 1, emp, null, { por: X }), /row-level security|foreign key/);
ok("una cuenta de la web sin acceso no ve ni anota nada");

await como(B);
assert.deepEqual((await q(`select id from cont_cuentas`)).map(r => r.id), [cb]);
let v = await q(`select id, saldo, saldo_inicial from cont_cuentas_visibles()`);
assert.equal(v.length, 4);
assert.deepEqual(v.filter(r => r.saldo !== null).map(r => r.id), [cb]);
assert.deepEqual(v.filter(r => r.saldo_inicial !== null).map(r => r.id), [cb]);
ok("el asesor ve los nombres de las cuentas pero solo su saldo");

const id1 = "11111111-1111-1111-1111-111111111111", id2 = "22222222-2222-2222-2222-222222222222";
await db.query(mov("egreso", 300, cb, null, { id: id1, placa: "abc-123", foto: `${B}/1.jpg`, por: A }));
await db.query(mov("egreso", 1000, emp));
await db.query(mov("traspaso", 100, cb, cc, { id: id2 }));
let r = await q(`select placa, creado_por from cont_movimientos where id='${id1}'`);
assert.deepEqual(r[0], { placa: "ABC123", creado_por: B });
ok("anota desde su caja, paga desde la empresa y pasa plata; no puede firmar por otro");

await falla(mov("egreso", 1, ca), /row-level security/);
await falla(mov("traspaso", 1, ca, cb), /row-level security/);
await falla(mov("egreso", 1, cb, null, { foto: `${A}/robo.jpg` }), /row-level security/);
await falla(mov("traspaso", 1, cb, cb), /cont_traspaso_valido/);
await falla(mov("egreso", 0, cb), /check/);
await falla(mov("egreso", 1, cb, null, { id: id1 }), /duplicate key/);
ok("no saca plata de otra persona; rechaza datos inválidos y duplicados");

assert.equal((await db.query(`update cont_movimientos set valor=1`)).affectedRows, 0);
await falla(`delete from cont_movimientos`, /permission denied/);
assert.equal((await db.query(`update cont_cuentas set saldo_inicial=999999`)).affectedRows, 0);
await falla(`insert into cont_cuentas(nombre,tipo) values('z','banco')`, /row-level security/);
await falla(`update cont_usuarios set es_admin=true`, /permission denied/);
assert.equal((await q(`select * from cont_historial`)).length, 0);
ok("el asesor no corrige, no borra, no toca cuentas ni se hace administrador");

await db.query(`insert into storage.objects values('recibos','${B}/1.jpg')`);
await falla(`insert into storage.objects values('recibos','${A}/x.jpg')`, /row-level security/);
await como(C);
assert.deepEqual((await q(`select id from cont_movimientos`)).map(x => x.id), [id2]);
assert.equal((await q(`select * from storage.objects`)).length, 0);
await como(A);
await db.query(`insert into storage.objects values('recibos','${A}/a.jpg')`);
assert.equal((await q(`select * from storage.objects`)).length, 2);
await como(B);
assert.deepEqual((await q(`select name from storage.objects`)).map(x => x.name), [`${B}/1.jpg`]);
ok("cada quien ve solo sus movimientos y recibos; el que recibe plata ve el traspaso");

await como(A);
assert.equal((await q(`select * from cont_movimientos`)).length, 3);
const saldos = async () => Object.fromEntries((await q(`select nombre, saldo from cont_cuentas_visibles()`)).map(x => [x.nombre, Number(x.saldo)]));
assert.deepEqual(await saldos(), { A: 5000, B: 1600, C: 800, Empresa: 89000 });
ok("el administrador ve todo y los saldos cuadran");

await db.query(`update cont_movimientos set valor=500 where id='${id1}'`);
await falla(`update cont_movimientos set anulado=true where id='${id1}'`, /cont_anulacion_con_motivo/);
await db.query(`update cont_movimientos set anulado=true, motivo_anulacion='repetido' where id='${id1}'`);
await falla(`update cont_movimientos set anulado=false where id='${id1}'`, /anulado no se puede/);
r = await q(`select anulado_por, editado_por from cont_movimientos where id='${id1}'`);
assert.deepEqual(r[0], { anulado_por: A, editado_por: A });
assert.equal((await q(`select * from cont_historial`)).length, 2);
await falla(`delete from cont_movimientos`, /permission denied/);
await falla(`delete from cont_historial`, /permission denied/);
assert.equal((await saldos()).B, 1900);
ok("corregir y anular dejan historial; ni el administrador borra");

await db.exec(`reset role; update cont_usuarios set activo=false where id='${B}';`);
await como(B);
assert.equal((await q(`select * from cont_movimientos`)).length, 0);
assert.equal((await q(`select * from cont_cuentas`)).length, 0);
await falla(mov("egreso", 1, emp), /row-level security/);
ok("a quien se le quita el acceso deja de ver y anotar");

/* Actualización 1: numeración y caja de efectivo para cada persona. */
await db.exec("reset role");
const act = fs.readFileSync(R + "/supabase-contabilidad-actualizacion-1.sql", "utf8");
await db.exec(`insert into cont_usuarios values ('${X}','Nueva',false,true,now())`);
await db.exec(act); await db.exec(act);
r = await q(`select numero from cont_movimientos order by numero`);
assert.deepEqual(r.map(x => Number(x.numero)), [1, 2, 3]);
assert.equal((await q(`select * from cont_cuentas where propietario='${X}' and nombre='Efectivo'`)).length, 1);
assert.equal((await q(`select * from cont_cuentas where propietario='${A}'`)).length, 1);
ok("la actualización numera lo anotado, crea las cajas que faltan y se puede repetir");

await como(X);
const caja = (await q(`select id from cont_cuentas`))[0].id;
await db.query(mov("ingreso", 10, caja, null, { por: X }));
assert.equal(Number((await q(`select numero from cont_movimientos where creado_por='${X}'`))[0].numero), 4);
await falla(`insert into cont_movimientos(numero,tipo,valor,cuenta_id,concepto,fecha) values(1,'ingreso',1,'${caja}','x','2026-12-02')`, /cannot insert a non-DEFAULT value/);
await como(A);
await falla(`update cont_movimientos set numero=99 where creado_por='${X}'`, /can only be updated to DEFAULT/);
await db.query(`update cont_movimientos set concepto='y' where creado_por='${X}'`);
assert.equal(Number((await q(`select numero from cont_movimientos where creado_por='${X}'`))[0].numero), 4);
ok("el número lo pone la base de datos y no cambia al corregir");

/* Actualización 2: solo ingresos y egresos. */
await db.exec("reset role");
const act2 = fs.readFileSync(R + "/supabase-contabilidad-actualizacion-2.sql", "utf8");
await db.exec(act2); const fin = await db.exec(act2);
assert.equal(fin.at(-1).rows.length, 1);
r = await q(`select anulado, motivo_anulacion from cont_movimientos where id='${id2}'`);
assert.deepEqual(r[0], { anulado: true, motivo_anulacion: "Se quitó la sección de traspaso" });
await como(A);
const ids = Object.fromEntries((await q(`select nombre, id from cont_cuentas where nombre in ('B','C')`)).map(x => [x.nombre, x.id]));
await falla(mov("traspaso", 5, ids.B, ids.C, { por: A }), /cont_solo_ingreso_egreso/);
await db.query(mov("egreso", 5, ids.B, null, { por: A }));
assert.equal((await saldos()).C, 700);
ok("los traspasos viejos quedan anulados y no se aceptan nuevos");
