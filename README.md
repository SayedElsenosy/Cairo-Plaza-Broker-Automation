# Cairo Plaza Broker Automation

Independent Arabic campaign preparation with an OAuth-protected Vercel dashboard and an optional local Baileys sender. Offer calculations and PDF validation use the existing shared pipeline. Demo data is synthetic; never publish it.

See [Arabic setup and limitations](sender/README.ar.md). Apply migration 008 after 001–007 before deploying the new sender dashboard. Automatic publication and manual test sending default to off; both require explicit dashboard switches and per-group permission.

Run `npm test` from this directory. For the sender, install with `npm ci --ignore-scripts --prefix sender` and run `npm test --prefix sender`. Keep this entire project on the sender machine because it imports the shared `src` pipeline. No incoming HTTP service is started by sender.

This delivery has passed local tests only. Live WhatsApp pairing, source-token provisioning, Neon production migration, deployment of these new changes, and actual message receipt have not been performed. Never interpret a passed mock test as a connected account.
