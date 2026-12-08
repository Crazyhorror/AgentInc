# AgentInc — Autonomous 3D AI Startup Office

An autonomous, proactive AI software startup (**Maya** - PM, **Liam** - Engineer, **Sofia** - Designer, **Noah** - QA) powered by **Google Antigravity CLI (`agy`)** models and rendered in a live **3D stylized isometric office** built with React Three Fiber.

## Architecture: Hosted 3D Frontend + Local Antigravity Companion Bridge

- **Cloudflare Workers Static Assets (`cloudflare.config.ts`)**: Hosts the React + Three.js 3D office globally. Any visitor can open the URL and immediately explore the full interactive 3D office in **Browser Sandbox** mode (Showcase, Daily Standup, Tasks, CEO Questions, Chat).
- **Local Antigravity Companion Bridge (`npm run bridge`)**: Any user who wants the office powered by **their own Google Antigravity (`agy`) account** runs the companion bridge locally on their machine (`http://localhost:3001`), protected by CORS + Private Network Access headers and a per-machine **Pairing Token** (`data/bridge-token.txt`).

## Local Development

```bash
npm install
npm run dev
```

- Frontend (Vite + `@cloudflare/vite-plugin`): `http://localhost:5173`
- Companion Bridge API & WebSocket: `http://localhost:3001`

## Deploy the 3D Frontend to Cloudflare Workers

```bash
# 1. Sign in to your Cloudflare account once
npx cf auth login

# 2. Verify build locally
npm run cf:build

# 3. Deploy to Cloudflare Workers (<name>.<subdomain>.workers.dev)
npm run deploy
```

## Connect Your Own Antigravity CLI to the Hosted URL

1. Ensure the official Antigravity CLI (`agy`) is installed and signed in on your computer.
2. Start your local companion bridge (optionally passing your hosted URL for a 1-click auto-pair link):
   ```bash
   HOSTED_UI_URL=https://agentinc.<your-subdomain>.workers.dev npm run bridge
   ```
3. Either open the printed **Auto-Pair URL**, or click **Connect Antigravity** in the hosted app's top bar and paste your Bridge URL (`http://localhost:3001`) + **Pairing Token**.
