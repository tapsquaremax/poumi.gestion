
import { config } from 'dotenv'
import { createAuth } from './src/lib/auth'

config({ path: '.dev.vars' })

const runtime = globalThis as typeof globalThis & {
  process: {
    env: Record<string, string | undefined>
  }
}

const env = runtime.process.env

if (
  !env.DATABASE_URL ||
  !env.BETTER_AUTH_SECRET ||
  !env.BETTER_AUTH_URL
) {
  throw new Error('Faltan variables de entorno para Better Auth')
}

export const auth = createAuth({
  DATABASE_URL: env.DATABASE_URL,
  BETTER_AUTH_SECRET: env.BETTER_AUTH_SECRET,
  BETTER_AUTH_URL: env.BETTER_AUTH_URL,
})
