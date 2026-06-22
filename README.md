# Live Basketball Draft — GitHub Pages Version

This project uses only HTML, CSS, and vanilla JavaScript. Every file stays in the root of one GitHub repository.

## Files

- `index.html` — home page
- `commissioner.html` — commissioner controls
- `team.html` — team draft room
- `display.html` — full-screen public display
- `styles.css` — styling for every page
- `config.js` — Supabase URL and anonymous key
- `common.js` — shared data and real-time logic
- `commissioner.js`, `team.js`, `display.js` — page logic
- `setup.sql` — one-time Supabase database setup

## Test immediately without Supabase

Open `index.html` in a browser. It automatically runs in local demo mode.

Demo commissioner password: `commissioner`

Demo team codes:

- Los Angeles Lakers: `LAKERS`
- San Antonio Spurs: `SPURS`
- Chicago Bulls: `BULLS`

Local demo mode only synchronizes tabs in the same browser. For multiple devices, complete the Supabase setup below.

## Connect Supabase for live multi-device use

1. Create a free Supabase project.
2. Open the SQL Editor.
3. Paste and run the full contents of `setup.sql`.
4. In Supabase, open **Project Settings > API**.
5. Copy the Project URL and anonymous public key.
6. Paste them into `config.js`.
7. In Supabase, open **Database > Replication** and enable Realtime for:
   - `draft_settings`
   - `teams`
   - `players`
   - `picks`
8. The default live commissioner password is `change-me-now`. Change it in `setup.sql` before running it, or use the included `admin_change_password` RPC from the Supabase SQL editor.

Example password change from the SQL editor:

```sql
select public.admin_change_password('change-me-now', 'your-new-strong-password');
```

## Publish on GitHub Pages

1. Create a new GitHub repository.
2. Upload all files directly into the repository root. Do not create folders.
3. Open **Settings > Pages**.
4. Under **Build and deployment**, choose **Deploy from a branch**.
5. Select the `main` branch and `/ (root)`.
6. Save.

Your pages will be available at:

- `https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/`
- `https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/commissioner.html`
- `https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/team.html`
- `https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/display.html`

## Security note

The Supabase anonymous key is designed to be public in browser applications. The SQL file protects writes with Row Level Security and password-checked database functions. Use strong commissioner and team passwords, especially for a public event.
