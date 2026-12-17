import AuditLog from '../models/AuditLog.js';
import { emitRealtime } from './realtimeService.js';

export async function recordAudit({
  action,
  severity = 'info',
  actor = null,
  ip = '127.0.0.1',
  country = 'VN',
  resource = '',
  details = {}
}) {
  const doc = await AuditLog.create({
    action,
    severity,
    actorId: actor?._id || actor?.id || null,
    actorEmail: actor?.email || 'anonymous',
    actorRole: actor?.role || 'guest',
    ip,
    country,
    resource,
    details
  });

  emitRealtime('security:audit', {
    _id: doc._id,
    action: doc.action,
    severity: doc.severity,
    actorEmail: doc.actorEmail,
    actorRole: doc.actorRole,
    ip: doc.ip,
    country: doc.country,
    resource: doc.resource,
    details: doc.details,
    createdAt: doc.createdAt
  });

  return doc;
}
