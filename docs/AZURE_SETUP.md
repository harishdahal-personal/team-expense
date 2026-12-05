# Azure setup: database (module M2b)

You do these steps once. They take about 30 minutes. Nothing here costs money if you use the free database offer and stay within its limits. Check the current limits on the page when you create the database.

## 1. Sign in to Azure

1. Go to https://portal.azure.com and sign in with `harishdahal335@gmail.com`.
2. Azure sign-in needs a Microsoft account. If this Gmail address does not have one yet, choose **Create one**, then **Use your existing email**, and verify the address.
3. If this is a new Azure account, start the free account. It asks for a card to confirm who you are.

## 2. Create the database

1. Create a **resource group** called `rg-sathibhai`. Pick a region close to most players, for example Australia East. The database and the app should use the same region.
2. Create a **SQL database**. On the first page choose **Apply free offer**.
3. Database name: `sathibhai`.
4. Create a new server called `sql-sathibhai-<something unique>`. Authentication method: **Use Microsoft Entra-only authentication**, and set yourself (`harishdahal335@gmail.com`) as the Entra admin. This means no database password exists to leak.
5. When the free limit is reached, choose **Auto-pause the database until next month**, so you are never billed by surprise.
6. Under **Networking**, turn on **Allow Azure services and resources to access this server**. Add your current IP address too if you will run commands from your own computer.
7. Create it.

## 3. Create the tables

1. In the portal, open **Cloud Shell** (the `>_` icon) and choose Bash.
2. Run these, replacing the server name with yours and the repository address with your GitHub repository:

```
git clone https://github.com/<your-user>/<your-repo>.git
cd <your-repo>/server
npm install
SQL_SERVER=sql-sathibhai-xxxx.database.windows.net SQL_DATABASE=sathibhai SQL_AUTH=default npm run migrate
```

3. It should print `Applied: 001_initial.sql`. Running it again prints `Database is already up to date.`

## 4. What I need back

- The server name (`sql-sathibhai-xxxx.database.windows.net`).
- Confirmation that step 3 printed `Applied: 001_initial.sql`.

## Later (module M5): let the web app reach the database without a password

When the App Service exists, turn on its **system-assigned managed identity**, then run this in the portal's **Query editor** for the `sathibhai` database, signed in as yourself. Replace `<app-name>` with the App Service name:

```
CREATE USER [<app-name>] FROM EXTERNAL PROVIDER;
ALTER ROLE db_datareader ADD MEMBER [<app-name>];
ALTER ROLE db_datawriter ADD MEMBER [<app-name>];
```

The app then sets `SQL_SERVER`, `SQL_DATABASE=sathibhai` and `SQL_AUTH=managed-identity`.
