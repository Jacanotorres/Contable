-- ============================================================
-- Dar acceso a la contabilidad.
--
-- 1. Primero cree cada usuario en Supabase:
--    Dashboard -> Authentication -> Users -> Add user
--    (correo + contraseña, marcando "Auto Confirm User").
--    Si la persona ya entra al panel de la web, use ese mismo correo.
-- 2. Cambie abajo los correos y nombres, y corra esto en el SQL Editor.
--    true = administrador (ve todo, corrige y anula).
-- ============================================================

insert into public.cont_usuarios (id, nombre, es_admin)
select u.id, v.nombre, v.es_admin
from (values
  ('correo-admin@ejemplo.com', 'Nombre 1', true),
  ('correo-persona2@ejemplo.com', 'Nombre 2', false),
  ('correo-persona3@ejemplo.com', 'Nombre 3', false)
) as v(email, nombre, es_admin)
join auth.users u on lower(u.email) = lower(v.email)
on conflict (id) do update
  set nombre = excluded.nombre, es_admin = excluded.es_admin, activo = true;

-- Verificación: deben aparecer las 3 personas.
select c.nombre, u.email, c.es_admin, c.activo
from public.cont_usuarios c join auth.users u on u.id = c.id
order by c.nombre;

-- Para quitarle el acceso a alguien (sin borrar sus movimientos):
-- update public.cont_usuarios set activo = false
-- where id = (select id from auth.users where email = 'correo@ejemplo.com');
