
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from '@better-auth/drizzle-adapter'
import { neon } from '@neondatabase/serverless'
import { drizzle } from 'drizzle-orm/neon-http'
import { username } from 'better-auth/plugins'

import * as schema from '../db/auth-schema'

export type AuthEnv = {
  DATABASE_URL: string
  BETTER_AUTH_SECRET: string
  BETTER_AUTH_URL: string
}

export function createAuth(env: AuthEnv) {
  const sql = neon(env.DATABASE_URL)

  const db = drizzle(sql, {
    schema,
  })

  return betterAuth({
    appName: 'POUMI Gestión',

    baseURL: env.BETTER_AUTH_URL,

    secret: env.BETTER_AUTH_SECRET,

    database: drizzleAdapter(db, {
      provider: 'pg',
      schema,
    }),

    trustedOrigins: [
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      'http://localhost:5174',
      'http://127.0.0.1:5174',
    ],

    emailAndPassword: {
      enabled: true,
    },

    plugins: [
      username({
        minUsernameLength: 3,
        maxUsernameLength: 30,
        immutableUsername: true,
      }),
    ],
  })
}
