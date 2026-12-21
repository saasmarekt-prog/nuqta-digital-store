# Nuqta Digital Store — Admin Console v0.2

Arabic RTL Next.js App Router application connected to the existing Supabase project.

## Included
- Storefront shell with live categories and active products from Supabase.
- Email/password sign-up and sign-in using Supabase Auth SSR cookies.
- Protected `/admin` area with a server-side admin membership check.
- Live dashboard counts and pages for products, categories, suppliers, batches/card inventory metadata, orders, and customers.
- Admin CRUD for categories, products, product variants, suppliers, and batch metadata.
- Read-only order/customer/financial overviews.
- RLS policies and role membership live in the Supabase database; no service-role key is present in the browser or repository.

## Supabase project
- Project ref: `fpuclgwkrdxqntngjqek`
- URL: `https://fpuclgwkrdxqntngjqek.supabase.co`
- Browser key: publishable key only (in `.env.local`; safe for browser use subject to RLS).

## Run locally
```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Provision the first owner
1. Register an account through `/signup` and confirm the email if email confirmation is enabled.
2. Obtain the account UUID from Supabase Dashboard → Authentication → Users.
3. As the project owner, run this SQL in the Supabase SQL Editor, replacing the UUID with the verified account ID:

```sql
insert into app_private.admin_members (user_id, role, is_active)
values ('00000000-0000-0000-0000-000000000000', 'owner', true)
on conflict (user_id) do update set role = 'owner', is_active = true;
```

Never give admin membership based on `user_metadata`, query parameters, or a user-controlled profile field. `app_private.admin_members` is not exposed through the Data API and has no client policies. Only a project owner/database administrator should provision the first owner.

## Important operational limits
- No live payment gateway, provider webhook, wallet top-up, card delivery, or redemption is enabled.
- Inventory batch records do not contain card codes. Raw codes must be ingested only by a future server-side import function that encrypts with AES-256-GCM and stores keys outside the database. The browser never receives ciphertext or plaintext secrets.
- Order and customer screens are read-only. Payment state and financial ledger are not editable in this UI.
- Add production domain, email templates, rate limiting, backup policy, and monitoring before public launch.

## Security model
- Admin UI uses `auth.getUser()` plus `public.current_user_is_admin()` on the server.
- RLS gates catalog write operations and admin-only reads.
- Admin membership table is in the private schema with RLS enabled and no client grants.
- The public admin-check wrapper is `SECURITY INVOKER`; the membership lookup runs in a private `SECURITY DEFINER` helper with a fixed search path and explicit `auth.uid()` match.
- No service-role or secret key is included.
