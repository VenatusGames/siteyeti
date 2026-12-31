---
title: Private file delivery
type: capability
status: draft
sources:
  - siteyeti-dashboard/functions/file-api.js
  - siteyeti-dashboard/functions/file-service.js
  - siteyeti-dashboard/functions/build-files.mjs
last_reviewed: 2026-12-31
---

# Private file delivery

## Purpose

The team shares a file with one client for 24 hours. After expiry the client can request another copy.

## How it works

Staff upload a delivery. The client can retrieve it during the first day and request a new copy after that. Staff can also withdraw it.

## Business rules

| # | Rule |
| --- | --- |
| R1 | Designated team members use verified Google accounts to upload, withdraw and download. Clients need an active matching profile and either a verified matching Google address or their linked password account. Clients can download and request copies for their own account. |
| R2 | Each file must contain 1 to 25,000,000 bytes. Use a filename up to 180 characters without path separators or hidden text direction controls. Accepted formats include PNG, JPEG, GIF, WebP, AVIF, SVG, ICO, PDF, ZIP, AI, EPS, PSD, TIFF, MP4, MOV, DOC, DOCX, XLS, XLSX, PPT, PPTX, TXT and CSV. Package other formats in ZIP. |
| R3 | Everyone shares the monthly allowance. Uploads stop at 600 files or 2,000,000,000 bytes. Downloads stop at 3,000 transfers or 750,000,000 bytes. Both limits apply for each direction. The month changes at midnight UTC. A failed transfer can consume reserved allowance. |
| R4 | Downloads require a shared, unexpired copy. Access is checked again before delivery. At exactly 24 hours the client can request a replacement. Repeated requests count as one outstanding request. |
| R5 | Only a requested copy can be replaced. The first completed replacement closes the request and starts a fresh 24 hours. Withdrawal closes any request and ends access. Replaced and withdrawn copies cannot be downloaded or requested again. |
| R6 | A team member can share a fresh delivery with an existing profile even if the client is inactive. Client access requires activation. Other clients cannot use the shared link. |

## Acceptance scenarios

### S1 — Signed out (R1)
Given a visitor has a private delivery address
When they request the file without signing in
Then they receive no file.

### S2 — Staff delivery (R1)
Given a designated administrator uses verified Google access for an existing client
When they share a 1-byte PDF
Then the client receives a shared file.

### S3 — Client access (R1)
Given an active client uses the password account linked to their profile
When they download their own hour-old PDF
Then they receive the PDF.

### S4 — Client upload (R1)
Given an active client signs in with matching verified Google email
When they try to upload a logo
Then the upload is denied.

### S5 — Unverified staff (R1)
Given a designated staff address has no Google verification
When its user tries to withdraw a file
Then the file remains shared.

### S6 — Client withdrawal (R1)
Given Sam owns a shared file as a client
When Sam tries to withdraw it
Then it remains shared.

### S7 — Team download (R1)
Given a designated verified team member sees a shared file ten minutes old
When they download it
Then they receive the file.

### S8 — Google client (R1)
Given the verified Google address matches an active profile and its copy has expired
When the client requests another copy at 24 hours
Then one request opens.

### S9 — Maximum file (R2)
Given staff have the full monthly allowance
When they share a 25,000,000-byte ZIP with a 180-character name
Then the delivery is accepted.

### S10 — Oversized file (R2)
Given staff have a 25,000,001-byte PDF
When they share it
Then the file is refused.

### S11 — Empty attachment (R2)
Given staff select a zero-byte PDF
When they upload it
Then no delivery is created.

### S12 — Long filename (R2)
Given staff select a 181-character ZIP filename
When they submit the file
Then the name is refused.

### S13 — Unsupported format (R2)
Given a designer has a raw design.cad file
When they upload it directly
Then the portal asks for a ZIP.

