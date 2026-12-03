-- ============================================================
-- Actualización 2: solo ingresos y egresos.
-- Correr en el SQL Editor. Se puede repetir sin dañar nada.
--
-- Los traspasos que se hubieran anotado antes quedan ANULADOS: dejan de
-- salir en la app y en el Excel y no cuentan en los saldos (la plata vuelve
-- a la cuenta de donde había salido). No se borran.
-- ============================================================

begin;

update public.cont_movimientos
set anulado = true, motivo_anulacion = 'Se quitó la sección de traspaso'
where tipo = 'traspaso' and not anulado;

-- Desde ahora la base de datos tampoco acepta traspasos nuevos.
alter table public.cont_movimientos drop constraint if exists cont_solo_ingreso_egreso;
alter table public.cont_movimientos
  add constraint cont_solo_ingreso_egreso check (tipo in ('ingreso','egreso')) not valid;

commit;

-- Verificación: traspasos que quedaron anulados. Si alguno fue plata que de
-- verdad se entregó, anótelo como egreso de quien entregó e ingreso de quien
-- recibió. Si no sale ninguna fila, no había traspasos.
select m.numero, m.fecha, m.concepto, m.valor,
       o.nombre as salio_de, d.nombre as entro_a
from public.cont_movimientos m
join public.cont_cuentas co on co.id = m.cuenta_id
join public.cont_cuentas cd on cd.id = m.cuenta_destino_id
left join public.cont_usuarios o on o.id = co.propietario
left join public.cont_usuarios d on d.id = cd.propietario
where m.tipo = 'traspaso'
order by m.fecha, m.numero;
