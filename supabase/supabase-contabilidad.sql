-- ============================================================
-- CONTABILIDAD: cajas por persona, ingresos / egresos / traspasos
-- por placa, con fotos de recibos.
--
-- Ejecutar UNA VEZ en Supabase: Dashboard -> SQL Editor -> New query
-- -> pegar todo este archivo -> Run.
--
-- Después: crear los usuarios y correr supabase-contabilidad-usuarios.sql
--
-- No toca las tablas de la página web. Tener cuenta en el panel de la
-- web NO da acceso a la contabilidad: solo quien esté en cont_usuarios.
-- ============================================================

begin;

-- 1. Quién tiene acceso a la contabilidad
create table public.cont_usuarios (
  id uuid primary key references auth.users(id) on delete restrict,
  nombre text not null,
  es_admin boolean not null default false,
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);

create or replace function public.cont_es_miembro()
returns boolean language sql security definer stable set search_path = '' as $$
  select exists (select 1 from public.cont_usuarios u
                 where u.id = auth.uid() and u.activo);
$$;

create or replace function public.cont_es_admin()
returns boolean language sql security definer stable set search_path = '' as $$
  select exists (select 1 from public.cont_usuarios u
                 where u.id = auth.uid() and u.activo and u.es_admin);
$$;

-- 2. Cuentas: efectivo, Nequi/Daviplata o banco. Sin propietario = de la empresa.
create table public.cont_cuentas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (length(btrim(nombre)) between 1 and 60),
  tipo text not null check (tipo in ('efectivo','billetera','banco')),
  propietario uuid references public.cont_usuarios(id),
  saldo_inicial bigint not null default 0,
  activa boolean not null default true,
  creado_en timestamptz not null default now()
);

create or replace function public.cont_es_mi_cuenta(p_cuenta uuid)
returns boolean language sql security definer stable set search_path = '' as $$
  select exists (select 1 from public.cont_cuentas c
                 where c.id = p_cuenta and c.propietario = auth.uid());
$$;

-- Desde / hacia qué cuenta puede anotar el usuario: las suyas y las de la empresa.
create or replace function public.cont_puede_usar(p_cuenta uuid)
returns boolean language sql security definer stable set search_path = '' as $$
  select exists (select 1 from public.cont_cuentas c
                 where c.id = p_cuenta and c.activa
                   and (public.cont_es_admin()
                        or c.propietario = auth.uid()
                        or c.propietario is null));
$$;

create or replace function public.cont_cuenta_activa(p_cuenta uuid)
returns boolean language sql security definer stable set search_path = '' as $$
  select exists (select 1 from public.cont_cuentas c
                 where c.id = p_cuenta and c.activa);
$$;

-- 3. Movimientos. El id lo genera el celular: así un movimiento anotado
--    sin internet se puede reintentar sin que quede duplicado.
create table public.cont_movimientos (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('ingreso','egreso','traspaso')),
  valor bigint not null check (valor > 0 and valor <= 100000000000),
  cuenta_id uuid not null references public.cont_cuentas(id),
  cuenta_destino_id uuid references public.cont_cuentas(id),
  placa text check (placa is null or placa ~ '^[A-Z0-9]{5,7}$'),
  concepto text not null check (length(btrim(concepto)) between 1 and 300),
  fecha date not null,
  foto_path text,
  creado_por uuid not null default auth.uid() references public.cont_usuarios(id),
  creado_en timestamptz not null default now(),
  anulado boolean not null default false,
  anulado_por uuid references public.cont_usuarios(id),
  anulado_en timestamptz,
  motivo_anulacion text,
  editado_por uuid references public.cont_usuarios(id),
  editado_en timestamptz,
  constraint cont_traspaso_valido check (
    (tipo = 'traspaso' and cuenta_destino_id is not null
       and cuenta_destino_id <> cuenta_id and placa is null)
    or (tipo <> 'traspaso' and cuenta_destino_id is null)
  ),
  constraint cont_anulacion_con_motivo check (
    not anulado or length(btrim(coalesce(motivo_anulacion,''))) > 0
  )
);

create index cont_mov_fecha on public.cont_movimientos (fecha desc, creado_en desc);
create index cont_mov_placa on public.cont_movimientos (placa) where placa is not null;
create index cont_mov_cuenta on public.cont_movimientos (cuenta_id);
create index cont_mov_destino on public.cont_movimientos (cuenta_destino_id);
create index cont_mov_creador on public.cont_movimientos (creado_por);

-- 4. Historial: copia de cómo estaba un movimiento antes de cada corrección.
create table public.cont_historial (
  id bigint generated always as identity primary key,
  movimiento_id uuid not null references public.cont_movimientos(id),
  antes jsonb not null,
  cambiado_por uuid,
  cambiado_en timestamptz not null default now()
);

create or replace function public.cont_antes_de_insertar()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.placa := nullif(upper(regexp_replace(coalesce(new.placa,''), '[^A-Za-z0-9]', '', 'g')), '');
  new.concepto := btrim(new.concepto);
  new.creado_por := coalesce(auth.uid(), new.creado_por);
  new.creado_en := now();
  new.anulado := false;
  new.anulado_por := null;
  new.anulado_en := null;
  new.motivo_anulacion := null;
  new.editado_por := null;
  new.editado_en := null;
  return new;
end;
$$;

create trigger cont_mov_insertar before insert on public.cont_movimientos
  for each row execute function public.cont_antes_de_insertar();

