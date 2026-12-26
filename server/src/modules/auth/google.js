import { createRemoteJWKSet, errors, jwtVerify } from 'jose';
import { GOOGLE_CLIENT_ID } from '../../config/env.js';

let keys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
// Tests swap in their own key set so they never touch the network.
export const setGoogleKeys = (next) => { keys = next; };

// How recent a credential must be to stand in for a password.
const FRESH_SECONDS = 5 * 60;
const CLOCK_SKEW_SECONDS = 30;

export const credentialSchema = { type: 'string', minLength: 1, maxLength: 4096 };

// Errors that mean the token itself is bad, as opposed to Google's keys being unreachable.
const BAD_TOKEN = [
  errors.JWTClaimValidationFailed, errors.JWTExpired, errors.JWTInvalid, errors.JWSInvalid,
  errors.JWSSignatureVerificationFailed, errors.JOSEAlgNotAllowed, errors.JOSENotSupported,
  errors.JWKSNoMatchingKey,
];

// Failures are 400 or 503 and never 401, which would sign the person out in the browser.
const failure = (status, code, error) => ({ failure: { status, body: { error, code } } });

/** Returns { claims } for a genuine Google ID token, otherwise { failure: { status, body } }. */
export async function checkGoogle(credential, { fresh = false, log } = {}) {
  if (!GOOGLE_CLIENT_ID) return failure(503, 'google_off', 'Google sign-in is not set up on this server');

  let claims;
  try {
    ({ payload: claims } = await jwtVerify(String(credential ?? ''), keys, {
      algorithms: ['RS256'],
      audience: GOOGLE_CLIENT_ID,
      issuer: ['accounts.google.com', 'https://accounts.google.com'],
      requiredClaims: ['sub', 'exp', 'iat'],
      clockTolerance: CLOCK_SKEW_SECONDS,
    }));
  } catch (err) {
    if (BAD_TOKEN.some((type) => err instanceof type)) {
      return failure(400, 'invalid_google_token', 'Google sign-in could not be verified. Please try again.');
    }
    log?.error({ err }, 'could not check a Google token');
    return failure(503, 'google_unavailable', 'Google could not be reached. Please try again.');
  }

  if (typeof claims.sub !== 'string' || !claims.sub) {
    return failure(400, 'invalid_google_token', 'Google sign-in could not be verified. Please try again.');
  }
  const age = Date.now() / 1000 - claims.iat;
  if (fresh && !(age <= FRESH_SECONDS && age >= -CLOCK_SKEW_SECONDS)) {
    return failure(400, 'stale_google_token', 'Please confirm with Google again.');
  }
  return { claims };
}
