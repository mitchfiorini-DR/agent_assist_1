# ATP Agent — Demo Script (PoC)

**Audience:** Internal stakeholders / DataRobot demo  
**Duration:** ~10 minutes  
**Demo file:** `testing_data/619test.csv` (or pre-uploaded copy)

---

## Architecture (30 seconds)

| Layer | Role |
|-------|------|
| **Python** | Classifies issues, metrics, ranked transfer candidates — facts only |
| **Agent (LLM)** | Writes recommendations, network resolution plan, email drafts |
| **Dashboard** | Upload CSV, view flagged lines |
| **Review** | Per-line agent recommendation (~15s) |
| **Resolution** | Network-wide transfer plan (~1–2 min) |
| **Chat** | Conversational drill-down on the active report |

**Guardrail:** No invented plants, quantities, or dollar amounts — all facts come from the uploaded CSV.

---

## Before the demo

**Use case:** Agent Walkthrough (`6a6152cc490420714c66ae3f`)

1. **Local rehearsal** (optional): `cd new-datarobot-agent && dr run dev` → http://localhost:5173
2. **Deploy latest code** (required after recent changes):
   ```bash
   cd new-datarobot-agent
   dr run deploy
   ```
   First deploy ~10–15 min; re-deploy ~5–10 min.
3. **Open the Custom Application URL** (deployed PoC):
   **https://app.datarobot.com/custom_applications/6a6155ba490420714c66b0b3/**
4. **Pre-warm Resolution** (recommended): upload CSV → open **Resolution** → wait for plan to finish before the meeting.
5. Keep `619test.csv` ready to drag-and-drop if starting fresh.

**Deployed chat note:** The agent runs in a separate deployment from the custom app. After code changes that affect agent tools, redeploy so the agent receives `APPLICATION_ID` and calls the app's ATP API instead of local files:

```bash
cd new-datarobot-agent
# Ensure DATAROBOT_APPLICATION_ID is set in .env (from deploy output)
AGENT_DEPLOY=1 dr task run infra:up-yes
```

---

## Demo flow

### 1. Upload & triage (Dashboard) — 2 min

- Upload `619test.csv`.
- Point out metrics: cannot complete, shortfall, at-risk plants/regions.
- **Flagged Order Lines:** explain **No Supply** vs **Under Supplied** badges.
- *Say:* “Issue detection is deterministic — the LLM does not decide what’s wrong.”

### 2. Single-line recommendation (Review) — 2 min

- Click **Review** on a flagged line (e.g. a cannot-complete row).
- Wait for **“Generating recommendation…”** (~15s).
- Walk through: primary action, suggested alternatives, draft email.
- *Say:* “The agent is the recommender; Python only supplied structured facts.”

### 3. Network resolution (Resolution) — 3 min

- Open **Resolution** in the sidebar (below Chat).
- Show: resolved vs unresolved counts, transfer list (from plant → to plant, material, qty).
- *Say:* “Big-picture plan — minimize moves and use closest viable surplus. No cost data in the file, so we optimize lanes and coverage, not dollars.”

### 4. Chat — 2 min

- Ask: *“What should we do for SO &lt;number&gt;?”* or *“Which plants have the most risk?”*
- Agent should call context tools and cite CSV facts.
- Optional: draft email from chat.

### 5. Close — 1 min

- Recap: upload → triage (Python) → recommend (agent) → network plan (agent) → chat.
- PoC scope: demo deployment, not production-hardened.

---

## Dry-run checklist

| Check | Status |
|-------|--------|
| `.env` with API token, endpoint, session secret, Pulumi passphrase | Required |
| `dr run dev` — upload, Review, Resolution, Chat | Rehearse once |
| `dr run deploy` — push latest ATP features | After code changes |
| Resolution pre-generated before live demo | Recommended |

---

## Troubleshooting

| Issue | Fix |
|-------|-----|
| Review 502 | Restart `dr run dev`; ensure agent on :8842 |
| Resolution slow / timeout | Pre-generate; click **Regenerate plan** early |
| Empty dashboard after deploy | Re-upload CSV (session storage is per app instance) |
| Deploy exits 1 but URL shown | `dr task run infra:refresh -- -y` — do not redeploy |

---

## Validation command (post-deploy)

```bash
dr task run agent:cli -- -- execute-deployment \
  --user_prompt "Summarize ATP issue classification rules" \
  --deployment_id <AGENT_DEPLOYMENT_ID>
```

`AGENT_DEPLOYMENT_ID` is printed in deploy output or `pulumi stack output` from `infra/`.
