import { dataService } from '../services/dataService.js';

const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const STATUSES = ['OPEN', 'IN_PROGRESS', 'AWAITING_PARTS', 'RESOLVED', 'UNREPAIRABLE'];

export const getMaintenanceTickets = async (req, res) => {
  try {
    const tickets = await dataService.getMaintenanceTickets();
    res.json({ success: true, count: tickets.length, tickets });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const createMaintenanceTicket = async (req, res) => {
  try {
    const { componentId, faultDescription, severity, assignedToId } = req.body;
    if (!componentId || !faultDescription) {
      return res.status(400).json({ success: false, message: 'Component ID and fault description are required' });
    }

    if (severity !== undefined && !SEVERITIES.includes(severity)) {
      return res.status(400).json({ success: false, message: 'Invalid severity' });
    }
    const comp = await dataService.getComponentById(componentId);
    if (!comp) {
      return res.status(404).json({ success: false, message: 'Component not found' });
    }

    let assignedUser = null;
    if (assignedToId) {
      assignedUser = await dataService.findUserById(assignedToId);
    }

    const existingTickets = await dataService.getMaintenanceTickets();
    const year = new Date().getFullYear();
    const maxNum = existingTickets.reduce((max, t) => {
      const m = String(t.ticketCode || '').match(new RegExp(`MNT-${year}-(\\d+)$`));
      return m ? Math.max(max, Number(m[1])) : max;
    }, 0);
    const ticketCode = `MNT-${year}-${String(maxNum + 1).padStart(3, '0')}`;

    const newTicket = await dataService.createMaintenanceTicket({
      ticketCode,
      component: comp._id || comp.id,
      componentName: comp.name,
      componentCode: comp.componentCode,
      reportedBy: req.user._id || req.user.id,
      reportedByName: req.user.fullName,
      assignedTo: assignedUser?._id || assignedUser?.id,
      assignedToName: assignedUser?.fullName || 'Unassigned Technician',
      severity: severity || 'MEDIUM',
      status: 'OPEN',
      faultDescription,
      repairNotes: '',
      repairCost: 0
    });

    res.status(201).json({ success: true, ticket: newTicket });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const updateMaintenanceTicket = async (req, res) => {
  try {
    const { id } = req.params;
    const allowedFields = [
      'status', 'severity', 'faultDescription', 'repairNotes',
      'repairCost', 'assignedTo', 'assignedToName'
    ];
    const updateData = {};
    for (const key of allowedFields) {
      if (req.body[key] !== undefined) {
        updateData[key] = req.body[key];
      }
    }
    if (updateData.severity !== undefined && !SEVERITIES.includes(updateData.severity)) {
      return res.status(400).json({ success: false, message: 'Invalid severity' });
    }
    if (updateData.status !== undefined && !STATUSES.includes(updateData.status)) {
      return res.status(400).json({ success: false, message: 'Invalid status' });
    }
    if (updateData.repairCost !== undefined) {
      updateData.repairCost = Number(updateData.repairCost);
      if (!Number.isFinite(updateData.repairCost) || updateData.repairCost < 0) {
        return res.status(400).json({ success: false, message: 'Repair cost must be a non-negative number' });
      }
    }
    if (updateData.status === 'RESOLVED') {
      updateData.resolvedAt = new Date().toISOString();
    }

    const updated = await dataService.updateMaintenanceTicket(id, updateData);
    if (!updated) {
      return res.status(404).json({ success: false, message: 'Ticket not found' });
    }

    res.json({ success: true, ticket: updated });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
