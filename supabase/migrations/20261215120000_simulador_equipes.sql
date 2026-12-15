-- Torneio de Decisões (simulador) com área das equipes.
--
-- O facilitador (administrador do portal ou usuário com acesso 'simulador') roda o simulador em
-- /simulador e grava aqui o estado completo do torneio. A cada mudança ele publica:
--   - publico: o que todas as equipes podem ver (placar, lucro, reputação, cenário revelado);
--   - privado (um por equipe): a própria empresa, com decisões, capacidades e relatórios.
-- As equipes entram em /torneio com um código de acesso, sem conta. Elas nunca leem as tabelas:
-- só chamam as funções simulador_painel e simulador_enviar, que conferem o código e devolvem
-- apenas o público mais o privado da própria equipe. Assim uma equipe não vê as capacidades nem
-- as decisões das outras.

create extension if not exists pgcrypto;

create or replace function public.simulador_facilitador()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and (
    exists (select 1 from public.portal_admins a where a.user_id = auth.uid())
    or exists (
      select 1 from public.portal_clientes c
      where c.user_id = auth.uid() and c.cliente = 'simulador'
    )
  );
$$;

revoke all on function public.simulador_facilitador() from public, anon;
grant execute on function public.simulador_facilitador() to authenticated;

create table if not exists public.simulador_torneios (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  estado jsonb not null default '{}'::jsonb,
  publico jsonb not null default '{}'::jsonb,
  -- Trimestre (0 = primeiro) que aceita decisões agora; null quando nenhum aceita.
  trimestre_aberto int
);

-- Código de acesso: 8 caracteres sem os que se confundem (0/O, 1/I/L).
create or replace function public.simulador_gerar_codigo()
returns text
language plpgsql
volatile
set search_path = public
as $$
declare
  alfabeto constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  bytes bytea := extensions.gen_random_bytes(8);
  saida text := '';
begin
  for i in 0..7 loop
    saida := saida || substr(alfabeto, 1 + (get_byte(bytes, i) % length(alfabeto)), 1);
  end loop;
  return saida;
end;
$$;

create table if not exists public.simulador_equipes (
  torneio_id uuid not null references public.simulador_torneios (id) on delete cascade,
  equipe_id text not null check (char_length(equipe_id) between 1 and 40),
  codigo text not null unique default public.simulador_gerar_codigo(),
  privado jsonb not null default '{}'::jsonb,
  primary key (torneio_id, equipe_id)
);

create table if not exists public.simulador_decisoes (
  torneio_id uuid not null,
  equipe_id text not null,
  trimestre int not null check (trimestre between 0 and 30),
  decisao jsonb not null,
  enviado_em timestamptz not null default now(),
  primary key (torneio_id, equipe_id, trimestre),
  foreign key (torneio_id, equipe_id)
    references public.simulador_equipes (torneio_id, equipe_id) on delete cascade
);

alter table public.simulador_torneios enable row level security;
alter table public.simulador_equipes enable row level security;
alter table public.simulador_decisoes enable row level security;

drop policy if exists "Facilitador controla o torneio" on public.simulador_torneios;
create policy "Facilitador controla o torneio"
  on public.simulador_torneios for all to authenticated
  using (public.simulador_facilitador())
  with check (public.simulador_facilitador());

drop policy if exists "Facilitador controla as equipes" on public.simulador_equipes;
create policy "Facilitador controla as equipes"
  on public.simulador_equipes for all to authenticated
  using (public.simulador_facilitador())
  with check (public.simulador_facilitador());

drop policy if exists "Facilitador controla as decisões" on public.simulador_decisoes;
create policy "Facilitador controla as decisões"
  on public.simulador_decisoes for all to authenticated
  using (public.simulador_facilitador())
  with check (public.simulador_facilitador());

-- Painel da equipe: público do torneio + privado da própria equipe + decisão já enviada.
create or replace function public.simulador_painel(p_codigo text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  eq public.simulador_equipes%rowtype;
  tor public.simulador_torneios%rowtype;
  dec public.simulador_decisoes%rowtype;
begin
  select * into eq from public.simulador_equipes
  where codigo = upper(trim(coalesce(p_codigo, '')));
  if not found then
    return null;
  end if;
  select * into tor from public.simulador_torneios where id = eq.torneio_id;
  if tor.trimestre_aberto is not null then
    select * into dec from public.simulador_decisoes
    where torneio_id = eq.torneio_id and equipe_id = eq.equipe_id
      and trimestre = tor.trimestre_aberto;
  end if;
  return jsonb_build_object(
    'equipe', eq.equipe_id,
    'aberto', tor.trimestre_aberto,
    'publico', tor.publico,
    'privado', eq.privado,
    'enviada', case when dec.decisao is null then null
      else jsonb_build_object('decisao', dec.decisao, 'em', dec.enviado_em) end
  );
end;
$$;

-- Envio (ou troca) da decisão da equipe para o trimestre aberto.
create or replace function public.simulador_enviar(p_codigo text, p_trimestre int, p_decisao jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  eq public.simulador_equipes%rowtype;
  aberto int;
  quando timestamptz;
begin
  select * into eq from public.simulador_equipes
  where codigo = upper(trim(coalesce(p_codigo, '')));
  if not found then
    return jsonb_build_object('ok', false, 'erro', 'codigo');
  end if;
  select trimestre_aberto into aberto from public.simulador_torneios where id = eq.torneio_id;
  if aberto is null or aberto <> p_trimestre then
    return jsonb_build_object('ok', false, 'erro', 'fechado');
  end if;
  if jsonb_typeof(p_decisao) <> 'object' or pg_column_size(p_decisao) > 2000 then
    return jsonb_build_object('ok', false, 'erro', 'invalida');
  end if;
  insert into public.simulador_decisoes (torneio_id, equipe_id, trimestre, decisao, enviado_em)
  values (eq.torneio_id, eq.equipe_id, p_trimestre, p_decisao, now())
  on conflict (torneio_id, equipe_id, trimestre)
  do update set decisao = excluded.decisao, enviado_em = excluded.enviado_em
  returning enviado_em into quando;
  return jsonb_build_object('ok', true, 'em', quando);
end;
$$;

revoke all on function public.simulador_painel(text) from public;
revoke all on function public.simulador_enviar(text, int, jsonb) from public;
grant execute on function public.simulador_painel(text) to anon, authenticated;
grant execute on function public.simulador_enviar(text, int, jsonb) to anon, authenticated;
-- Usada como valor padrão quando o facilitador cria as equipes.
revoke all on function public.simulador_gerar_codigo() from public, anon;
grant execute on function public.simulador_gerar_codigo() to authenticated;
