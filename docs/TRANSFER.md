# Transfer: continue the Hara Hisaab work in a new chat

Paste the "Message for the new chat" below as the first message of the new chat (local Claude Code, desktop app or a
new cloud session), from inside the project folder on the `prod-ready` branch. Everything else the new chat needs is
in the repository: `docs/HANDOFF.md` (state and next steps), `CLAUDE.md` (standing rules), `docs/SESSION-NOTES.md`
(history).

## Getting the project on your computer (once)
```bash
git clone https://github.com/nexoraconsulting001-art/Plant_Tech.git
```
```bash
cd Plant_Tech
```
```bash
git checkout prod-ready
```
```bash
git pull
```
Then start Claude Code in that folder (`claude`), or move this exact chat with
`claude --teleport session_01SgktwHE578PtCKToFyMqKV` (same claude.ai account, clean folder).

## Message for the new chat
> I'm the owner of Hara Hisaab (हरा हिसाब), a nursery shop billing app (Expo app + FastAPI/MongoDB server on an
> Oracle VM). I'm not a developer: explain in plain language, give step-by-step commands with their purpose, and
> plan first before big changes. Read `docs/HANDOFF.md`, then `CLAUDE.md` and follow its standing rules exactly
> (no app builds or app updates without my go after a browser test; commit or push only when I ask; never push
> `main` unless I ask for a production release; no secrets in the repo; no data deletes; Hindi for every new text).
> Work on the `prod-ready` branch. Tell me in 5 lines where things stand and what you need from me.

## Where things stand (5 Dec 2026, 22:20 IST)
- **QA (staging) server:** has production feedback round 2: decimals everywhere, "Add new item" on Check the
  order, credit (udhaar) with the customer ledger, quotes, WhatsApp Business setting. Deployed and green.
- **QA app:** new build 1.2.0 (versionCode 6), APK
  https://expo.dev/artifacts/eas/xzE_YfvSghzjafJhPxkWQ3uI9f4Er-bSNFbMD4a00TM.apk (Expo keeps it for a limited time).
- **Production:** server and app still on round 1 (`main` aecbef5, app build 5). Nothing of round 2 there yet.
- **Branches:** `prod-ready` 1bac2bd (code a69f505 + hand-over docs), `staging` a69f505, `main` aecbef5.

## What the owner does next
1. Install the QA APK and test on the phone (list in `docs/HANDOFF.md`, section 3): decimals, Add new item, credit
   (part payment, Credit, Add payment, opening balance, Who owes money), quotes (Share quote, Create order, Open
   quotes), More > WhatsApp app with WhatsApp Business.
2. Tell the new chat what to fix, or "go for production" (then: push to `main`, approve the deploy in GitHub,
   production app build `prod-apk` with approval; never 18:00-21:30 IST).
3. Done (owner confirmed 5 Dec 2026): the QA -> production data copy on the VM and the production demo-shop daily
   refresh line (both in `docs/HANDOFF.md`, section 4).

## Good to know for the new chat
- Long chat history was summarised: the details live in the repo docs above, not in the new chat's memory.
- Earlier asks still open: discuss a web app (no code changes before discussing), iOS later (Apple account, D17).
- The owner's VM login (Windows PowerShell):
  `ssh -i "$env:USERPROFILE\.ssh\oracle-svc-agent.key" ubuntu@140.238.251.141` (Claude never has SSH).
