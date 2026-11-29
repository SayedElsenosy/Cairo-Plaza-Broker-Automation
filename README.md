# Cairo Plaza Broker Automation

For external timing of the existing GitHub workflows, see [مشغّل Cloudflare المنفصل](scheduler/README.ar.md). This component has no WhatsApp session or database credentials; it uses a repository-scoped dispatch token only.

Cloud sender: [خطوات GitHub Actions والتكلفة والاختبار بدون إرسال](docs/github-sender.ar.md). New cloud execution defaults to dry-run and refuses private repositories to avoid spending private Actions minutes. No real delivery was tested.

Independent Arabic campaign preparation with an OAuth-protected Vercel dashboard and an optional local Baileys sender. Offer calculations and PDF validation use the existing shared pipeline. Demo data is synthetic; never publish it.

See [Arabic setup and limitations](sender/README.ar.md). Apply migration 008 after 001–007 before deploying the new sender dashboard. Automatic publication and manual test sending default to off; both require explicit dashboard switches and per-group permission.

Run `npm test` from this directory. For the sender, install with `npm ci --ignore-scripts --prefix sender` and run `npm test --prefix sender`. Keep this entire project on the sender machine because it imports the shared `src` pipeline. No incoming HTTP service is started by sender.

Deployment verified on 2026-11-28: migration 008 applied to the existing Neon production database, dashboard published to its existing Vercel project, scoped sender-token update deployed to the existing Offer Generator Worker, and the local sender is running with automatic and manual sending disabled. Live plans and inventory reads passed. QR generation was observed; WhatsApp account pairing and actual message delivery remain unverified until the owner scans the QR. Never interpret a generated QR as a connected account.
