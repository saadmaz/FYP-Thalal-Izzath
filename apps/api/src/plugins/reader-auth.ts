import { hashReaderKey } from '@fyp/db';
import type { FastifyRequest } from 'fastify';
import { HttpError } from './errors';

/**
 * Readers authenticate with `Authorization: Bearer <reader key>`.
 * The key is random, so looking it up by its SHA-256 is safe and needs no per-reader id.
 */
export async function authenticateReader(request: FastifyRequest) {
  const header = request.headers.authorization ?? '';
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  if (!match?.[1]) {
    throw new HttpError(401, 'READER_AUTH_REQUIRED', 'Send the reader key as a Bearer token.');
  }
  const reader = await request.server.db.reader.findUnique({
    where: { apiKeyHash: hashReaderKey(match[1]) },
  });
  if (!reader || !reader.active) {
    throw new HttpError(401, 'READER_UNKNOWN', 'Unknown or inactive reader.');
  }
  request.reader = {
    id: reader.id,
    orgId: reader.orgId,
    siteId: reader.siteId,
    locationId: reader.locationId,
    name: reader.name,
  };
}
