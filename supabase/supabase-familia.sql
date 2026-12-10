-- ============================================================
-- Contabilidad familiar: un espacio APARTE del de la empresa de carros.
--
-- Correr UNA VEZ en Supabase -> SQL Editor.
-- Después se le da acceso a la persona (ver README, "Contabilidad familiar").
--
-- Solo quien esté en fam_usuarios puede ver o anotar algo aquí. Ser
-- administrador de la contabilidad de los carros NO da acceso, y quien
-- esté aquí no ve nada de la empresa. Nada se borra: se anula.
-- ============================================================

begin;

create table public.fam_usuarios (
  id uuid primary key references auth.users(id) on delete restrict,
  nombre text not null,
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);

create or replace function public.fam_es_miembro()
returns boolean language sql security definer stable set search_path = '' as $$
  select exists (select 1 from public.fam_usuarios u where u.id = auth.uid() and u.activo);
$$;

-- Cada "área" lleva su propia cuenta: la casa, un carro, una máquina, una obra.
create table public.fam_areas (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('casa','carro','maquina','obra','otro')),
  nombre text not null check (length(btrim(nombre)) between 1 and 60),
  placa text check (placa is null or length(placa) <= 10),
  marca text check (marca is null or length(marca) <= 40),
  linea text check (linea is null or length(linea) <= 60),
  modelo int check (modelo is null or modelo between 1950 and 2100),
  color text check (color is null or length(color) <= 30),
  valor_compra bigint check (valor_compra is null or valor_compra >= 0),
  fecha_compra date,
  valor_venta bigint check (valor_venta is null or valor_venta >= 0),
  fecha_venta date,
  vendido boolean not null default false,
  archivado boolean not null default false,
  notas text check (notas is null or length(notas) <= 500),
  creado_en timestamptz not null default now()
);

create table public.fam_movimientos (
  id uuid primary key default gen_random_uuid(),
  area_id uuid not null references public.fam_areas(id),
  tipo text not null check (tipo in ('ingreso','egreso')),
  valor bigint not null check (valor > 0 and valor <= 100000000000),
  fecha date not null,
  concepto text not null check (length(btrim(concepto)) between 1 and 300),
  categoria text check (categoria is null or length(categoria) <= 60),
  -- Para los trabajos de una máquina: a quién y por cuánto tiempo.
  cliente text check (cliente is null or length(cliente) <= 80),
  cantidad numeric(8,2) check (cantidad is null or cantidad > 0),
  unidad text check (unidad is null or unidad in ('horas','días')),
  anulado boolean not null default false,
  motivo_anulacion text,
  anulado_en timestamptz,
  creado_en timestamptz not null default now(),
  constraint fam_mov_anulacion check (not anulado or length(btrim(coalesce(motivo_anulacion,''))) > 0)
);
create index fam_mov_area on public.fam_movimientos (area_id, fecha desc);

-- Préstamos: los que le deben ("me_deben") y los que ella debe ("debo").
create table public.fam_prestamos (
  id uuid primary key default gen_random_uuid(),
  direccion text not null check (direccion in ('me_deben','debo')),
  persona text not null check (length(btrim(persona)) between 1 and 80),
  capital bigint not null check (capital > 0 and capital <= 100000000000),
  interes_mensual numeric(5,2) not null default 0 check (interes_mensual >= 0 and interes_mensual <= 100),
  fecha date not null,
  notas text check (notas is null or length(notas) <= 500),
  anulado boolean not null default false,
  motivo_anulacion text,
  anulado_en timestamptz,
  creado_en timestamptz not null default now(),
  constraint fam_prestamo_anulacion check (not anulado or length(btrim(coalesce(motivo_anulacion,''))) > 0)
);

create table public.fam_abonos (
  id uuid primary key default gen_random_uuid(),
  prestamo_id uuid not null references public.fam_prestamos(id),
  fecha date not null,
  capital bigint not null default 0 check (capital >= 0),
  interes bigint not null default 0 check (interes >= 0),
  nota text check (nota is null or length(nota) <= 300),
  anulado boolean not null default false,
  motivo_anulacion text,
  anulado_en timestamptz,
  creado_en timestamptz not null default now(),
  constraint fam_abono_con_valor check (capital + interes > 0),
  constraint fam_abono_anulacion check (not anulado or length(btrim(coalesce(motivo_anulacion,''))) > 0)
);
create index fam_abonos_prestamo on public.fam_abonos (prestamo_id);

