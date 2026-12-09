-- ============================================================
-- Actualización 4: carros archivados.
-- Correr en el SQL Editor DESPUÉS de la actualización 3.
-- Se puede repetir sin dañar nada.
--
-- Un carro archivado deja de aparecer en Activos y Vendidos y no suma en lo
-- invertido; conserva todo su historial y se puede sacar del archivo cuando
-- se quiera. Es independiente de si está activo o vendido.
-- ============================================================

begin;

alter table public.cont_vehiculos
  add column if not exists archivado boolean not null default false;

commit;

-- Verificación: carros por situación.
select case when archivado then 'archivado' else estado end as situacion, count(*) as carros
from public.cont_vehiculos
group by 1
order by 1;
