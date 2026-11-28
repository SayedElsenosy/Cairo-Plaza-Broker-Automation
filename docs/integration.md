# Production integration checklist
- Existing endpoints: GET /api/inventory?projectId=... and POST /api/offers with projectId, unitCode, unitFloor, planIds. Both require currentUser(); neither currently supports unattended service authentication or a rendered-snapshot response digest.
- Add isolated scoped read-only service endpoints to the source app, not a bypass of existing user routes. Use a dedicated authorized Google OAuth identity with refresh capability and access to the private Sheet1. Never publish the sheet.
- Map actual source unit fields and calculate schedules using the same source payment calculator and PDF render inputs. Include floor and code as the composite identity. Map outdoor pricing explicitly. Resolve maintenance, zero down payment and schedule edge cases before production; current engine rejects unsupported cases.
- Source response must independently hash the exact canonical rendered snapshot; verifyOffer checks metadata and PDF magic bytes, not visual content.
- Persist daily campaign date (Africa/Cairo), selected unit, text and hash; unique daily key. Avoid permanently storing PDFs.
- Dashboard, database, scheduling, AI copy generation and publication transport are not implemented. Starter uses rotating template intros. Approved-group delivery must use a supported mechanism; do not send until permissions and support are established.
- Production acceptance requires real API integration tests, independent PDF content check, source data freshness, auth and no regression of existing app.
