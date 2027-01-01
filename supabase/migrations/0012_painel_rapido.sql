-- Migração 0012 — Painel rápido
-- Rodar no SQL Editor do Supabase.
--
-- 1) As policies de leitura chamavam is_household_partner(user_id) uma vez POR
--    LINHA (num extrato de 5 mil movimentações, ~430 ms contra ~10 ms agora).
--    A lista de usuários visíveis passa a ser calculada uma vez por consulta. Quem pode ver o quê continua exatamente igual: o próprio
--    usuário e quem divide o household com ele; escrita só nos próprios dados.
-- 2) painel_dados() devolve o histórico já somado, numa resposta só, em vez de
--    baixar todas as linhas de 1000 em 1000.
--
-- O app funciona sem esta migração, só que mais devagar. Pode rodar de novo
-- sem problema.

create or replace function public.my_visible_user_ids()
returns setof uuid
language sql
security definer set search_path = public
stable
as $$
  select auth.uid() where auth.uid() is not null
  union
  select hm.user_id
  from public.household_members hm
  where hm.household_id in (select public.my_household_ids());
$$;

alter policy "profiles: select self or partner" on public.profiles
  using (id in (select public.my_visible_user_ids()));

alter policy "assets: select own or household partner" on public.assets
  using (user_id in (select public.my_visible_user_ids()));

alter policy "incomes: select own or household partner" on public.incomes
  using (user_id in (select public.my_visible_user_ids()));

alter policy "expenses: select own or household partner" on public.expenses
  using (user_id in (select public.my_visible_user_ids()));

alter policy "movements: select own or household partner" on public.movements
  using (user_id in (select public.my_visible_user_ids()));

alter policy "asset_snapshots: select own or household partner" on public.asset_snapshots
  using (
    asset_id in (
      select a.id from public.assets a
      where a.user_id in (select public.my_visible_user_ids())
    )
  );

alter policy "asset_snapshots: write own" on public.asset_snapshots
  using (
    asset_id in (
      select a.id from public.assets a where a.user_id = (select auth.uid())
    )
  );

-- Tudo que o painel precisa de histórico, respeitando o RLS de quem chama:
--   series    — patrimônio por usuário e dia
--   closes    — último preço de cada dia, por instrumento em carteira (45 dias)
--   proventos — renda de investimento por usuário, dia e categoria
create or replace function public.painel_dados()
returns jsonb
language sql
security invoker set search_path = public
stable
as $$
  select jsonb_build_object(
    'series', coalesce((
      select jsonb_agg(jsonb_build_object('u', t.user_id, 'd', t.snapshot_date, 'v', t.total)
                       order by t.snapshot_date)
      from (
        select a.user_id, s.snapshot_date, sum(s.total_value) as total
        from asset_snapshots s
        join assets a on a.id = s.asset_id
        group by a.user_id, s.snapshot_date
      ) t
    ), '[]'::jsonb),
    'closes', coalesce((
      select jsonb_agg(jsonb_build_object('i', t.instrument_id, 'd', t.dia, 'p', t.price)
                       order by t.dia)
      from (
        select distinct on (h.instrument_id, (h.fetched_at at time zone 'America/Sao_Paulo')::date)
          h.instrument_id,
          (h.fetched_at at time zone 'America/Sao_Paulo')::date as dia,
          h.price
        from instrument_price_history h
        where h.fetched_at > now() - interval '45 days'
          and h.instrument_id in (select instrument_id from assets where instrument_id is not null)
        order by h.instrument_id, (h.fetched_at at time zone 'America/Sao_Paulo')::date, h.fetched_at desc
      ) t
    ), '[]'::jsonb),
    'proventos', coalesce((
      select jsonb_agg(jsonb_build_object('u', t.user_id, 'd', t.received_at, 's', t.slug, 'n', t.name, 'v', t.total)
                       order by t.received_at)
      from (
        select i.user_id, i.received_at, c.slug, c.name, sum(i.amount) as total
        from incomes i
        join income_categories c on c.id = i.income_category_id
        where c.slug in ('dividendos', 'jcp', 'rendimento_fii', 'rendimento_renda_fixa')
        group by i.user_id, i.received_at, c.slug, c.name
      ) t
    ), '[]'::jsonb)
  );
$$;

-- opções dos filtros de Movimentações, sem baixar o extrato inteiro
create or replace function public.movements_opcoes(ids uuid[])
returns jsonb
language sql
security invoker set search_path = public
stable
as $$
  select jsonb_build_object(
    'tipos', coalesce(jsonb_agg(distinct movement_type), '[]'::jsonb),
    'tickers', coalesce(jsonb_agg(distinct ticker) filter (where ticker is not null), '[]'::jsonb)
  )
  from movements
  where user_id = any(ids);
$$;

revoke all on function public.my_visible_user_ids() from public;
revoke all on function public.painel_dados() from public;
revoke all on function public.movements_opcoes(uuid[]) from public;
grant execute on function public.my_visible_user_ids() to authenticated, service_role;
grant execute on function public.painel_dados() to authenticated;
grant execute on function public.movements_opcoes(uuid[]) to authenticated;
