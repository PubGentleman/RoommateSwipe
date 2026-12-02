import 'react-native-url-polyfill/auto';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { buildClientInfo } from '../utils/appVersion';
import { currentAppVersion } from '../utils/appVersionRuntime';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables. Check your .env file.');
}

export const isSupabaseConfigured = true;

const isWeb = Platform.OS === 'web';

const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  // Tags every request with the app version so API logs can be split by build (rollout of the last-name revoke, plan-last-name-privacy.md).
  global: { headers: { 'X-Client-Info': buildClientInfo(Platform.OS, currentAppVersion()) } },
  auth: {
    storage: isWeb ? undefined : AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: isWeb,
    flowType: isWeb ? 'pkce' : 'implicit',
  },
});

export { supabase };
