import { entryFile } from '@calidad/shared'
import { prisma } from '../src/lib/db'

async function main() {
  const email = process.env.DEV_USER_EMAIL ?? 'dev@localhost'
  const name = process.env.DEV_USER_NAME ?? 'Local developer'
  const user = await prisma.user.upsert({
    where: { email },
    update: { name },
    create: { email, name },
  })

  const existing = await prisma.project.findFirst({ where: { ownerId: user.id } })
  if (existing) return

  const starter = entryFile('javascript')
  await prisma.project.create({
    data: {
      name: 'Hello Calidad',
      ownerId: user.id,
      language: 'javascript',
      entryPath: starter.name,
      members: { create: { userId: user.id, role: 'OWNER' } },
      files: {
        create: [
          { path: starter.name, name: starter.name, type: 'FILE', content: starter.content },
          { path: 'src', name: 'src', type: 'FOLDER', content: '' },
          {
            path: 'src/notes.md',
            name: 'notes.md',
            type: 'FILE',
            content: '# Notes\n\nFiles in this project are saved to PostgreSQL.\n',
          },
        ],
      },
    },
  })
}

main()
  .then(async () => {
    await prisma.$disconnect()
  })
  .catch(async (error: unknown) => {
    console.error(error)
    await prisma.$disconnect()
    process.exit(1)
  })
