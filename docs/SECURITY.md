# Local security and release evidence

Assessment on 1 January 2027 covered defensive controls, automated checks and synthetic workflows. Keep real employee data out of the evaluation environment. This evidence does not establish legal compliance or production capacity.

## Verification

| Area | Local result | Limit |
| --- | --- | --- |
| Backend | 105 unit tests across 17 suites passed. Line coverage was 40.07%. Database integration, build, lint and migration checks passed. | Unit coverage excludes browser and integration exercises. The 40% floor detects regressions and leaves important paths uncovered. |
| Identity and workflows | Tested administrator MFA enrollment and policy, stale sessions, leave decisions, reminder mail, cursor pagination, stale payroll rejection and authorized payslip PDF rendering. | Delivery was to a local inbox. Test recovery and sender reputation with the chosen provider. |
| Traffic | 600 synthetic overview requests at concurrency five measured 39 ms p95 in one local integration run. | This single route and dataset cannot predict hosted latency. |
| Browser | Phase 23 passed Chrome, Firefox and WebKit workflows. The latest local changes were rechecked in Chrome. Chrome simulated the idle warning and extension. The deployed app passed navigation at 1366 and 375 pixels and automated desktop accessibility checks on nine pages. | Physical devices, keyboard and screen-reader acceptance still need review. |
| Supply chain | npm gates passed. Trivy reported zero fixable high or critical package findings in the candidate API and web images. | This excludes unfixed issues, other images and lower severities. Tracked source checks use patterns and exclude Git history. |
| Recovery | Local encrypted restore and service checks passed with 24 migrations. The prior and candidate web bundles were served in isolation and the original index digest was restored. | The latest drill restored two workspaces and ten synthetic profiles. Test larger volumes before rollout. Hosted application rollback and disaster recovery remain untested. |

## Operating boundaries

- Configure a maintained offline SHA-256 password digest list through PASSWORD_DIGEST_FILE and a private read-only mount if required. The default policy blocks common patterns only. Never transmit password entries to a lookup service.
- Employee record notes and PDF content use authenticated encryption. Other profile fields still require storage controls. To rotate, prepend a new distinct key to comma-separated RECORD_KEYS, retain old keys and redeploy. Take and verify a backup first. Run the following local dry run with a real workspace UUID substituted.

  ```sh
  docker exec peopleos-release-api-1 node dist/rotate-records.js "${TENANT_ID:?Set TENANT_ID to the workspace UUID}"
  ```

  Append --apply only after reviewing scope and recovery readiness. Repeat the dry run and check readability. Keep historical keys for the lifetime of associated backups.
- RECORD_RETENTION_DAYS defaults to zero. A positive setting permits explicit owner redaction of eligible expired records. Redaction is irreversible and covers only those records. Define broader erasure and backup expiry procedures before use.
- Scanner verification is required for employee file access. Failed uploads are discarded. Monitor signature freshness. Local audit checkpoints use a keyed digest. Move evidence to independent protected storage for production. The latest local checkpoint verified 28 audit entries.
- Leave decision mail uses a PostgreSQL queue with up to five attempts. Monitor failures and reconcile provider delivery. Keep HR responses private and restrict long-lived caching to versioned assets.

Re-run the [launch checks](LAUNCH.md) for every release. Review [incident response](RECOVERY.md) and [hosted controls](HOSTING.md) before any public rollout.
