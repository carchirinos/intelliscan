-- IntelliScan: documentos que cada persona escanea.
-- La foto nunca llega aquí: solo el resumen que la persona confirma
-- y un extracto del texto con los datos sensibles ya ocultos.

create table public.documents (
  id bigint generated always as identity primary key,
  owner_id text not null default auth.uid(),
  kind text not null check (kind in ('servicio', 'ticket', 'escuela', 'oficial', 'salud', 'otro')),
  title text not null check (char_length(title) between 1 and 120),
  issuer text check (char_length(issuer) <= 120),
  summary text not null check (char_length(summary) between 1 and 2000),
  actions text[] not null default '{}' check (cardinality(actions) <= 10),
  amount numeric(12, 2) check (amount >= 0 and amount < 10000000),
  due_date date,
  doc_date date,
  category text check (char_length(category) <= 40),
  status text not null default 'pendiente' check (status in ('pendiente', 'hecho', 'info')),
  excerpt text check (char_length(excerpt) <= 3000),
  ai_explained boolean not null default false,
  created_at timestamptz not null default now()
);

create index documents_owner_id_idx on public.documents (owner_id);
create index documents_owner_due_idx on public.documents (owner_id, due_date);

-- Tope de documentos por cuenta, para que nadie llene la base de datos.
create function public.documents_limit_per_owner() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.documents d where d.owner_id = new.owner_id) >= 300 then
    raise exception 'Llegaste al máximo de 300 documentos. Borra algunos para guardar más.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger documents_limit_per_owner
  before insert on public.documents
  for each row execute function public.documents_limit_per_owner();

-- Cada persona solo ve, crea, cambia y borra sus propios documentos.
alter table public.documents enable row level security;

create policy "own_select" on public.documents for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy "own_insert" on public.documents for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy "own_update" on public.documents for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "own_delete" on public.documents for delete to authenticated
  using ((select auth.uid()) = owner_id);

grant select, insert, update, delete on public.documents to authenticated;
