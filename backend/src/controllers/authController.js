import bcrypt from 'bcryptjs';
import { dataService } from '../services/dataService.js';
import { generateToken } from '../middleware/authMiddleware.js';

const DEFAULT_PREFERENCES = {
  newRequestNotif: true,
  approvalNotif: true,
  rejectionNotif: true,
  pendingReminder: true,
  returnReminderDays: 2,
  smsAlerts: true
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Membership IDs must be unique (a collision would 500 on the Mongo unique index / duplicate in local mode)
export const uniqueMembershipId = async (requested) => {
  const users = await dataService.getUsers();
  const taken = new Set(users.map(u => String(u.membershipId)));
  const wanted = requested && String(requested).trim();
  if (wanted && !taken.has(wanted)) return wanted;
  for (let i = 0; i < 50; i++) {
    const id = `ROBO-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    if (!taken.has(id)) return id;
  }
  return `ROBO-${Date.now().toString(36).toUpperCase()}`;
};

const formatUserResponse = (user) => ({
  id: user._id || user.id,
  fullName: user.fullName,
  email: user.email,
  membershipId: user.membershipId,
  department: user.department,
  academicYear: user.academicYear,
  teamName: user.teamName,
  contactNumber: user.contactNumber || '',
  role: String(user.role || 'MEMBER').toUpperCase(),
  status: user.status,
  preferences: { ...DEFAULT_PREFERENCES, ...(user.preferences || {}) }
});

export const register = async (req, res) => {
  try {
    const { fullName, password, membershipId, department, academicYear, teamName, contactNumber } = req.body;
    const email = String(req.body.email || '').trim().toLowerCase();

    if (!fullName || !String(fullName).trim() || !email || !password) {
      return res.status(400).json({ success: false, message: 'Please provide full name, email and password' });
    }
    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ success: false, message: 'Please enter a valid email address' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ success: false, message: 'Password must be at least 6 characters' });
    }

    const existingUser = await dataService.findUserByEmail(email);
    if (existingUser) {
      return res.status(409).json({ success: false, message: 'An account with this email already exists' });
    }

    const passwordHash = await bcrypt.hash(String(password), 10);

    const generatedMemberId = await uniqueMembershipId(membershipId);

    // Public self-registration always assigns student MEMBER role (never ADMIN/SENIOR directly)
    const user = await dataService.createUser({
      fullName: String(fullName).trim(),
      email,
      passwordHash,
      membershipId: generatedMemberId,
      department: department || 'Robotics & Automation',
      academicYear: academicYear || '2nd Year',
      teamName: teamName || 'Robotics Core',
      contactNumber: contactNumber || '',
      role: 'MEMBER',
      status: 'ACTIVE'
    });

    const token = generateToken(user._id || user.id, user.role);

    await dataService.recordAuditLog({
      user: user._id || user.id,
      userName: user.fullName,
      userRole: user.role,
      action: 'USER_REGISTERED',
      entityType: 'USER',
      entityId: String(user._id || user.id),
      details: { email: user.email, membershipId: user.membershipId }
    });

    res.status(201).json({
      success: true,
      token,
      user: formatUserResponse(user)
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !String(email).trim() || !password || !String(password).trim()) {
      return res.status(400).json({ success: false, message: 'Please enter both email and password' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const cleanPassword = String(password).trim();

    const user = await dataService.findUserByEmail(normalizedEmail);
    if (!user) {
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }

    if (user.status === 'SUSPENDED') {
      return res.status(403).json({ success: false, message: 'Your account is suspended. Please contact lab admin.' });
    }

    const isMatch = user.passwordHash ? await bcrypt.compare(cleanPassword, user.passwordHash) : false;
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }

    const token = generateToken(user._id || user.id, user.role);

    await dataService.recordAuditLog({
      user: user._id || user.id,
      userName: user.fullName,
      userRole: user.role,
      action: 'USER_LOGIN',
      entityType: 'USER',
      entityId: String(user._id || user.id)
    });

    res.json({
      success: true,
      token,
      user: formatUserResponse(user)
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getProfile = async (req, res) => {
  try {
    res.json({
      success: true,
      user: formatUserResponse(req.user)
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const updateProfile = async (req, res) => {
  try {
    const userId = req.user._id || req.user.id;
    const { fullName, email, membershipId, department, academicYear, teamName, contactNumber } = req.body;

    if (!fullName || !fullName.trim()) {
      return res.status(400).json({ success: false, message: 'Full name is required.' });
    }

    const updateFields = {
      fullName: fullName.trim(),
      department: department !== undefined ? String(department).trim() : req.user.department,
      academicYear: academicYear !== undefined ? String(academicYear).trim() : req.user.academicYear,
      teamName: teamName !== undefined ? String(teamName).trim() : req.user.teamName,
      contactNumber: contactNumber !== undefined ? String(contactNumber).trim() : req.user.contactNumber
    };

    if (email && String(email).trim()) {
      const nextEmail = String(email).trim().toLowerCase();
      if (!EMAIL_RE.test(nextEmail)) {
        return res.status(400).json({ success: false, message: 'Please enter a valid email address.' });
      }
      const existingByEmail = await dataService.findUserByEmail(nextEmail);
      if (existingByEmail && String(existingByEmail._id || existingByEmail.id) !== String(userId)) {
        return res.status(409).json({ success: false, message: 'Email address is already in use by another account.' });
      }
      updateFields.email = nextEmail;
    }
    if (membershipId && String(membershipId).trim() && String(membershipId).trim() !== req.user.membershipId) {
      const nextMemberId = String(membershipId).trim();
      const users = await dataService.getUsers();
      if (users.some(u => String(u._id || u.id) !== String(userId) && String(u.membershipId) === nextMemberId)) {
        return res.status(409).json({ success: false, message: 'Membership ID is already in use by another account.' });
      }
      updateFields.membershipId = nextMemberId;
    }

    const updated = await dataService.updateUser(userId, updateFields);
    if (!updated) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    res.json({
      success: true,
      user: formatUserResponse(updated)
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const updatePreferences = async (req, res) => {
  try {
    const userId = req.user._id || req.user.id;
    const currentPrefs = req.user.preferences || {};
    const {
      newRequestNotif,
      approvalNotif,
      rejectionNotif,
      pendingReminder,
      returnReminderDays,
      smsAlerts
    } = req.body;

    const nextPrefs = {
      ...DEFAULT_PREFERENCES,
      ...currentPrefs,
      ...(typeof newRequestNotif === 'boolean' ? { newRequestNotif } : {}),
      ...(typeof approvalNotif === 'boolean' ? { approvalNotif } : {}),
      ...(typeof rejectionNotif === 'boolean' ? { rejectionNotif } : {}),
      ...(typeof pendingReminder === 'boolean' ? { pendingReminder } : {}),
      ...(typeof smsAlerts === 'boolean' ? { smsAlerts } : {}),
      ...(returnReminderDays !== undefined
        ? { returnReminderDays: Math.min(7, Math.max(1, Number(returnReminderDays) || 2)) }
        : {})
    };

    const updated = await dataService.updateUser(userId, { preferences: nextPrefs });
    if (!updated) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    res.json({
      success: true,
      preferences: nextPrefs,
      user: formatUserResponse(updated)
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const changePassword = async (req, res) => {
  try {
    const userId = req.user._id || req.user.id;
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ success: false, message: 'Current password and new password are required.' });
    }
    if (String(newPassword).length < 6) {
      return res.status(400).json({ success: false, message: 'New password must be at least 6 characters.' });
    }

    const user = await dataService.findUserById(userId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const matches = user.passwordHash ? await bcrypt.compare(String(currentPassword), user.passwordHash) : false;
    if (!matches) {
      return res.status(401).json({ success: false, message: 'Current password is incorrect.' });
    }

    const passwordHash = await bcrypt.hash(String(newPassword), 10);
    await dataService.updateUser(userId, { passwordHash });

    await dataService.recordAuditLog({
      user: userId,
      userName: user.fullName,
      userRole: user.role,
      action: 'PASSWORD_CHANGED',
      entityType: 'USER',
      entityId: String(userId)
    });

    res.json({ success: true, message: 'Password updated successfully.' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getDemoAccounts = async (req, res) => {
  try {
    if (process.env.ENABLE_DEMO_AUTH !== 'true') {
      return res.json({ success: true, demoEnabled: false, demoAccounts: [] });
    }

    const users = await dataService.getUsers();
    const mapAccount = (u) => ({
      ...formatUserResponse(u),
      token: generateToken(u._id || u.id, String(u.role || 'MEMBER').toUpperCase())
    });

    const seen = new Set();
    const demoAccounts = [];

    for (const targetRole of ['MEMBER', 'SENIOR', 'INVENTORY_MANAGER', 'ADMIN']) {
      const matches = users.filter(u => String(u.role || '').toUpperCase() === targetRole && u.status !== 'SUSPENDED').slice(0, 1);

      for (const u of matches) {
        const uid = String(u._id || u.id);
        if (!seen.has(uid)) {
          seen.add(uid);
          demoAccounts.push(mapAccount(u));
        }
      }
    }

    res.json({ success: true, demoEnabled: true, demoAccounts });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
