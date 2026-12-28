# SWAMIJI Admin Portal — staging setup

This branch adds a restricted Google sign-in foundation only. It does not change the public chat or enable PDF, KnowledgeBase, or Memory mutations. Do not deploy until the configuration checklist is complete and the code is reviewed.

## Netlify environment variables required
- GOOGLE_CLIENT_ID: OAuth web client ID from Google Cloud.
- GOOGLE_CLIENT_SECRET: matching OAuth web client secret.
- SWAMIJI_SESSION_SECRET: a fresh random secret with at least 32 random bytes, encoded as hex or base64.

Keep GOOGLE_CLIENT_SECRET and SWAMIJI_SESSION_SECRET private. Never put them in browser code, GitHub files, or chat messages.

## Google OAuth web client
Authorized JavaScript origin:
https://rad-basbousa-ce74aa.netlify.app

Authorized redirect URI:
https://rad-basbousa-ce74aa.netlify.app/.netlify/functions/admin-auth-callback

Requested scopes: openid email only.
While the OAuth app is in Testing status, add upsandka@gmail.com as a test user.

## Routes
- /admin/
- /.netlify/functions/admin-auth-start
- /.netlify/functions/admin-auth-callback
- /.netlify/functions/admin-session
- /.netlify/functions/admin-logout

The callback checks the HMAC-protected OAuth state cookie, exchanges the authorization code server-side, verifies Google's ID token signature via tokeninfo and checks audience, issuer, expiry, and email_verified, permits only upsandka@gmail.com, and issues a four-hour HttpOnly/Secure/SameSite session cookie.

## Security boundary
This is only the first authentication foundation. Every future admin API must independently validate the signed session server-side before reading or changing Drive, Sheets, or knowledge records. Logout clears the browser session cookie. Add CSRF protection and server-side session revocation before enabling mutations. Never rely on browser display state for authorization.

No Netlify deployment is authorized by this branch work.