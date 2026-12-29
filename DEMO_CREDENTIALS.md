# Demo Login Credentials

These are mock-only credentials for local frontend testing. They are defined in
`frontend/src/data/mockAccounts.js` and work when `VITE_USE_BACKEND=false`.
They are not production credentials.

| Name | Role | Login identifiers | Password |
|---|---|---|---|
| Asha | Coordinator | `coordinator@test.com`, `coordinator` | `admin123` |
| Ravi K. | Responder | `ravi@test.com`, `responder1@test.com`, `resp001`, `RESP-001` | `responder123` |
| Meena S. | Responder | `meena@test.com`, `responder2@test.com`, `resp002`, `RESP-002` | `responder123` |
| Kiran P. | Responder | `suresh@test.com`, `responder3@test.com`, `resp003`, `RESP-003` | `responder123` |
| Elena R. | Responder | `anita@test.com`, `responder4@test.com`, `resp004`, `RESP-004` | `responder123` |

Only five mock accounts are currently configured. Backend users are not included;
their passwords are not recoverable from the stored password hashes.
