export interface Site {
  /** Where the interface is served; the browser is only ever sent back here. */
  appUrl: string;
  /** The address of this server, as the browser sees it. */
  publicUrl: string;
}

export interface Config {
  googleClientId: string;
  googleClientSecret: string;
  ownerEmail: string;
  site: Site;
  devSite?: Site;
  dbPath: string;
  port: number;
}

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
    dbPath: env.DB_PATH || 'where-is-it.db',
    port,
  };
}
