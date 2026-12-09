-- ============================================================
-- Actualización 3: carros, costos por carro y rubros.
-- Correr en el SQL Editor DESPUÉS de las actualizaciones 1 y 2.
-- Se puede repetir sin dañar nada.
--
--  * Rubros: lista de categorías (transporte, combustible, oficina...)
--    para clasificar cada movimiento y cada gasto de un carro.
--  * Carros: placa, marca, línea y modelo. Cuando Richard o Stiven anotan
--    una placa nueva, el carro se crea solo.
--  * Costos de los carros (compra, venta y gastos): SOLO los ve el
--    administrador. Los asesores solo ven placa, marca y modelo.
-- ============================================================

begin;

-- 1. Rubros ----------------------------------------------------
create table if not exists public.cont_rubros (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (length(btrim(nombre)) between 1 and 60),
  tipo text not null check (tipo in ('ingreso','egreso')),
  activo boolean not null default true,
  orden int not null default 0,
  creado_en timestamptz not null default now(),
  unique (tipo, nombre)
);

insert into public.cont_rubros (nombre, tipo, orden) values
  ('Transporte',                  'egreso',  1),
  ('Combustible',                 'egreso',  2),
  ('Parqueadero',                 'egreso',  3),
  ('Lavado de vehículos',         'egreso',  4),
  ('Mantenimiento y repuestos',   'egreso',  5),
  ('Pintura y latonería',         'egreso',  6),
  ('Trámites y documentos',       'egreso',  7),
  ('Peritajes y revisión',        'egreso',  8),
  ('Impuestos y retenciones',     'egreso',  9),
  ('Mensajería y envíos',         'egreso', 10),
  ('Gastos de oficina',           'egreso', 11),
  ('Aseo y cafetería',            'egreso', 12),
  ('Alimentación y atenciones',   'egreso', 13),
  ('Servicios públicos y datos',  'egreso', 14),
  ('Arriendo',                    'egreso', 15),
  ('Nómina y auxilios',           'egreso', 16),
  ('Pagos a personas',            'egreso', 17),
  ('Seguridad y extintores',      'egreso', 18),
  ('Publicidad y fotos',          'egreso', 19),
  ('Entrega de base',             'egreso', 20),
  ('Otros gastos',                'egreso', 99),
  ('Venta o abono de cliente',    'ingreso', 1),
  ('Aportes y dinero entregado',  'ingreso', 2),
  ('Base recibida',               'ingreso', 3),
  ('Otros ingresos',              'ingreso', 99)
on conflict (tipo, nombre) do nothing;

alter table public.cont_movimientos
  add column if not exists rubro_id uuid references public.cont_rubros(id);
create index if not exists cont_mov_rubro on public.cont_movimientos (rubro_id);

-- El rubro de un movimiento tiene que ser de su mismo tipo.
create or replace function public.cont_validar_rubro()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.rubro_id is not null and not exists (
       select 1 from public.cont_rubros r where r.id = new.rubro_id and r.tipo = new.tipo) then
    raise exception 'El rubro no corresponde a un %', new.tipo;
  end if;
  return new;
end;
$$;
drop trigger if exists cont_mov_rubro_valido on public.cont_movimientos;
create trigger cont_mov_rubro_valido before insert or update on public.cont_movimientos
  for each row execute function public.cont_validar_rubro();

-- 2. Carros ----------------------------------------------------
create table if not exists public.cont_vehiculos (
  id uuid primary key default gen_random_uuid(),
  placa text not null unique check (placa ~ '^[A-Z0-9]{5,7}$'),
  marca text check (marca is null or length(btrim(marca)) between 1 and 40),
  linea text check (linea is null or length(btrim(linea)) between 1 and 60),
  modelo int check (modelo is null or modelo between 1950 and 2100),
  color text check (color is null or length(btrim(color)) between 1 and 30),
  estado text not null default 'activo' check (estado in ('activo','vendido')),
  creado_por uuid default auth.uid() references public.cont_usuarios(id),
  creado_en timestamptz not null default now()
);

create or replace function public.cont_vehiculo_normalizar()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.placa := upper(regexp_replace(coalesce(new.placa,''), '[^A-Za-z0-9]', '', 'g'));
  new.marca := nullif(btrim(coalesce(new.marca,'')), '');
  new.linea := nullif(btrim(coalesce(new.linea,'')), '');
  new.color := nullif(btrim(coalesce(new.color,'')), '');
  if tg_op = 'INSERT' then
    new.creado_por := coalesce(auth.uid(), new.creado_por);
    new.creado_en := now();
  else
    new.creado_por := old.creado_por;
    new.creado_en := old.creado_en;
  end if;
  return new;
