# Official WhatsApp connection

Status: implementation is local, not deployed. No WhatsApp account is connected or verified. The owner confirmed no existing official connection. No credentials were copied and no paid services were enabled.

## Supported options

Meta Cloud API requires an authorized Meta app/business account and server-side access to its phone number asset. Existing Business app numbers can use coexistence through an eligible Solution Partner or Tech Provider and Embedded Signup. The owner completes Meta's actual consent and verification flow; do not manufacture a QR, use WhatsApp Web as an API, or move/delete the existing app account. Current Meta documentation describes code-based verification; a QR is only usable if offered by the official supported flow. No signup flow is implemented here because no authorized app/provider configuration exists yet.

Coexistence does not synchronize existing group chats. Existing mobile groups cannot be imported, selected as real API recipients, or scheduled for delivery through this connection. The separate Groups API requires an Official Business Account, supports invite-based API groups with up to 8 participants, and excludes coexistence numbers. It is not an import mechanism for existing mobile groups.

Cloud API messages may incur charges. No upgrade or paid subscription is needed for these local changes; do not promise free automated marketing delivery.

## Read-only account check

Configure WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID and a currently supported WHATSAPP_GRAPH_VERSION privately on this project's server only. Never paste tokens into the dashboard or chat. The authenticated, same-origin POST /api/whatsapp-status performs only GET /{phone-number-id}?fields=id,platform_type,is_on_biz_app against graph.facebook.com, with a timeout and no redirects. It rejects mismatched assets and malformed responses, suppresses provider error bodies, and returns no token, phone number or asset ID.

account_verified means this credential can currently read the configured Cloud API phone asset. It does not verify webhook delivery, onboarding completion, recipient permissions, templates, billing, message delivery or Groups API eligibility. No result enables sending. Recheck when needed; no persistent connection claim is stored.

## Schedule drafts and rollout

Apply db/007_group_schedule_drafts.sql before deploying the updated dashboard. Each manually named directory entry can have its own daily Cairo time and pause preference. These are planning drafts, not imported groups or executable delivery jobs. Existing provider IDs, permissions and enabled flags cannot be set by this change. campaign_settings.delivery_enabled remains constrained to false and no message transport exists.

Offer generation, source identity and daily preparation code are unchanged. Run npm test before deployment. Actual acceptance remains pending an owner-authorized Meta/provider setup and successful live read-only account check. Sending must remain disabled until supported recipients, recorded permission, provider requirements, pricing and a separately reviewed delivery path are satisfied.

Sources checked 2026-11-28:
- https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users
- https://developers.facebook.com/documentation/business-messaging/whatsapp/groups
