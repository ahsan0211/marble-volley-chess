# Browser Arcade

[Open the arcade and play](https://ahsan0211.github.io/marble-volley-chess/). The games run in a web browser without an account.

| Game | Modes |
| --- | --- |
| Marble Rumble | Practice against bots or host an online room for up to four people. Pick Race, Gem Grab, Survival or Crown Race. |
| Sky Volley | Play 2 vs 2 with an AI teammate, share a keyboard with a friend or invite one friend online. First to seven wins. |
| Knightcap Chess | Play a bot at one of three difficulty levels or share the board with a friend on one device. |

Marble Rumble and Sky Volley use the public PeerJS signalling service for online rooms. Invite links work while the host keeps the game open. Connections depend on both players' networks.

## Run locally

From the repository root, serve the included site with:

```sh
python3 -m http.server 8000 --directory docs
```

Open `http://localhost:8000/`. The 3D games work best in a browser with WebGL.

## Build and test

Use Node.js 22.12+ and npm.

```sh
npm ci --prefix marble-race
npm run build
npm test
```

The build refreshes the Marble Rumble and Knightcap Chess pages in `docs/`. Sky Volley's browser source and assets live in `docs/sky-volley/`. Third-party notices accompany the browser assets.
