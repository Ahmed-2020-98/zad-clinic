# 0009. WhatsApp patient messages through Wawp

Date: 2026-12-09 · Status: accepted

## Context
Patient messages (M-13) were built behind a channel switch and only written to the log until a provider was chosen. The official WhatsApp Cloud API needs a verified Meta Business account and a Meta-approved template for every message kind, and it never sends the text the admin edits in the dashboard.

## Decision
Send through [Wawp](https://api.wawp.net/en/docs) (`MESSAGING_CHANNEL=wawp`). The center's number is linked by QR code, and each message goes out as its rendered Arabic text through `POST /v2/send/text` (`app/Messaging/Channels/WawpChannel.php`).
- **Rate limit.** Each scheduler run sends at most `WAWP_PER_MINUTE` messages. Set it to match the number's policy in Wawp: Strict (1/min, 50/day) for the first week, then Standard (3/min, 300/day). A 429 puts the message back in the queue and does not count as a failed attempt.
- **Health check.** The System health screen shows whether the number is still linked (`/v2/session/info`).

## Consequences
- The edited texts are what patients receive, with no template approval.
- The flat monthly plan is cheap. The free plan (120 messages a month) is too small for about 100 messages a day.
- **Wawp is unofficial**: it drives WhatsApp the way WhatsApp Web does, and the number can be banned. Mitigations:
  - use a dedicated center number, not a doctor's personal one;
  - start on the Strict policy;
  - send only transactional messages;
  - keep the patient opt-out;
  - watch failures and the session on the System health screen.
- The Cloud API channel (`whatsapp`) stays in the code as the fallback.
- Not done yet: delivered and read receipts (the `message.ack` webhook), patient replies, and sending PDFs.
