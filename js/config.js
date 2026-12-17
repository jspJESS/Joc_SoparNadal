// Configuració de connexió a Supabase.
// Quan creïs el projecte gratuït a https://supabase.com, enganxa aquí la teva URL i la clau pública (anon key).
// Mentre estiguin buides o amb els valors d'exemple, l'app funcionarà en Mode Demo Local (guardant al navegador).

export const CONFIG = {
  SUPABASE_URL: 'https://zcbokhkceghqzkerqrnm.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_oYi2MvFT4Zo0pxsfnxoS4w_DD2NIVJ0',
  POLL_INTERVAL_MS: 6000,
  DEFAULT_TARGET_PERCENT: 95,
  DEFAULT_SURPRISE_TEXT: 'Enhorabona! El cambrer us convida a una ronda de xupitos!!!',
};

export function isSupabaseConfigured() {
  return (
    Boolean(CONFIG.SUPABASE_URL) &&
    Boolean(CONFIG.SUPABASE_ANON_KEY) &&
    !CONFIG.SUPABASE_URL.includes('YOUR_PROJECT_ID') &&
    !CONFIG.SUPABASE_ANON_KEY.includes('YOUR_SUPABASE_ANON_KEY')
  );
}
