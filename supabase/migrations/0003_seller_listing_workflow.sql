-- Unlock My Home: seller verification, secure media and listing approval.
-- Apply AFTER the existing 0001 and 0002 migrations. Safe to re-run.

alter type public.app_role add value if not exists 'builder';
alter type public.app_role add value if not exists 'agent';
alter type public.property_type add value if not exists 'commercial_space';

alter table public.profiles
  add column if not exists seller_status text not null default 'not_applicable'
    check (seller_status in ('not_applicable','pending','approved','suspended')),
  add column if not exists seller_kind text
    check (seller_kind is null or seller_kind in ('individual','builder','agent','dealer')),
  add column if not exists phone_verified_at timestamptz,
  add column if not exists onboarding_status text not null default 'incomplete'
    check (onboarding_status in ('incomplete','submitted','under_review','approved','rejected')),
  add column if not exists business_name text,
  add column if not exists city text;

alter table public.properties
  add column if not exists builder_name text,
  add column if not exists property_subtype text,
  add column if not exists bedrooms smallint check (bedrooms is null or bedrooms between 0 and 20),
  add column if not exists bathrooms smallint check (bathrooms is null or bathrooms between 0 and 20),
  add column if not exists built_year smallint check (built_year is null or built_year between 1800 and 2200),
  add column if not exists possession_status text check (possession_status is null or possession_status in ('ready_to_move','under_construction','new_launch','not_applicable')),
  add column if not exists area_sq_ft numeric(12,2) check (area_sq_ft is null or area_sq_ft > 0),
  add column if not exists gated_community boolean,
  add column if not exists security_details text,
  add column if not exists amenities text[] not null default '{}',
  add column if not exists floor_plan_path text,
  add column if not exists rera_number text,
  add column if not exists builder_project_name text,
  add column if not exists price_negotiable boolean not null default false;

create table if not exists public.seller_verifications (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  verification_type text not null check (verification_type in ('identity','ownership_authority','business','rera')),
  document_path text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected','needs_information')),
  reviewer_id uuid references public.profiles(id),
  reviewer_note text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.seller_verifications enable row level security;

-- Unverified signup phone metadata is not written to the unique contact field.
-- Phone is saved to profiles only after Supabase Auth confirms its OTP.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  requested_type text;
begin
  requested_type := case
    when new.raw_user_meta_data->>'account_type' in ('buyer','owner','dealer')
      then new.raw_user_meta_data->>'account_type'
    else 'buyer'
  end;

  insert into public.profiles
    (id, full_name, phone, role, account_type, dealer_status, seller_status)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), 'New user'),
    null,
    'buyer'::public.app_role,
    requested_type,
    case when requested_type = 'dealer' then 'pending' else 'not_applicable' end,
    case when requested_type = 'owner' then 'pending' else 'not_applicable' end
  )
  on conflict (id) do nothing;
  return new;
end;
$fn$;

-- A user cannot set their own role, verification timestamp or approval state.
-- The verified phone claim in the Auth JWT must match the phone saved to profiles.
create or replace function public.protect_profile_privileges()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  jwt_phone text;
begin
  if auth.uid() = old.id and not public.is_admin() then
    if new.role is distinct from old.role
       or new.dealer_status is distinct from old.dealer_status
       or new.seller_status is distinct from old.seller_status
       or new.account_type is distinct from old.account_type then
      raise exception 'Account role and approval status can only be changed by an administrator.';
    end if;

    if new.phone is distinct from old.phone
       or (new.phone_verified_at is distinct from old.phone_verified_at and new.phone_verified_at is not null) then
      jwt_phone := regexp_replace(coalesce(auth.jwt()->>'phone',''), '[^0-9]', '', 'g');
      if length(jwt_phone) < 10
         or right(jwt_phone,10) <> right(regexp_replace(coalesce(new.phone,''), '[^0-9]', '', 'g'),10) then
        raise exception 'Phone number changes must be verified through the configured OTP provider.';
      end if;
    end if;

    if new.onboarding_status is distinct from old.onboarding_status then
      if new.onboarding_status <> 'submitted'
         or old.onboarding_status not in ('incomplete','rejected')
         or old.phone_verified_at is null
         or not exists (
           select 1 from public.seller_verifications sv
           where sv.profile_id = old.id and sv.status = 'pending'
         ) then
        raise exception 'Seller onboarding status can only be advanced after verified phone and document submission.';
      end if;
    end if;
  end if;
  return new;
end;
$fn$;

