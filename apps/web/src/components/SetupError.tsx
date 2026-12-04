export function SetupError({ detail }: { detail: string }) {
  return (
    <main className="mx-auto flex min-h-full max-w-xl flex-col justify-center px-6 py-16">
      <p className="text-sm text-[#8a8a8a]">Calidad</p>
      <h1 className="mt-2 text-2xl font-semibold text-white">The database is not ready</h1>
      <p className="mt-3 text-sm leading-6 text-[#cccccc]">
        Projects are stored in PostgreSQL. Start the database, apply the migration, then reload this page.
      </p>
      <pre className="mt-5 overflow-auto rounded bg-[#252526] p-4 text-sm text-[#d4d4d4]">{`cd apps/web
docker compose up -d
npx prisma migrate deploy
npx prisma db seed
npm run dev`}</pre>
      <p className="mt-4 text-sm text-[#f14c4c]">{detail}</p>
    </main>
  )
}
