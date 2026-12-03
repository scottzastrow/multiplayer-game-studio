# Studio peer-review deployment

Engine validates the session cookie at `GET /api/v1/me`. Nginx uses it to
guard the Studio page, and Studio validates it independently for every API
request. Sign into Engine and open `/studio/` in the same browser.

The first visit creates a private copy of the curated Astraeum starter for
that Engine account. Studio uses the verified account ID to choose its
database and uploaded artwork. Publishing to Engine is a separate action.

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
point `/opt/multiplayer-game-studio/current` at it. Keep the release root-owned
and readable by the dedicated `multiplayer-game-studio` system user. The
systemd unit creates and owns `/var/lib/multiplayer-game-studio` for private
workspaces, so rolling the release forward does not reset them. Include that
directory in backups. If copying an already bootstrapped checkout, preserve
symlinks and verify they resolve in the release directory.

Install `deploy/multiplayer-game-studio.service` into `/etc/systemd/system/`,
then run `sudo systemctl daemon-reload` and
`sudo systemctl enable --now multiplayer-game-studio.service`.

Confirm the local Studio API responds with 401 before adding the Nginx include.

```sh
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:4179/api/projects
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
- With two accounts in separate browser profiles, save and reopen a game and
  imported asset in each workspace. Confirm direct requests for the other
  account’s project and artwork fail. Sign out in one profile and confirm
  its API requests return 401 while the other account can keep working.
- Check Engine readiness and open its lobby after the Nginx reload.

To withdraw the demo, remove the Studio include from the Engine HTTPS server
block, validate and reload Nginx, then stop the Studio service.
