import 'server-only'

import { createClient } from '@supabase/supabase-js'

/**
 * Privileged Supabase client for trusted server routes only.
 * Never import this module from a Client Component or expose its key via NEXT_PUBLIC_.
 */
export function createServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const secretKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!url || !secretKey) {
    throw new Error('Supabase server credentials are not configured.')
  }

  return createClient(url, secretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  })
}
