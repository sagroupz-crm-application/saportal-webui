# SA Portal Web UI (Next.js)

Role-gated web admin for the SA Portal platform. Talks to the API gateway
(default `http://localhost:8080`).

## Run

```bash
npm install
cp .env.example .env.local
npm run dev   # http://localhost:3000
```

Seeded login (demo tenant): `admin@saportal.local` / `ChangeMe123!`

## Structure

- `app/page.tsx` — login
- `app/dashboard/page.tsx` — personal dashboard (starter)
- `lib/api.ts` — gateway client with JWT handling

Next steps: role-gated layouts for the 5 roles, visit/claims approval
queues, project stage kanban, user management, reports & exports.
