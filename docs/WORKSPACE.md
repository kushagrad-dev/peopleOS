# Using PeopleOS

Open [PeopleOS on this computer](https://localhost:8443). The Docker release uses a local self-signed certificate. Follow the [deployment guide](DEPLOYMENT.md#local-https-release) to verify it. Use synthetic details throughout evaluation. Anyone with access to the local [Mailpit inbox](http://127.0.0.1:8025) can read test invitations and reset links.

## Workspace owner

1. Choose **New company? Create a workspace**. Save the company ID alongside your login in a password manager. Use it to select the correct company at sign-in. Use a unique passphrase of at least 12 characters within the 72 UTF-8 byte limit. Common patterns are rejected.
2. Open **Settings** and enroll an authenticator. Store recovery codes separately. Before requiring MFA, confirm privileged users can enroll and recover access. The workspace policy covers owners, administrators and HR managers.
3. Use the administrator dashboard to check activity and outstanding work. Invite staff with the least access required. Confirm their company and role before sharing the invitation. Link each account to the correct employee profile. A login alone does not provide attendance and leave history.
4. Review the audit history after role or policy changes. Test offboarding with a sample profile and verify login suspension. Review access before reactivation.

## HR and managers

- Create employee profiles, check reporting relationships and assign work calendars in **Time**. Set leave allowances before enabling recurring credits. See [calendar and credit rules](LAUNCH.md#local-acceptance-checks).
- Attach static employee PDFs up to 768 KiB and 100 pages. If verification is unavailable, wait for scanner recovery and upload again. Policy imports are separate. Correct extracted English text against the source before publishing.
- Review leave dates and balances before deciding requests. Verify decision notices in the test inbox. Payroll figures are previews. Do not use them for payouts or statutory filings.

## Employees

Link your profile under **Settings** or ask HR to correct the assignment. Check attendance, submit leave and follow the decision in notifications. Enable email reminders if desired. Scheduled reminders can take around 30 minutes to begin.

After roughly 27 minutes of inactivity the app offers to extend your session. Save your work before leaving. The API enforces a 30-minute idle limit. Sign in again after expiration. Use logout on shared devices. If repeated failed attempts delay sign-in, wait before retrying or use password recovery.

## Local demo

A company link can prefill the identifier using the query parameter `?company=<company-uuid>`. Keep email, passwords and recovery codes out of links. Use the password visibility button in private to check pasted text. Leading and trailing spaces trigger a warning and are preserved.

To prepare a separate sample company on the local release, register **PeopleOS Demo** with **demo@peopleos.test** and your own unique password. Use Python 3 to run `python3 ops/demo.py COMPANY_UUID` from the checkout. Enter the password at the prompt. This command uses the local certificate and HTTPS API. It creates ten fictional profiles, four departments, sample INR salaries for the current month and three policies. It skips existing sample records on repeat runs. Use only in a dedicated demo workspace without MFA. The script does not approve payroll or send invitations.

In Overview try the Job titles and Employment status breakdowns. Ask the assistant about remote work to see a cited offline answer. Open the current payroll preview to see sample amounts. A salary or roster change affecting a draft requires a refresh and review before approval.
