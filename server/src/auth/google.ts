import { OAuth2Client } from 'google-auth-library';
import type { Config } from '../config.ts';

export interface GoogleIdentity {
  sub: string;
  email: string;
  emailVerified: boolean;
  /** Set for Google Workspace accounts. */
  hostedDomain?: string;
  name?: string;
  picture?: string;
}

/** The two things we need from Google; tests replace this with a fake. */
export interface Google {
  authUrl(redirectUri: string, state: string, nonce: string): string;
  exchange(code: string, redirectUri: string, nonce: string): Promise<GoogleIdentity>;
}

export function createGoogle(config: Pick<Config, 'googleClientId' | 'googleClientSecret'>): Google {
  const client = (redirectUri: string) =>
    new OAuth2Client({
      clientId: config.googleClientId,
      clientSecret: config.googleClientSecret,
      redirectUri,
    });

  return {
    authUrl: (redirectUri, state, nonce) => {
      const url = new URL(
        client(redirectUri).generateAuthUrl({
          scope: ['openid', 'email', 'profile'],
          state,
          prompt: 'select_account',
        }),
      );
      url.searchParams.set('nonce', nonce);
      return url.toString();
    },

    async exchange(code, redirectUri, nonce) {
      const oauth = client(redirectUri);
      const { tokens } = await oauth.getToken(code);
      if (!tokens.id_token) throw new Error('Google returned no ID token');
      // Checks the signature, audience, issuer and expiry.
      const ticket = await oauth.verifyIdToken({ idToken: tokens.id_token, audience: config.googleClientId });
      const claims = ticket.getPayload();
      if (!claims?.email || claims.nonce !== nonce) throw new Error('Google ID token does not match the request');
      return {
        sub: claims.sub,
        email: claims.email.toLowerCase(),
        emailVerified: claims.email_verified === true,
        hostedDomain: claims.hd,
        name: claims.name,
        picture: claims.picture,
      };
    },
  };
}
