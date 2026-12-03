# Studio peer-review deployment

The Engine and Studio share the Engine session cookie. Nginx checks each Studio
request against Engine's authenticated `GET /api/v1/me`. An unauthenticated page
request returns to Engine. After signing in there, open `/studio/` again. The
Studio API serves reads to signed-in reviewers. It rejects browser writes so
peers can play the same saved demo.

## Stage on Lightsail

Use a fresh checkout of this revision. Install Node 24 and npm 11, or use the
existing runtime at `/opt/multiplayer-game-node/bin`.

```sh
export PATH="/opt/multiplayer-game-node/bin:$PATH"
npm run bootstrap -- --archive ./engine/artifacts/multiplayer-game-developer-kit-0.6.0-0a721fbe79d9.zip
npm run studio:build
test -s studio/dist/index.html
```

Stage this checkout under `/opt/multiplayer-game-studio/releases/<revision>` and
point `/opt/multiplayer-game-studio/current` at it. Use the bootstrapped demo data,
or seed it with a prepared review copy. Keep the build and application files
root-owned and grant the dedicated `multiplayer-game-studio` system user write
access to `studio/data` only. SQLite needs directory write access for its journal.
If copying an already bootstrapped checkout, preserve symlinks and verify they
resolve in the release directory.

Install `deploy/multiplayer-game-studio.service` into `/etc/systemd/system/`,
then run `sudo systemctl daemon-reload` and
`sudo systemctl enable --now multiplayer-game-studio.service`.

Confirm the local Studio API responds before adding the Nginx include.

```sh
curl -fsS http://127.0.0.1:4179/api/projects
```

Install `deploy/studio.nginx.conf` as
`/etc/nginx/snippets/multiplayer-game-studio.conf`. Add
`include /etc/nginx/snippets/multiplayer-game-studio.conf;` inside the existing
Engine HTTPS server block, then run `sudo nginx -t && sudo systemctl reload nginx`.

## Verify the public demo

- In a private window, visit `/studio/` and confirm it returns to Engine.
  A direct request to `/studio/api/projects` should return 401.
- Sign into Engine and reopen `/studio/` in the same browser. Open Astraeum Tower
  and press **Play**. Check that the map and artwork load.
- With an authenticated session, check that a POST to `/studio/api/projects`
  returns 403 and the saved demo is intact. Sign out of Engine and confirm the
  Studio API returns 401 again.
- Check Engine readiness and open its lobby after the Nginx reload.

To withdraw the demo, remove the Studio include from the Engine HTTPS server
block, validate and reload Nginx, then stop the Studio service.