end;
$$;
drop trigger if exists cont_vehiculo_normalizar on public.cont_vehiculos;
create trigger cont_vehiculo_normalizar before insert or update on public.cont_vehiculos
  for each row execute function public.cont_vehiculo_normalizar();

-- Cuando alguien anota una placa nueva, el carro se crea solo.
create or replace function public.cont_crear_vehiculo()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.placa is not null then
    insert into public.cont_vehiculos (placa, creado_por)
    values (new.placa, new.creado_por)
    on conflict (placa) do nothing;
  end if;
  return null;
end;
$$;
drop trigger if exists cont_mov_crear_vehiculo on public.cont_movimientos;
create trigger cont_mov_crear_vehiculo after insert or update of placa on public.cont_movimientos
  for each row execute function public.cont_crear_vehiculo();

-- Los carros de las placas que ya están anotadas.
insert into public.cont_vehiculos (placa)
select distinct placa from public.cont_movimientos where placa is not null
on conflict (placa) do nothing;

-- 3. Costos de cada carro (solo administrador) --------------------
create table if not exists public.cont_vehiculo_finanzas (
  vehiculo_id uuid primary key references public.cont_vehiculos(id) on delete cascade,
  costo_compra bigint check (costo_compra is null or costo_compra >= 0),
  fecha_compra date,
  precio_venta bigint check (precio_venta is null or precio_venta >= 0),
  fecha_venta date,
  notas text check (notas is null or length(notas) <= 500),
  actualizado_por uuid default auth.uid(),
  actualizado_en timestamptz not null default now()
);

create or replace function public.cont_finanzas_sellar()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.actualizado_por := auth.uid();
  new.actualizado_en := now();
  return new;
end;
$$;
drop trigger if exists cont_finanzas_sellar on public.cont_vehiculo_finanzas;
create trigger cont_finanzas_sellar before insert or update on public.cont_vehiculo_finanzas
  for each row execute function public.cont_finanzas_sellar();

-- Gastos que el administrador le anota a un carro (rubros a descontar).
create table if not exists public.cont_vehiculo_gastos (
  id uuid primary key default gen_random_uuid(),
  vehiculo_id uuid not null references public.cont_vehiculos(id),
  rubro_id uuid references public.cont_rubros(id),
  concepto text not null check (length(btrim(concepto)) between 1 and 300),
  valor bigint not null check (valor > 0 and valor <= 100000000000),
  fecha date not null,
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  anulado boolean not null default false,
  anulado_por uuid,
  anulado_en timestamptz,
  motivo_anulacion text,
  constraint cont_gasto_anulacion_con_motivo check (
    not anulado or length(btrim(coalesce(motivo_anulacion,''))) > 0)
);
create index if not exists cont_gasto_vehiculo on public.cont_vehiculo_gastos (vehiculo_id);

create or replace function public.cont_gasto_insertar()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.concepto := btrim(new.concepto);
  new.creado_por := coalesce(auth.uid(), new.creado_por);
  new.creado_en := now();
  new.anulado := false; new.anulado_por := null; new.anulado_en := null; new.motivo_anulacion := null;
  if new.rubro_id is not null and not exists (
       select 1 from public.cont_rubros r where r.id = new.rubro_id and r.tipo = 'egreso') then
    raise exception 'El rubro de un gasto debe ser de egreso';
  end if;
  return new;
end;
$$;
drop trigger if exists cont_gasto_insertar on public.cont_vehiculo_gastos;
create trigger cont_gasto_insertar before insert on public.cont_vehiculo_gastos
  for each row execute function public.cont_gasto_insertar();

-- Un gasto no se edita: solo se anula (y se vuelve a anotar bien).
create or replace function public.cont_gasto_actualizar()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.anulado then
    raise exception 'Un gasto anulado no se puede modificar';
  end if;
  new.id := old.id; new.vehiculo_id := old.vehiculo_id; new.rubro_id := old.rubro_id;
  new.concepto := old.concepto; new.valor := old.valor; new.fecha := old.fecha;
  new.creado_por := old.creado_por; new.creado_en := old.creado_en;
  if new.anulado then
    new.anulado_por := auth.uid(); new.anulado_en := now();
  else
    new.motivo_anulacion := null;
  end if;
  return new;
end;
$$;
drop trigger if exists cont_gasto_actualizar on public.cont_vehiculo_gastos;
create trigger cont_gasto_actualizar before update on public.cont_vehiculo_gastos
  for each row execute function public.cont_gasto_actualizar();

