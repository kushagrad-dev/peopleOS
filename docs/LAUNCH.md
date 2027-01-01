# PeopleOS release handoff

The release at [localhost](https://localhost:8443) is for synthetic records. The local operator has access to the database, backup keys and [test inbox](http://127.0.0.1:8025). Do not expose these ports or share the demo credentials publicly.

## Choices that need an owner

| Decision | Evidence needed before launch |
| --- | --- |
| Hosting and data location | Select a host, region, domain, incident contact and recovery targets. Provision private database networking, managed secrets, trusted HTTPS, off-site backup storage and an alert destination. Verify rollback and restore on a separate host. |
| Employee data | Approve retention, deletion and export rules, test account recovery, review administrators and verify ClamAV update policy and quarantine handling. Review already exited profiles individually. The upgrade does not change existing logins retroactively. |
| Payroll | Choose supported jurisdictions and obtain reviewed payroll scenarios. Keep approval snapshots immutable. Post-approval corrections, statutory rules, final settlements and payment processing need separate implementation and validation. |
| Email | Provide a verified sending domain and mail service. Test delivery, opt-out, bounce handling and invitation retries. Local messages including reset codes remain readable in Mailpit. |
| Billing | Approve pricing, invoice and refund policies. Validate test checkout and signed subscription events with provider credentials before implementing live charges. |
| AI | Enable only after choosing a provider, usage limits and permitted data. Evaluate answer quality, privacy and cost using approved examples. |
| Release approval | Review terms, privacy notice and access policies. Run hosted CI, independent security review, sustained load testing, screen-reader and real-device checks, then a limited pilot. |

## Local acceptance checks

1. Run `./ops/local-stack.sh` and `npm run security:check -- --local`. Run `./ops/restore-drill.sh` to verify the newest encrypted snapshot. The deployment guide covers storage and keys.
2. Use synthetic accounts to test each role. Exiting a linked employee cancels active sessions, reset tokens, reminders and future monthly credits. A workspace owner can reactivate an offboarded login. Prior administrative suspensions stay in place. Recheck roles and account ownership before reactivation.
3. In Time, publish a work calendar for a region and year. Open the employee under Monthly attendance to assign it. Missing years use the workspace calendar. Review existing leave separately because new calendars preserve previously charged days.
4. Configure an earned leave allowance, then set a monthly credit start and amount. A positive rule runs for the current UTC month from its start through December if the approving administrator is still authorized. Zero stops future credits. The job skips months already credited, never backfills missed months and does not transfer unused days automatically.
5. Enable email notices for a synthetic reviewer with unread leave messages. Check the local inbox after the next scheduled cycle. The workspace index and worker each refresh every 15 minutes, so first delivery can take about 30 minutes. An unsuccessful delivery releases the claim for a later attempt.
6. Import a synthetic English scan in the policy editor. Check the extracted text before publication. English recognition runs locally for pages without embedded text. Mixed text and image pages can omit image content. Employee attachments use a separate static PDF check, limited to 768 KB and 100 pages. ClamAV checks them during upload and download. Unverified uploads are discarded. Scanner availability and signature updates need operational monitoring.
