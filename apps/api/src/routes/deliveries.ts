import type { FastifyPluginAsync } from 'fastify'
import type pg from 'pg'

export const deliveriesRoutes: FastifyPluginAsync<{ db: pg.Pool }> = async () => {}
