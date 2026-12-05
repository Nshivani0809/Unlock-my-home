-- Unlock My Home: production seller/listing workflow hardening.
-- Apply AFTER the existing migrations. This migration is safe to re-run.



-- Keep unverified signup phone values out of the unique contact field.
-- The submitted phone is copied to profiles only after Supabase Auth OTP succeeds.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $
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
$;

-- Do not trust client-side profile updates for verification or approval flags.
-- A phone verification timestamp is accepted only when the authenticated JWT
-- contains the same phone number verified by Supabase Auth.
create or replace function public.protect_profile_privileges()
returns trigger
language plpgsql
security definer
set search_path = public
as $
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
$;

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

-- A phone number must belong to one account. Store canonical E.164 (+91XXXXXXXXXX)
-- values from the application; the index also catches differently formatted duplicates.
do $$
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
end $$;

create unique index if not exists profiles_phone_last10_unique
on public.profiles (right(regexp_replace(phone, '[^0-9]', '', 'g'), 10))
where phone is not null and length(regexp_replace(phone, '[^0-9]', '', 'g')) >= 10;

-- Seller access is granted only after both phone verification and admin approval.
drop policy if exists "approved listing accounts can create own property" on public.properties;\ndrop policy if exists "approved verified sellers can create own property" on public.properties;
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
      and (
        pr.role::text = 'seller'
        or pr.dealer_status = 'approved'
      )
  )
);

update storage.buckets
set file_size_limit = 104857600,
    allowed_mime_types = array['application/pdf','image/jpeg','image/png','image/webp','video/mp4','video/quicktime']
where id = 'property-private';

-- Keep all uploads private until an administrator approves the listing media.
-- Public property pages should use short-lived signed URLs for approved media.
update storage.buckets set public = false where id in ('property-public','property-private');

drop policy if exists "public reads approved listing photos" on storage.objects;
drop policy if exists "dealer uploads own public media folder" on storage.objects;
drop policy if exists "dealer reads own private documents" on storage.objects;
drop policy if exists "dealer uploads own private documents" on storage.objects;
drop policy if exists "seller uploads own verification files" on storage.objects;
drop policy if exists "seller reads own verification files" on storage.objects;

drop policy if exists "seller uploads own private files" on storage.objects;\ncreate policy "seller uploads own private files"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'property-private'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "seller and admin read private files and approved public media" on storage.objects;\ncreate policy "seller and admin read private files and approved public media"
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

drop policy if exists "seller removes own private files" on storage.objects;\ncreate policy "seller removes own private files"
on storage.objects for delete to authenticated
using (
  bucket_id = 'property-private'
  and (storage.foldername(name))[1] = auth.uid()::text
);

-- Only admins can expose uploaded media to buyers after reviewing the listing.
drop policy if exists "admin manages property media" on public.property_media;
create policy "admin manages property media"
on public.property_media for update to authenticated
using (public.is_admin())
with check (public.is_admin());

-- Admins can approve/reject seller documents; sellers can only submit pending rows.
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
