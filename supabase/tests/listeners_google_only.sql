-- Tès migration 20270101000045 + 046 (koutè: Google sèlman). Pa chanje anyen: tout bagay anile (rollback).
begin;

do $$
declare
  v_id uuid;
  v_ok boolean;
begin
  -- 1. Koutè ak imèl: dwe refize
  v_ok := false;
  begin
    insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'test-koute-imel@example.com', '{"provider":"email","providers":["email"]}', '{"display_name":"Tès","role":"listener"}', now(), now());
  exception when others then
    v_ok := sqlerrm like '%Google%';
  end;
  if not v_ok then raise exception 'ECHÈK 1: yon koutè imèl te ka kreye kont'; end if;

  -- 1b. Kont imèl SAN role ditou: dwe refize tou
  v_ok := false;
  begin
    insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'test-san-role@example.com', '{"provider":"email","providers":["email"]}', '{"display_name":"Tès"}', now(), now());
  exception when others then
    v_ok := sqlerrm like '%Google%';
  end;
  if not v_ok then raise exception 'ECHÈK 1b: yon kont imèl san role te ka kreye'; end if;

  -- 1c. Kont imèl san okenn metadata: dwe refize tou
  v_ok := false;
  begin
    insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'test-san-meta@example.com', null, null, now(), now());
  exception when others then
    v_ok := sqlerrm like '%Google%';
  end;
  if not v_ok then raise exception 'ECHÈK 1c: yon kont san metadata te ka kreye'; end if;

  -- 2. Koutè ak Google: dwe pase
  v_id := gen_random_uuid();
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          'test-koute-google@example.com', '{"provider":"google","providers":["google"]}', '{"full_name":"Tès Google"}', now(), now());
  if not exists (select 1 from public.profiles where id = v_id and role = 'listener') then
    raise exception 'ECHÈK 2: kont Google la pa gen pwofil koutè';
  end if;

  -- 3. Atis ak imèl: dwe pase (an atant)
  v_id := gen_random_uuid();
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          'test-atis-imel@example.com', '{"provider":"email","providers":["email"]}', '{"display_name":"Tès Atis","role":"artist"}', now(), now());
  if not exists (select 1 from public.profiles where id = v_id and role = 'artist' and status = 'pending') then
    raise exception 'ECHÈK 3: atis imèl la pa kreye kòm atis an atant';
  end if;

  raise notice 'ALL GOOGLE-ONLY TESTS PASSED';
end $$;

select 'ALL GOOGLE-ONLY TESTS PASSED' as rezilta;

rollback;
