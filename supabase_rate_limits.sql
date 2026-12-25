-- Limite de requisições por IP (guardado como hash) usado pelas funções da API.
-- Aditivo e idempotente: pode ser executado mais de uma vez e não altera o que já existe.
-- Sem ele a API funciona igual, com a contagem na memória de cada instância.

create table if not exists public.rate_limits (
  key text primary key,
  window_start timestamptz not null default now(),
  hits integer not null default 0
);

alter table public.rate_limits enable row level security;
revoke all on table public.rate_limits from public, anon, authenticated;
grant select, insert, update, delete on table public.rate_limits to service_role;

create index if not exists rate_limits_window_start_idx on public.rate_limits (window_start);

-- Soma p_cost tentativas à janela atual da chave (p_cost negativo devolve tentativas)
-- e diz se o limite foi respeitado. O upsert deixa a contagem segura em paralelo.
create or replace function public.consume_rate_limit(
  p_key text,
  p_limit integer,
  p_window_seconds integer,
  p_cost integer default 1
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_window interval := make_interval(secs => greatest(p_window_seconds, 1));
  v_hits integer;
  v_start timestamptz;
begin
  insert into public.rate_limits as r (key, window_start, hits)
  values (p_key, v_now, greatest(p_cost, 0))
  on conflict (key) do update set
    window_start = case when r.window_start <= v_now - v_window then v_now else r.window_start end,
    hits = greatest(0, case when r.window_start <= v_now - v_window then p_cost else r.hits + p_cost end)
  returning r.hits, r.window_start into v_hits, v_start;

  -- Limpeza ocasional de chaves antigas (as janelas usadas pela API são de minutos).
  if random() < 0.01 then
    delete from public.rate_limits where window_start < v_now - interval '1 day';
  end if;

  return jsonb_build_object(
    'allowed', v_hits <= p_limit,
    'hits', v_hits,
    'retry_after', greatest(1, ceil(extract(epoch from (v_start + v_window - v_now)))::integer)
  );
end;
$$;

revoke all on function public.consume_rate_limit(text, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_rate_limit(text, integer, integer, integer) to service_role;
