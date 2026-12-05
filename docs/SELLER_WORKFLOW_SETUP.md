# Seller and listing workflow setup

This workflow is implemented on the `production-readiness` branch. Apply the database migration and configure the OTP provider before testing seller registration.

## 1. Apply the migration

In Supabase → SQL Editor, run:

`supabase/migrations/0003_seller_listing_workflow.sql`

Run it after the existing initial and 0002 migrations. It adds the phone uniqueness rule, seller verification fields, secure media policies and seller listing approval rules.

If it reports duplicate phone numbers, do not remove the unique index or bypass the check. Review the affected profiles in Supabase and resolve duplicate accounts first.

## 2. Configure mobile OTP

The application uses Supabase Auth phone change verification for the seller's mobile number.

In Supabase:
1. Open Authentication → Providers → Phone and enable the Phone provider.
2. Configure a supported SMS provider and its credentials.
3. Set the SMS OTP message template and test delivery to an Indian mobile number.
4. Confirm the Auth phone-number settings allow the required country/region.
5. Keep provider credentials in Supabase Auth settings, never in frontend environment variables.

The seller onboarding screen will not accept document submission until Supabase confirms the OTP. If SMS is not configured, the OTP request will fail and the seller cannot be approved for listing access.

## 3. Create the first admin

1. Register a normal account using the intended admin email.
2. Confirm the email and sign in once so the profile row is created.
3. In Supabase SQL Editor, assign the admin role to that user's actual Auth UUID:

```sql
update public.profiles
set role = 'admin'
where id = 'REPLACE_WITH_AUTH_USER_UUID';
```

Do not expose the service-role key or grant admin access through signup metadata.

## 4. Seller onboarding

1. Seller registers as an owner or dealer and confirms their email.
2. Seller signs in and opens the seller workspace.
3. Seller verifies their mobile number with OTP.
4. Individual owners upload identity and ownership/authorisation proof.
5. Builders, agents and dealers upload identity and business/agency/builder proof. RERA proof is optional where applicable.
6. Documents are stored in the private `property-private` bucket.
7. Admin reviews the documents and approves or rejects the seller.

Do not request an unmasked Aadhaar copy or retain full Aadhaar numbers. Collect the minimum legally appropriate evidence, define a retention period and restrict access to authorised reviewers.

## 5. Property submission and publication

1. An approved seller opens the seller workspace and submits property details.
2. The seller uploads at least one photo and may add videos and a floor plan.
3. All uploads remain private while the listing is pending review.
4. Admin reviews the property details and media.
5. Admin approval publishes the listing and exposes only its approved photos/videos through short-lived signed URLs.
6. Rejected listings remain private and show a review note in the seller workspace.

Only approved listings appear on the homepage and property search. Seller phone numbers and legal documents are not shown to buyers.

## 6. Buyer enquiries

- Buyers can browse approved properties without signing in.
- Buyers can send a property enquiry without registering.
- Enquiries and Contact Us messages are saved in Supabase.
- Admin can review each enquiry and update its status.

## 7. Required end-to-end tests before launch

- [ ] Register a buyer and confirm buyer access.
- [ ] Register an individual seller and a dealer/builder account.
- [ ] Try a mobile number already used by another account; confirm the duplicate-number message.
- [ ] Confirm an incorrect OTP is rejected and a correct OTP is accepted.
- [ ] Confirm seller documents are private to the seller and admin.
- [ ] Confirm a seller cannot create a listing before admin approval.
- [ ] Upload photos, a video and a floor plan; confirm uploads remain private while pending.
- [ ] Approve the seller, then submit a listing and approve it as admin.
- [ ] Confirm the listing appears on the homepage and search only after approval.
- [ ] Confirm buyers can view approved media and submit enquiries without an account.
- [ ] Confirm the seller's private phone number and verification documents are never shown publicly.
- [ ] Confirm a seller cannot access another seller's documents or listings.

A successful Vercel preview deployment does not replace these Supabase and browser-level tests.
