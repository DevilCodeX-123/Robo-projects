import jwt from 'jsonwebtoken';
import { dataService } from '../services/dataService.js';

const getJwtSecret = () => {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim()) {
    return process.env.JWT_SECRET;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET environment variable must be set in production');
  }
  return 'robotics_club_dev_only_jwt_secret';
};

export const generateToken = (userId, role) => {
  return jwt.sign({ id: String(userId), role }, getJwtSecret(), { expiresIn: '7d' });
};

const attachUser = (req, user) => {
  req.user = { ...(typeof user.toObject === 'function' ? user.toObject() : user), role: String(user.role || 'MEMBER').toUpperCase() };
  // Keep a stable string id regardless of storage engine (Mongo ObjectId vs local string id)
  req.user._id = String(user._id || user.id);
};

export const protect = async (req, res, next) => {
  try {
    let token = null;

    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      token = req.headers.authorization.split(' ')[1];
    }

    // Fast demo role-switch header support (opt-in only via ENABLE_DEMO_AUTH=true; refused at startup in production)
    const demoAuthEnabled = process.env.ENABLE_DEMO_AUTH === 'true';
    const demoUserId = demoAuthEnabled ? req.headers['x-demo-user-id'] : null;
    if (demoUserId) {
      const demoUser = await dataService.findUserById(String(demoUserId));
      if (demoUser) {
        if (demoUser.status === 'SUSPENDED') {
          return res.status(403).json({ success: false, message: 'Your account has been suspended by an administrator' });
        }
        attachUser(req, demoUser);
        return next();
      }
    }

    if (!token) {
      return res.status(401).json({ success: false, message: 'Not authorized, no token provided' });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, getJwtSecret());
    } catch {
      return res.status(401).json({ success: false, message: 'Invalid or expired token' });
    }

    const user = await dataService.findUserById(decoded.id);
    if (!user) {
      return res.status(401).json({ success: false, message: 'User belonging to token no longer exists' });
    }
    if (user.status === 'SUSPENDED') {
      return res.status(403).json({ success: false, message: 'Your account has been suspended by an administrator' });
    }

    attachUser(req, user);
    next();
  } catch (error) {
    console.error('Auth middleware error:', error.message);
    return res.status(500).json({ success: false, message: 'Authentication service error' });
  }
};

export const authorize = (...roles) => {
  const allowedRoles = roles.map((r) => String(r).toUpperCase());
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }
    const userRole = String(req.user.role || '').toUpperCase();
    if (!allowedRoles.includes(userRole)) {
      return res.status(403).json({
        success: false,
        message: `Forbidden: Role '${userRole || req.user.role}' is not authorized to perform this action. Required: [${allowedRoles.join(', ')}]`
      });
    }
    next();
  };
};
