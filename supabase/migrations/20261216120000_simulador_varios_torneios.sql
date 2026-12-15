-- Torneio de Decisões: vários torneios ao mesmo tempo, troca de códigos e relógio do servidor.
--
-- - Cada torneio tem nome e quem o criou; o facilitador escolhe qual abrir (dois workshops
--   simultâneos não gravam mais um por cima do outro).
-- - simulador_novos_codigos troca os códigos de acesso de um torneio (ex.: ao zerar), para que
--   participantes de um workshop anterior não entrem no novo.
-- - atualizado_em passa a vir do relógio do banco, e o painel da equipe devolve a hora do banco:
--   assim o cronômetro das equipes não depende do relógio de cada aparelho.

alter table public.simulador_torneios
  add column if not exists nome text not null default 'Torneio'
    check (char_length(nome) between 1 and 80),
  add column if not exists criado_por uuid default auth.uid() references auth.users (id) on delete set null;

create or replace function public.simulador_tocar_atualizado()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

drop trigger if exists simulador_torneios_atualizado on public.simulador_torneios;
create trigger simulador_torneios_atualizado
  before update on public.simulador_torneios
  for each row execute function public.simulador_tocar_atualizado();

-- Troca todos os códigos de um torneio. Roda com as permissões de quem chama (RLS vale).
create or replace function public.simulador_novos_codigos(p_torneio uuid)
returns void
language sql
volatile
security invoker
set search_path = public
as $$
  update public.simulador_equipes
  set codigo = public.simulador_gerar_codigo()
  where torneio_id = p_torneio;
$$;

revoke all on function public.simulador_novos_codigos(uuid) from public, anon;
grant execute on function public.simulador_novos_codigos(uuid) to authenticated;

-- Painel da equipe, agora com o id do torneio (canal de avisos), a hora do banco e a hora da
-- última publicação (para o cronômetro).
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
    'torneio', tor.id,
    'equipe', eq.equipe_id,
    'aberto', tor.trimestre_aberto,
    'publico', tor.publico,
    'privado', eq.privado,
    'agora', now(),
    'pub_em', tor.atualizado_em,
    'enviada', case when dec.decisao is null then null
      else jsonb_build_object('decisao', dec.decisao, 'em', dec.enviado_em) end
  );
end;
$$;

revoke all on function public.simulador_painel(text) from public;
grant execute on function public.simulador_painel(text) to anon, authenticated;
