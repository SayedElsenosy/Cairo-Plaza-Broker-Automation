# Cairo Plaza Broker Automation

Independent daily Arabic campaign preparation for Cairo Plaza. No live messaging or production integration is enabled.

Run `npm test` with Node 22+. Demo data is synthetic and must never be published.

## Integration
The existing Offer Generator's inventory and PDF endpoints currently require interactive authentication. A separate scoped server-to-server contract must be implemented and tested before deployment. The source must normalize live Sheet1 units, approved payment schedules, and revision identifiers. The PDF response must independently attest the exact rendered snapshot. Revalidate inventory before publication. Never store PDF files permanently or commit credentials.

Campaigns should use Africa/Cairo dates, one per day, and approved group permissions. No automatic WhatsApp delivery is enabled; QR linking does not establish supported group API access.
