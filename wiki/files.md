---
title: Private file delivery
type: capability
status: draft
sources:
  - siteyeti-dashboard/functions/file-api.js
  - siteyeti-dashboard/functions/file-service.js
  - siteyeti-dashboard/functions/build-files.mjs
last_reviewed: 2026-12-30
---

# Private file delivery

## Purpose

The team shares a file with one client for 24 hours. After expiry the client can request another copy.

## Business rules

1. **R1**. Designated team members use verified Google accounts to upload, withdraw and download. Clients need an active matching profile and either a verified matching Google address or their linked password account. Clients can download and request copies for their own account.
2. **R2**. Each file must contain 1 to 25,000,000 bytes. Use a filename up to 180 characters without path separators or hidden text direction controls. Accepted formats include PNG, JPEG, GIF, WebP, AVIF, SVG, ICO, PDF, ZIP, AI, EPS, PSD, TIFF, MP4, MOV, Word, Excel, PowerPoint, TXT and CSV. Package other formats in ZIP.
3. **R3**. Everyone shares the monthly allowance. Uploads stop at 600 files or 2,000,000,000 bytes. Downloads stop at 3,000 transfers or 750,000,000 bytes. Both limits apply for each direction. The month changes at midnight UTC. A failed transfer can consume reserved allowance.
4. **R4**. Downloads require a shared, unexpired copy. Access is checked again before delivery. At exactly 24 hours the client can request a replacement. Repeated requests count as one outstanding request.
5. **R5**. Only a requested copy can be replaced. The first completed replacement closes the request and starts a fresh 24 hours. Withdrawal closes any request and ends access. Replaced and withdrawn copies cannot be downloaded or requested again.
6. **R6**. A team member can share a fresh delivery with an existing profile even if the client is inactive. Client access requires activation. Other clients cannot use the shared link.

## Connections

[Service availability](availability.md) · [Client portal email](email.md)