### S14 — Upload quota reached (R3)
Given 599 uploads totaling 1,999,999,999 bytes have been reserved this month
When staff upload a one-byte text file
Then the 600th file uses the last available byte.

### S15 — Upload count exhausted (R3)
Given 600 small files were shared this month
When staff share one more byte for a different client
Then the shared upload allowance blocks delivery.

### S16 — Upload bytes exhausted (R3)
Given 100 uploads used 2,000,000,000 bytes
When staff share a one-byte file this month
Then the upload is blocked despite spare file slots.

### S17 — Last download (R3)
Given 2,999 transfers used 749,999,999 download bytes this month
When a client retrieves a one-byte copy
Then the download uses the final available transfer and byte.

### S18 — Download count exhausted (R3)
Given 3,000 small downloads have completed this month
When a client requests another download
Then the download is refused.

### S19 — Download bytes exhausted (R3)
Given 750,000,000 bytes have been downloaded in 100 transfers
When a client requests another byte this month
Then the download is refused.

### S20 — New month (R3)
Given the December allowance was exhausted and a shared file is one hour old
When the client downloads at midnight UTC on January 1
Then the transfer uses January’s allowance.

### S21 — Unavailable copy (R3)
Given one transfer remains and a shared file is missing from storage
When the client tries to download it
Then no copy arrives and the last transfer is consumed.

### S22 — Just before expiry (R4)
Given a shared copy is 23 hours and 59 minutes old
When the client asks for a replacement
Then no request opens while the copy is available.

### S23 — Expiry boundary (R4)
Given a shared file is exactly 24 hours old
When the client tries to download it
Then access is refused and the client can request a copy.

### S24 — Repeat request (R4)
Given an expired copy already has one pending request
When the client requests it again
Then one request remains with its original date.

### S25 — Mid-transfer withdrawal (R4)
Given staff withdraw a copy while it is being retrieved
When delivery reaches its final access check
Then the client receives no bytes.

### S26 — Replacement (R5)
Given a client has requested an expired file
When staff supply its replacement at noon
Then the original is replaced and the new copy expires at noon tomorrow.

### S27 — Second replacement (R5)
Given two staff members answer the same request and one has finished
When the other tries to complete delivery
Then the client keeps only the first replacement.

### S28 — Withdraw a request (R5)
Given an expired file awaits replacement
When staff withdraw the file
Then the request closes and the original cannot be requested again.

### S29 — Unrequested replacement (R5)
Given an expired file has no open request
When staff try to replace that delivery
Then the existing copy remains expired.

### S30 — Inactive profile (R6)
Given an existing client profile is inactive
When a verified team member uploads a PDF for it
Then the delivery is shared but the inactive client cannot retrieve it.

### S31 — Wrong account (R6)
Given Lee has a verified Google address belonging to another client
When Lee follows Sam’s download link
Then Lee receives no file.

### S32 — Staff request (R1)
Given a team member manages a client’s expired file
When they request a new copy on the client’s behalf
Then the request is denied.

### S33 — Direction controls (R2)
Given the team selects a PDF with a hidden right-to-left override in the name
When they upload the document
Then the portal rejects the filename.

### S34 — Path in name (R2)
Given a team member names a file reports/June.pdf
When they submit it
Then the delivery is refused.

### S35 — New upload month (R3)
Given 600 files used the December upload allowance
When staff submit a one-byte text file at midnight UTC on January 1
Then January accepts its first upload.

### S36 — Withdraw before expiry (R5)
Given a shared file is an hour old
When staff withdraw it
Then the client immediately loses download and request access.

### S37 — Just before cutoff (R4)
Given a file remains shared and the client is authorized
When the final delivery check occurs one millisecond before its 24-hour deadline
Then the file is released.

### S38 — Incomplete copy (R4)
Given a file advertised as 50 bytes contains 49 bytes
When the owner downloads it
Then the incomplete file is withheld.

## Connections

[Service availability](availability.md) · [Client portal email](email.md)
