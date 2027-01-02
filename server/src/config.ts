export interface Site {
  /** Where the interface is served; the browser is only ever sent back here. */
  appUrl: string;
  /** The address of this server, as the browser sees it. */
  publicUrl: string;
}

export interface PushKeys {
  publicKey: string;
  privateKey: string;
  /** Who the push services can contact about these messages: a web or mail address. */
  subject: string;
}

export interface Config {
  googleClientId: string;
  googleClientSecret: string;
  ownerEmail: string;
  site: Site;
  devSite?: Site;
  /** Notifications are off until these are set. */
  push?: PushKeys;
  /** Where the language model runs, on the internal network. */
  modelUrl: string;
  dbPath: string;
  port: number;
}

/** Picks between the two configured sites only; a request never supplies an address. */
export const siteFor = (config: Config, host: string | undefined): Site =>
  config.devSite && host === new URL(config.devSite.publicUrl).host ? config.devSite : config.site;

/** Where Google sends the browser back, as registered in Google's console. */
export const googleReturn = (site: Site) => `${site.publicUrl}/api/auth/google/callback`;

const REQUIRED = [
  'GOOGLE_AUTH_CLIENT_ID',
  'GOOGLE_AUTH_CLIENT_SECRET',
  'OWNER_EMAIL',
  'APP_URL',
  'PUBLIC_URL',
] as const;

export function readConfig(env: Record<string, string | undefined> = process.env): Config {
  const missing = REQUIRED.filter((name) => !env[name]?.trim());
  if (missing.length) throw new Error(`Missing settings in .env: ${missing.join(', ')}`);
  const get = (name: (typeof REQUIRED)[number]) => env[name]!.trim();
  const port = Number(env.PORT || 3000);
  const url = (name: string, value: string) => {
    if (!URL.canParse(value)) throw new Error(`${name} in .env is not a web address`);
    return value;
  };
  return {
    googleClientId: get('GOOGLE_AUTH_CLIENT_ID'),
    googleClientSecret: get('GOOGLE_AUTH_CLIENT_SECRET'),
    ownerEmail: get('OWNER_EMAIL').toLowerCase(),
    site: { appUrl: url('APP_URL', get('APP_URL')), publicUrl: url('PUBLIC_URL', get('PUBLIC_URL')).replace(/\/+$/, '') },
    devSite: env.DEV_APP_URL?.trim()
      ? { appUrl: url('DEV_APP_URL', env.DEV_APP_URL.trim()), publicUrl: `http://localhost:${port}` }
      : undefined,
    push:
      env.VAPID_PUBLIC_KEY?.trim() && env.VAPID_PRIVATE_KEY?.trim()
        ? {
            publicKey: env.VAPID_PUBLIC_KEY.trim(),
            privateKey: env.VAPID_PRIVATE_KEY.trim(),
            // The app's own address, so that no personal one is sent out.
            subject: env.VAPID_SUBJECT?.trim() || get('APP_URL'),
          }
        : undefined,
    modelUrl: env.MODEL_URL || 'http://ollama:11434',
    dbPath: env.DB_PATH || 'where-is-it.db',
    port,
  };
}
