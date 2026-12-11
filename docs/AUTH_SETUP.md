# Sign-in setup (module M3)

Goal: people sign in with email and password, Google or Facebook, and the API receives a signed token it can trust. You create the pieces in Microsoft Entra External ID (the identity service), Google and Facebook. Allow about 1 to 2 hours. Menu names change from time to time, so if a label differs, look for the closest one.

Never send me a secret. The Google client secret and the Facebook app secret go only into the Azure portal.

## 1. Create the sign-in tenant

1. Open https://entra.microsoft.com and sign in with `harishdahal335@gmail.com`.
2. Go to **Entra ID > Overview > Manage tenants > Create**. Choose the **External** configuration, name it `Sathibhai`, and pick the same region you used for the database. Link it to your Azure subscription if it asks.
3. Switch into the new tenant (**Manage tenants > Switch**).
4. On the tenant **Overview** page, note the **Tenant ID** and the **Primary domain**. The part before `.onmicrosoft.com` is the **subdomain**. Sign-in addresses use `<subdomain>.ciamlogin.com`.

## 2. Register the API

1. **App registrations > New registration**. Name: `Sathibhai API`. Accounts: this organizational directory only. Register.
2. Note the **Application (client) ID**. This is the API's audience.
3. **Expose an API**: accept the suggested Application ID URI (`api://<client id>`). Add a scope named `access`, who can consent: **Admins and users**, with short display texts such as "Use the expense tracker".
4. **Token configuration > Add optional claim**, token type **Access**, tick **email**. Save. The API matches people to the team by email, so this claim must be present.

## 3. Register the web app

1. **App registrations > New registration**. Name: `Sathibhai Web`. Platform: **Single-page application (SPA)**.
2. Redirect URI: `http://localhost:3000/` for now. We add the real website address when the site is deployed.
3. Note the **Application (client) ID**.
4. **API permissions > Add a permission > My APIs > Sathibhai API > access**. Then **Grant admin consent** for the tenant.

## 4. Create the sign-in flow

1. **External Identities > User flows > New user flow**. Name `signup-signin`.
2. Identity providers: tick **Email with password** (people verify their email with a one-time code when they sign up).
3. Under user attributes, collect **Display Name**.
4. Create it, then open it and **Applications > Add application**, and add `Sathibhai Web`.

## 5. Add Google

1. In https://console.cloud.google.com create a project, then **APIs & Services > OAuth consent screen**. Choose **External**, fill in the app name and your email, and publish the app (so people outside your test list can sign in).
2. **Credentials > Create credentials > OAuth client ID > Web application**.
3. In Entra: **External Identities > All identity providers > Google**. The portal shows the **redirect URIs** Google needs. Copy them exactly into Google's "Authorized redirect URIs" field.
4. Copy Google's **Client ID** and **Client secret** into the Entra Google provider page and save.
5. Open the `signup-signin` flow and tick **Google** as a provider.

## 6. Add Facebook

1. In https://developers.facebook.com create an app (type: **Authenticate and request data from users with Facebook Login**).
2. Add **Facebook Login > Settings**, and paste the redirect URI shown on the Entra Facebook provider page into **Valid OAuth Redirect URIs**.
3. Copy the **App ID** and **App secret** from Facebook into the Entra Facebook provider page and save.
4. Tick **Facebook** in the `signup-signin` flow.
5. Facebook keeps new apps in **Development mode**. In that mode only people you add under **App roles** can sign in. Making it public needs Facebook's app review and usually a privacy policy address. Do this last, before launch.

## 7. Values to send me (none are secrets)

Open this address in a browser, replacing the two placeholders:

`https://<subdomain>.ciamlogin.com/<tenant id>/v2.0/.well-known/openid-configuration`

Send me:

1. The `issuer` value from that page, exactly as written.
2. The `jwks_uri` value from that page.
3. The API's **Application (client) ID**.
4. The web app's **Application (client) ID**.
5. The tenant **subdomain** and **Tenant ID**.
6. Which of the three sign-in methods you got working.

These become `OIDC_ISSUER`, `OIDC_JWKS_URI` and `OIDC_AUDIENCE` in module M5, and the web app settings in module M4.

## Things to check later

- After the web app sign-in exists (M4), I will decode one real token to confirm the `iss`, `aud` and `email` claims match what the API expects. Providers sometimes differ from their documentation, so this is the real test.
- If a Google or Facebook user reports "not part of this team", their email differs from the one an admin added. The admin fixes it by adding that email.
