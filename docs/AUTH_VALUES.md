# Sign-in values (not secrets)

Tenant ID: cd42a0d7-61a4-4bb8-9dd4-92e10783b28e
Tenant subdomain: sathibhai

Sathibhai API  (client id): 8455d6c6-da2a-4a8a-b221-a2dc7acd6cf1
Sathibhai Web  (client id): 2ae5eacb-c1a9-40be-a958-92f963ca4ade

## API settings (checked by the server)
OIDC_ISSUER   = https://cd42a0d7-61a4-4bb8-9dd4-92e10783b28e.ciamlogin.com/cd42a0d7-61a4-4bb8-9dd4-92e10783b28e/v2.0
OIDC_JWKS_URI = https://sathibhai.ciamlogin.com/cd42a0d7-61a4-4bb8-9dd4-92e10783b28e/discovery/v2.0/keys
OIDC_AUDIENCE = 8455d6c6-da2a-4a8a-b221-a2dc7acd6cf1

## Web app settings (sent to the browser by /config.js)
OIDC_AUTHORITY      = https://sathibhai.ciamlogin.com/cd42a0d7-61a4-4bb8-9dd4-92e10783b28e
OIDC_WEB_CLIENT_ID  = 2ae5eacb-c1a9-40be-a958-92f963ca4ade
OIDC_API_SCOPE      = api://8455d6c6-da2a-4a8a-b221-a2dc7acd6cf1/access
(Confirm the scope in the portal: Sathibhai API > Expose an API shows the exact "api://..." value.)

## Redirect addresses registered on "Sathibhai Web" (SPA platform)
http://localhost:3000/        for local testing
https://<the deployed site>/  added in module M5

Phase 2 (later): Google and Facebook sign-in.
