# Firebase Push — Preview webhook setup

This feature keeps Supabase `notifications` as the source of truth and uses FCM only as a delivery channel.

## Required Preview-only environment variables

- `FIREBASE_SERVICE_ACCOUNT_JSON`: complete Firebase service-account JSON. Server-side only; never commit it or expose it through a `NEXT_PUBLIC_*` variable.
- `SUPABASE_PUSH_WEBHOOK_SECRET`: a newly generated high-entropy random secret (at least 32 random bytes, encoded as hex). Store the same value in Vercel Preview and the Supabase Database Webhook header. Do not reuse the Firebase private key, Supabase service-role key, or VAPID key.

## Configure Supabase Database Webhook (Preview project only)

In the Supabase dashboard for the Preview project:

1. Open **Database → Webhooks** and create a webhook.
2. Name it `nuqta-firebase-push-preview`.
3. Table: `public.notifications`; event: **INSERT** only.
4. Method: **POST**.
5. URL: `https://<PREVIEW-DEPLOYMENT-HOST>/api/webhooks/supabase-notification`.
6. Add headers:
   - `Content-Type: application/json`
   - `x-nuqta-push-secret: <same SUPABASE_PUSH_WEBHOOK_SECRET>`
7. Save and use the webhook test facility only with a safe test notification in Preview.

The endpoint validates the shared secret using a constant-time comparison, looks up the inserted notification on the server, and sends only a generic notification title/body plus an internal destination. It does not expose product codes or delivery secrets.

## Verification checklist

- Confirm the Vercel deployment uses Preview environment variables.
- Confirm the webhook points to the current Preview deployment, not the production domain.
- Insert a test notification for a test account in Preview.
- Verify one push arrives while the website is closed, then inspect the server response/logs.
- Verify duplicate webhook delivery does not send a second push.
- Verify invalid FCM tokens are removed.
- Delete test notifications/devices after testing.

Do not configure this webhook in the Production Supabase project or merge/deploy this branch to Production until explicitly approved.