-- 4. Permisos ---------------------------------------------------
alter table public.cont_rubros enable row level security;
alter table public.cont_vehiculos enable row level security;
alter table public.cont_vehiculo_finanzas enable row level security;
alter table public.cont_vehiculo_gastos enable row level security;

revoke all on public.cont_rubros, public.cont_vehiculos,
              public.cont_vehiculo_finanzas, public.cont_vehiculo_gastos from anon, authenticated;
grant select, insert, update on public.cont_rubros to authenticated;
grant select, insert, update, delete on public.cont_vehiculos to authenticated;
grant select, insert, update on public.cont_vehiculo_finanzas to authenticated;
grant select, insert, update on public.cont_vehiculo_gastos to authenticated;

drop policy if exists "cont: ver rubros" on public.cont_rubros;
create policy "cont: ver rubros" on public.cont_rubros
  for select to authenticated using (public.cont_es_miembro());
drop policy if exists "cont: admin crea rubros" on public.cont_rubros;
create policy "cont: admin crea rubros" on public.cont_rubros
  for insert to authenticated with check (public.cont_es_admin());
drop policy if exists "cont: admin edita rubros" on public.cont_rubros;
create policy "cont: admin edita rubros" on public.cont_rubros
  for update to authenticated using (public.cont_es_admin()) with check (public.cont_es_admin());

drop policy if exists "cont: ver carros" on public.cont_vehiculos;
create policy "cont: ver carros" on public.cont_vehiculos
  for select to authenticated using (public.cont_es_miembro());
drop policy if exists "cont: admin crea carros" on public.cont_vehiculos;
create policy "cont: admin crea carros" on public.cont_vehiculos
  for insert to authenticated with check (public.cont_es_admin());
drop policy if exists "cont: admin edita carros" on public.cont_vehiculos;
create policy "cont: admin edita carros" on public.cont_vehiculos
  for update to authenticated using (public.cont_es_admin()) with check (public.cont_es_admin());
-- Un carro solo se borra si nunca tuvo movimientos ni gastos (placa mal escrita).
drop policy if exists "cont: admin borra carros sin historia" on public.cont_vehiculos;
create policy "cont: admin borra carros sin historia" on public.cont_vehiculos
  for delete to authenticated
  using (public.cont_es_admin()
         and not exists (select 1 from public.cont_movimientos m where m.placa = cont_vehiculos.placa)
         and not exists (select 1 from public.cont_vehiculo_gastos g where g.vehiculo_id = cont_vehiculos.id));

drop policy if exists "cont: admin ve costos" on public.cont_vehiculo_finanzas;
create policy "cont: admin ve costos" on public.cont_vehiculo_finanzas
  for select to authenticated using (public.cont_es_admin());
drop policy if exists "cont: admin anota costos" on public.cont_vehiculo_finanzas;
create policy "cont: admin anota costos" on public.cont_vehiculo_finanzas
  for insert to authenticated with check (public.cont_es_admin());
drop policy if exists "cont: admin cambia costos" on public.cont_vehiculo_finanzas;
create policy "cont: admin cambia costos" on public.cont_vehiculo_finanzas
  for update to authenticated using (public.cont_es_admin()) with check (public.cont_es_admin());

drop policy if exists "cont: admin ve gastos de carros" on public.cont_vehiculo_gastos;
create policy "cont: admin ve gastos de carros" on public.cont_vehiculo_gastos
  for select to authenticated using (public.cont_es_admin());
drop policy if exists "cont: admin anota gastos de carros" on public.cont_vehiculo_gastos;
create policy "cont: admin anota gastos de carros" on public.cont_vehiculo_gastos
  for insert to authenticated with check (public.cont_es_admin());
drop policy if exists "cont: admin anula gastos de carros" on public.cont_vehiculo_gastos;
create policy "cont: admin anula gastos de carros" on public.cont_vehiculo_gastos
  for update to authenticated using (public.cont_es_admin()) with check (public.cont_es_admin());

revoke all on function public.cont_validar_rubro(), public.cont_crear_vehiculo(),
  public.cont_vehiculo_normalizar(), public.cont_finanzas_sellar(),
  public.cont_gasto_insertar(), public.cont_gasto_actualizar() from public, anon;

commit;

-- Verificación: rubros creados y carros detectados en lo ya anotado.
select (select count(*) from public.cont_rubros) as rubros,
       (select count(*) from public.cont_vehiculos) as carros,
       (select count(*) from public.cont_vehiculos where marca is null) as carros_sin_datos;
