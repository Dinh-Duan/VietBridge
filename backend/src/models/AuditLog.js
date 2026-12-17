import mongoose from 'mongoose';

const auditLogSchema = new mongoose.Schema(
  {
    action: { type: String, required: true, index: true },
    severity: { type: String, enum: ['info', 'warn', 'critical'], default: 'info', index: true },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    actorEmail: { type: String, default: 'anonymous' },
    actorRole: { type: String, default: 'guest' },
    ip: { type: String, default: '127.0.0.1' },
    country: { type: String, default: 'VN' },
    resource: { type: String, default: '' },
    details: { type: mongoose.Schema.Types.Mixed, default: {} }
  },
  { timestamps: true }
);

auditLogSchema.index({ createdAt: -1 });

export default mongoose.model('AuditLog', auditLogSchema);