-- One profile per Indian mobile number, irrespective of punctuation or +91 prefix.
do $fn$
begin
  if exists (
    select 1
    from public.profiles
    where phone is not null and length(regexp_replace(phone, '[^0-9]', '', 'g')) >= 10
    group by right(regexp_replace(phone, '[^0-9]', '', 'g'), 10)
    having count(*) > 1
  ) then
    raise exception 'Duplicate phone numbers already exist in profiles. Resolve those accounts before applying this migration.';
  end if;
end;
$fn$;

create unique index if not exists profiles_phone_last10_unique
on public.profiles (right(regexp_replace(phone, '[^0-9]', '', 'g'), 10))
where phone is not null and length(regexp_replace(phone, '[^0-9]', '', 'g')) >= 10;

-- Only verified, admin-approved seller accounts can create listings.
drop policy if exists "dealer seller can create own property" on public.properties;
drop policy if exists "approved listing accounts can create own property" on public.properties;
drop policy if exists "approved verified sellers can create own property" on public.properties;
create policy "approved verified sellers can create own property"
on public.properties for insert to authenticated
with check (
  owner_id = auth.uid()
  and public.current_app_role()::text in ('seller','dealer','builder','agent')
  and exists (
    select 1 from public.profiles pr
    where pr.id = auth.uid()
      and pr.phone_verified_at is not null
      and pr.onboarding_status = 'approved'
      and (pr.role::text = 'seller' or pr.dealer_status = 'approved')
  )
);

-- All seller files remain private until listing moderation is complete.
update storage.buckets
set public = false,
    file_size_limit = 104857600,
    allowed_mime_types = array['application/pdf','image/jpeg','image/png','image/webp','video/mp4','video/quicktime']
where id = 'property-private';
update storage.buckets set public = false where id = 'property-public';

drop policy if exists "public reads approved listing photos" on storage.objects;
drop policy if exists "dealer uploads own public media folder" on storage.objects;
drop policy if exists "dealer reads own private documents" on storage.objects;
drop policy if exists "dealer uploads own private documents" on storage.objects;
drop policy if exists "seller uploads own verification files" on storage.objects;
drop policy if exists "seller reads own verification files" on storage.objects;
drop policy if exists "seller uploads own private files" on storage.objects;
create policy "seller uploads own private files"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'property-private'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "seller and admin read private files and approved public media" on storage.objects;
create policy "seller and admin read private files and approved public media"
on storage.objects for select
using (
  bucket_id = 'property-private'
  and (
    (storage.foldername(name))[1] = auth.uid()::text
    or public.is_admin()
    or exists (
      select 1 from public.property_media pm
      where pm.storage_path = name and pm.is_public = true
    )
  )
);

drop policy if exists "seller removes own private files" on storage.objects;
create policy "seller removes own private files"
on storage.objects for delete to authenticated
using (
  bucket_id = 'property-private'
  and (storage.foldername(name))[1] = auth.uid()::text
);

-- Public media access is tied to an actually published and admin-verified listing.
drop policy if exists "media read public or owner or admin" on public.property_media;
drop policy if exists "media read approved public or owner admin" on public.property_media;
create policy "media read approved public or owner admin"
on public.property_media for select
using (
  uploaded_by = auth.uid()
  or public.is_admin()
  or (
    is_public = true
    and exists (
      select 1 from public.properties p
      where p.id = property_id
        and p.listing_status = 'published'
        and p.admin_verified = true
    )
  )
);

-- Only an administrator can mark listing media public after review.
drop policy if exists "admin manages property media" on public.property_media;
create policy "admin manages property media"
on public.property_media for update to authenticated
using (public.is_admin())
with check (public.is_admin());

drop policy if exists "seller sees own verification requests" on public.seller_verifications;
create policy "seller sees own verification requests"
on public.seller_verifications for select to authenticated
using (profile_id = auth.uid() or public.is_admin());

drop policy if exists "seller submits own verification request" on public.seller_verifications;
create policy "seller submits own verification request"
on public.seller_verifications for insert to authenticated
with check (
  profile_id = auth.uid()
  and status = 'pending'
  and reviewer_id is null
  and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.phone_verified_at is not null
  )
);

drop policy if exists "admin reviews seller verification" on public.seller_verifications;
create policy "admin reviews seller verification"
on public.seller_verifications for update to authenticated
using (public.is_admin())
with check (public.is_admin());

create index if not exists properties_public_collection_idx
on public.properties (city, property_type, price_amount)
where listing_status = 'published' and admin_verified = true;

create index if not exists property_media_property_public_idx
on public.property_media (property_id, sort_order)
where is_public = true;
