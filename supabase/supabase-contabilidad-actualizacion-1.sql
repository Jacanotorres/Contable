-- ============================================================
-- Actualización 1 de la contabilidad.
-- Correr en el SQL Editor DESPUÉS de supabase-contabilidad.sql y de
-- supabase-contabilidad-usuarios.sql. Se puede repetir sin dañar nada.
-- ============================================================

begin;

-- 1. Número consecutivo de cada movimiento, asignado por la base de datos.
alter table public.cont_movimientos
  add column if not exists numero bigint generated always as identity;
create unique index if not exists cont_mov_numero on public.cont_movimientos (numero);

-- 2. Una caja de efectivo para cada persona que todavía no tenga cuentas.
insert into public.cont_cuentas (nombre, tipo, propietario)
select 'Efectivo', 'efectivo', u.id
from public.cont_usuarios u
where u.activo
  and not exists (select 1 from public.cont_cuentas c where c.propietario = u.id);

commit;

-- Verificación: debe salir una fila por persona con sus cuentas.
-- Si no sale nadie, falta correr supabase-contabilidad-usuarios.sql.
select u.nombre, u.es_admin, count(c.id) as cuentas
from public.cont_usuarios u
left join public.cont_cuentas c on c.propietario = u.id and c.activa
where u.activo
group by u.id, u.nombre, u.es_admin
order by u.es_admin desc, u.nombre;
