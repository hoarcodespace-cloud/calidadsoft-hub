import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as { calidadPrisma?: ReturnType<typeof createPrisma> }

const returnsFileRow = new Set([
  'findUnique',
  'findUniqueOrThrow',
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'create',
  'update',
  'upsert',
  'delete',
  'createManyAndReturn',
  'updateManyAndReturn',
])

function createPrisma() {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) throw new Error('DATABASE_URL is required.')
  // documentState is BYTEA. This driver adapter cannot return that value once a snapshot exists.
  // The collaboration server reads and writes it with node-postgres instead.
  return new PrismaClient({ adapter: new PrismaPg(connectionString) }).$extends({
    query: {
      projectFile: {
        $allOperations({ operation, args, query }) {
          if (!returnsFileRow.has(operation)) return query(args)
          return query({ ...args, omit: { documentState: true } })
        },
      },
    },
  })
}

export const prisma = globalForPrisma.calidadPrisma ?? createPrisma()

if (process.env.NODE_ENV !== 'production') globalForPrisma.calidadPrisma = prisma