create or replace function public.cont_antes_de_actualizar()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.anulado then
    raise exception 'Un movimiento anulado no se puede modificar';
  end if;
  new.id := old.id;
  new.creado_por := old.creado_por;
  new.creado_en := old.creado_en;
  new.placa := nullif(upper(regexp_replace(coalesce(new.placa,''), '[^A-Za-z0-9]', '', 'g')), '');
  new.concepto := btrim(new.concepto);
  if new.anulado then
    new.anulado_por := auth.uid();
    new.anulado_en := now();
  else
    new.anulado_por := null;
    new.anulado_en := null;
    new.motivo_anulacion := null;
    new.editado_por := auth.uid();
    new.editado_en := now();
  end if;
  insert into public.cont_historial (movimiento_id, antes, cambiado_por)
  values (old.id, to_jsonb(old), auth.uid());
  return new;
end;
$$;

create trigger cont_mov_actualizar before update on public.cont_movimientos
  for each row execute function public.cont_antes_de_actualizar();

-- 5. Permisos. Nadie sin sesión ve nada, y nadie puede borrar.
alter table public.cont_usuarios enable row level security;
alter table public.cont_cuentas enable row level security;
alter table public.cont_movimientos enable row level security;
alter table public.cont_historial enable row level security;

revoke all on public.cont_usuarios, public.cont_cuentas,
              public.cont_movimientos, public.cont_historial from anon, authenticated;
grant select on public.cont_usuarios to authenticated;
grant select, insert, update on public.cont_cuentas to authenticated;
grant select, insert, update on public.cont_movimientos to authenticated;
grant select on public.cont_historial to authenticated;

create policy "cont: miembros ven los nombres"
  on public.cont_usuarios for select to authenticated
  using (public.cont_es_miembro());

create policy "cont: ver cuentas propias o todas si es admin"
  on public.cont_cuentas for select to authenticated
  using (public.cont_es_admin()
         or (public.cont_es_miembro() and propietario = auth.uid()));

create policy "cont: admin crea cuentas"
  on public.cont_cuentas for insert to authenticated
  with check (public.cont_es_admin());

create policy "cont: admin edita cuentas"
  on public.cont_cuentas for update to authenticated
  using (public.cont_es_admin()) with check (public.cont_es_admin());

create policy "cont: ver movimientos propios o todos si es admin"
  on public.cont_movimientos for select to authenticated
  using (public.cont_es_miembro() and (
           public.cont_es_admin()
           or creado_por = auth.uid()
           or public.cont_es_mi_cuenta(cuenta_id)
           or public.cont_es_mi_cuenta(cuenta_destino_id)));

create policy "cont: registrar movimientos"
  on public.cont_movimientos for insert to authenticated
  with check (public.cont_es_miembro()
              and creado_por = auth.uid()
              and public.cont_puede_usar(cuenta_id)
              and (cuenta_destino_id is null or public.cont_cuenta_activa(cuenta_destino_id))
              and (foto_path is null or foto_path like auth.uid()::text || '/%'));

create policy "cont: solo admin corrige o anula"
  on public.cont_movimientos for update to authenticated
  using (public.cont_es_admin()) with check (public.cont_es_admin());

create policy "cont: solo admin ve el historial"
  on public.cont_historial for select to authenticated
  using (public.cont_es_admin());

-- 6. Lista de cuentas con saldo. Todos ven los nombres (para poder pasar
--    plata a otro), pero el saldo solo el dueño o el administrador.
create or replace function public.cont_cuentas_visibles()
returns table (
  id uuid, nombre text, tipo text, propietario uuid, activa boolean,
  saldo_inicial bigint, saldo bigint
)
language sql security definer stable set search_path = '' as $$
  select c.id, c.nombre, c.tipo, c.propietario, c.activa,
         case when v.ve then c.saldo_inicial end,
         case when v.ve then (
           c.saldo_inicial + coalesce((
             select sum(case
                          when m.cuenta_id = c.id and m.tipo = 'ingreso' then m.valor
                          when m.cuenta_id = c.id then -m.valor
                          else m.valor
                        end)
             from public.cont_movimientos m
             where not m.anulado and (m.cuenta_id = c.id or m.cuenta_destino_id = c.id)
           ), 0))::bigint
         end
  from public.cont_cuentas c
  cross join lateral (
    select (public.cont_es_admin() or coalesce(c.propietario = auth.uid(), false)) as ve
  ) v
  where public.cont_es_miembro()
  order by c.creado_en, c.nombre;
$$;

revoke all on function public.cont_es_miembro(), public.cont_es_admin(),
  public.cont_es_mi_cuenta(uuid), public.cont_puede_usar(uuid),
  public.cont_cuenta_activa(uuid), public.cont_cuentas_visibles(),
  public.cont_antes_de_insertar(), public.cont_antes_de_actualizar()
  from public, anon;
grant execute on function public.cont_es_miembro(), public.cont_es_admin(),
  public.cont_es_mi_cuenta(uuid), public.cont_puede_usar(uuid),
  public.cont_cuenta_activa(uuid), public.cont_cuentas_visibles()
  to authenticated;

-- 7. Fotos de recibos: bucket PRIVADO. Cada quien sube a su carpeta.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recibos', 'recibos', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy "cont: subir recibos propios"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'recibos'
              and public.cont_es_miembro()
              and (storage.foldername(name))[1] = auth.uid()::text);

create policy "cont: ver recibos permitidos"
  on storage.objects for select to authenticated
  using (bucket_id = 'recibos' and public.cont_es_miembro() and (
           public.cont_es_admin()
           or (storage.foldername(name))[1] = auth.uid()::text
           or exists (select 1 from public.cont_movimientos m
                      where m.foto_path = storage.objects.name)));

commit;
