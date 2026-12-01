import express from 'express';
import { asyncHandler, badRequest, conflict, notFound, unauthorized, forbidden, vEmail, vPassword, vString, vEnum } from '../http.js';
import { hashPassword, randomToken, sha256, verifyPassword } from '../security.js';
import { config } from '../config.js';
import { clearSessionCookie, rateLimit, requireAuth, requireRole, setSessionCookie } from '../middleware.js';

export function createAuthRouter({ store }) {
  const router = express.Router();

  const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 12, scope: 'auth' });

  async function startSession(req, res, admin) {
    const token = randomToken(32);
    const expiresAt = new Date(Date.now() + config.session.ttlMs).toISOString();
    await store.createSession({
      tokenHash: sha256(token),
      adminId: admin.id,
      ip: req.ip,
      userAgent: String(req.headers['user-agent'] || '').slice(0, 250),
      expiresAt,
    });
    setSessionCookie(req, res, token);
    await store.updateAdmin(admin.id, { lastLoginAt: new Date().toISOString() });
    return token;
  }

  router.get('/me', asyncHandler(async (req, res) => {
    const total = await store.countAdmins();
    res.json({
      admin: req.admin || null,
      setupRequired: total === 0,
      app: {
        name: 'ABUMUSA AI',
        version: config.version,
        storage: store.kind,
        environment: config.nodeEnv,
      },
    });
  }));

  // First-run bootstrap: only allowed while no administrator exists.
  router.post('/setup', authLimiter, asyncHandler(async (req, res) => {
    if ((await store.countAdmins()) > 0) throw conflict('An administrator account already exists. Please sign in.');
    const name = vString(req.body?.name, 'Name', { min: 2, max: 80 });
    const email = vEmail(req.body?.email);
    const password = vPassword(req.body?.password);
    const admin = await store.createAdmin({
      name,
      email,
      passwordHash: await hashPassword(password),
      role: 'owner',
    });
    await startSession(req, res, admin);
    await store.logActivity({
      actor: admin.email,
      actorId: admin.id,
      action: 'admin.bootstrap',
      entity: `admin:${admin.id}`,
      detail: 'Initial owner account created',
      ip: req.ip,
    });
    res.status(201).json({ admin: { id: admin.id, email: admin.email, name: admin.name, role: admin.role } });
  }));

  router.post('/login', authLimiter, asyncHandler(async (req, res) => {
    const email = vEmail(req.body?.email);
    const password = vString(req.body?.password, 'Password', { min: 1, max: 200 });
    const admin = await store.findAdminByEmail(email);
    const valid = admin ? await verifyPassword(password, admin.passwordHash) : false;
    if (!valid) {
      await store.logActivity({
        actor: email,
        action: 'admin.login_failed',
        entity: 'admin',
        detail: 'Invalid credentials',
        ip: req.ip,
        level: 'warn',
      });
      throw unauthorized('Invalid email or password');
    }
    await startSession(req, res, admin);
    await store.logActivity({
      actor: admin.email,
      actorId: admin.id,
      action: 'admin.login',
      entity: `admin:${admin.id}`,
      detail: 'Signed in',
      ip: req.ip,
    });
    res.json({ admin: { id: admin.id, email: admin.email, name: admin.name, role: admin.role } });
  }));

  router.post('/logout', asyncHandler(async (req, res) => {
    if (req.sessionToken) await store.deleteSession(sha256(req.sessionToken));
    clearSessionCookie(req, res);
    if (req.admin) {
      await store.logActivity({ actor: req.admin.email, actorId: req.admin.id, action: 'admin.logout', entity: 'admin', detail: 'Signed out', ip: req.ip });
    }
    res.json({ ok: true });
  }));

  router.post('/password', requireAuth, asyncHandler(async (req, res) => {
    const current = vString(req.body?.currentPassword, 'Current password', { min: 1, max: 200 });
    const next = vPassword(req.body?.newPassword, 'New password');
    const admin = await store.findAdminById(req.admin.id);
    if (!admin || !(await verifyPassword(current, admin.passwordHash))) throw badRequest('Current password is incorrect');
    await store.updateAdmin(admin.id, { passwordHash: await hashPassword(next) });
    await store.deleteSessionsForAdmin(admin.id);
    clearSessionCookie(req, res);
    await store.logActivity({
      actor: admin.email,
      actorId: admin.id,
      action: 'admin.password_changed',
      entity: `admin:${admin.id}`,
      detail: 'Password updated; other sessions revoked',
      ip: req.ip,
    });
    res.json({ ok: true, message: 'Password updated. Please sign in again.' });
  }));

  router.get('/admins', requireAuth, requireRole('owner'), asyncHandler(async (_req, res) => {
    const admins = await store.listAdmins();
    res.json({ admins: admins.map(({ passwordHash, ...rest }) => rest) });
  }));

  router.post('/admins', requireAuth, requireRole('owner'), asyncHandler(async (req, res) => {
    const name = vString(req.body?.name, 'Name', { min: 2, max: 80 });
    const email = vEmail(req.body?.email);
    const password = vPassword(req.body?.password);
    const role = vEnum(req.body?.role, 'Role', ['admin', 'viewer'], 'admin');
    if (await store.findAdminByEmail(email)) throw conflict('An administrator with that email already exists');
    const admin = await store.createAdmin({ name, email, passwordHash: await hashPassword(password), role });
    await store.logActivity({
      actor: req.admin.email,
      actorId: req.admin.id,
      action: 'admin.created',
      entity: `admin:${admin.id}`,
      detail: `Created ${role} ${email}`,
      ip: req.ip,
    });
    res.status(201).json({ admin: { id: admin.id, email: admin.email, name: admin.name, role: admin.role } });
  }));

  router.delete('/admins/:id', requireAuth, requireRole('owner'), asyncHandler(async (req, res) => {
    const target = await store.findAdminById(req.params.id);
    if (!target) throw notFound('Administrator not found');
    if (target.id === req.admin.id) throw badRequest('You cannot remove your own account');
    const admins = await store.listAdmins();
    if (admins.filter((entry) => entry.role === 'owner').length <= 1 && target.role === 'owner') {
      throw forbidden('At least one owner account must remain');
    }
    await store.deleteSessionsForAdmin(target.id);
    await store.deleteAdmin(target.id);
    await store.logActivity({
      actor: req.admin.email,
      actorId: req.admin.id,
      action: 'admin.deleted',
      entity: `admin:${target.id}`,
      detail: `Removed ${target.email}`,
      ip: req.ip,
      level: 'warn',
    });
    res.json({ ok: true });
  }));

  return router;
}
