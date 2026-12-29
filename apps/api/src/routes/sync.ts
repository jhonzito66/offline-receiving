import type { FastifyPluginAsync } from 'fastify'
import type pg from 'pg'

export const syncRoutes: FastifyPluginAsync<{ db: pg.Pool }> = async () => {}
