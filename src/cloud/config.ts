// ─────────────────────────────────────────────────────────────────────────────
// SHARED CHOIR LIBRARY SETTINGS
//
// Leave both lines empty and the app works exactly as before: songs are saved
// on each phone only.
//
// To share songs with everyone, create a free Supabase project, run the
// supabase-setup.sql file there, then paste your Project URL and Publishable
// key between the quotes below. (It is safe to put the publishable key in the
// app: it can only READ songs. Changing songs needs the choir passcode.)
// ─────────────────────────────────────────────────────────────────────────────
export const CLOUD_URL = '';   'https://iwdksddjvmjxnomjxcgs.supabase.co'
export const CLOUD_KEY = '';   'sb_publishable_-DCD6ifpPz2bkqwrfoZBFw__jb9x3NB'

export const cloudEnabled = CLOUD_URL.trim() !== '' && CLOUD_KEY.trim() !== '';