-- No se puede abonar a capital más de lo que se debe.
create or replace function public.fam_validar_abono()
returns trigger language plpgsql set search_path = '' as $$
declare v_total bigint; v_pagado bigint;
begin
  select capital into v_total from public.fam_prestamos
   where id = new.prestamo_id and not anulado for update;
  if v_total is null then
    raise exception 'Ese préstamo no existe o está anulado';
  end if;
  select coalesce(sum(capital), 0) into v_pagado from public.fam_abonos
   where prestamo_id = new.prestamo_id and not anulado;
  if new.capital > v_total - v_pagado then
    raise exception 'El abono a capital es mayor que lo que falta';
  end if;
  new.anulado := false; new.motivo_anulacion := null; new.anulado_en := null;
  return new;
end;
$$;
create trigger fam_abono_valido before insert on public.fam_abonos
  for each row execute function public.fam_validar_abono();

-- Un movimiento, préstamo o abono no se edita: solo se anula.
create or replace function public.fam_solo_anular()
returns trigger language plpgsql set search_path = '' as $$
declare v_nuevo jsonb;
begin
  if old.anulado then
    raise exception 'Lo anulado no se puede modificar';
  end if;
  v_nuevo := to_jsonb(old) || jsonb_build_object(
    'anulado', new.anulado,
    'motivo_anulacion', case when new.anulado then new.motivo_anulacion end,
    'anulado_en', case when new.anulado then now() end);
  new := jsonb_populate_record(new, v_nuevo);
  return new;
end;
$$;
create trigger fam_mov_solo_anular before update on public.fam_movimientos
  for each row execute function public.fam_solo_anular();
create trigger fam_prestamo_solo_anular before update on public.fam_prestamos
  for each row execute function public.fam_solo_anular();
create trigger fam_abono_solo_anular before update on public.fam_abonos
  for each row execute function public.fam_solo_anular();

alter table public.fam_usuarios enable row level security;
alter table public.fam_areas enable row level security;
alter table public.fam_movimientos enable row level security;
alter table public.fam_prestamos enable row level security;
alter table public.fam_abonos enable row level security;

revoke all on public.fam_usuarios, public.fam_areas, public.fam_movimientos,
              public.fam_prestamos, public.fam_abonos from anon, authenticated;
grant select on public.fam_usuarios to authenticated;
grant select, insert, update on public.fam_areas, public.fam_movimientos,
                                public.fam_prestamos, public.fam_abonos to authenticated;

create policy "fam: ver mi acceso" on public.fam_usuarios
  for select to authenticated using (public.fam_es_miembro());

create policy "fam: ver areas" on public.fam_areas
  for select to authenticated using (public.fam_es_miembro());
create policy "fam: crear areas" on public.fam_areas
  for insert to authenticated with check (public.fam_es_miembro());
create policy "fam: editar areas" on public.fam_areas
  for update to authenticated using (public.fam_es_miembro()) with check (public.fam_es_miembro());

create policy "fam: ver movimientos" on public.fam_movimientos
  for select to authenticated using (public.fam_es_miembro());
create policy "fam: anotar movimientos" on public.fam_movimientos
  for insert to authenticated with check (public.fam_es_miembro());
create policy "fam: anular movimientos" on public.fam_movimientos
  for update to authenticated using (public.fam_es_miembro()) with check (public.fam_es_miembro());

create policy "fam: ver prestamos" on public.fam_prestamos
  for select to authenticated using (public.fam_es_miembro());
create policy "fam: crear prestamos" on public.fam_prestamos
  for insert to authenticated with check (public.fam_es_miembro());
create policy "fam: anular prestamos" on public.fam_prestamos
  for update to authenticated using (public.fam_es_miembro()) with check (public.fam_es_miembro());

create policy "fam: ver abonos" on public.fam_abonos
  for select to authenticated using (public.fam_es_miembro());
create policy "fam: anotar abonos" on public.fam_abonos
  for insert to authenticated with check (public.fam_es_miembro());
create policy "fam: anular abonos" on public.fam_abonos
  for update to authenticated using (public.fam_es_miembro()) with check (public.fam_es_miembro());

revoke all on function public.fam_es_miembro(), public.fam_validar_abono(), public.fam_solo_anular() from public, anon;
grant execute on function public.fam_es_miembro() to authenticated;

commit;
