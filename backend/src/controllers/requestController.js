import { dataService } from '../services/dataService.js';

const toPlain = (o) => (o && typeof o.toObject === 'function' ? o.toObject() : { ...o });
const isValidDate = (v) => v !== undefined && v !== null && v !== '' && !Number.isNaN(new Date(v).getTime());

export const createRequest = async (req, res) => {
  try {
    const { items, studentName, projectName, projectPurpose, seniorApproverId, seniorContact, expectedPickupDate, expectedReturnDate, notes } = req.body;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: 'Please select at least one component to request' });
    }

    if (!projectName || !projectPurpose) {
      return res.status(400).json({ success: false, message: 'Project name and purpose are required' });
    }

    if (items.length > 50) {
      return res.status(400).json({ success: false, message: 'Too many items in one request (max 50)' });
    }
    if (expectedPickupDate !== undefined && expectedPickupDate !== '' && !isValidDate(expectedPickupDate)) {
      return res.status(400).json({ success: false, message: 'Invalid pickup date' });
    }
    if (expectedReturnDate !== undefined && expectedReturnDate !== '' && !isValidDate(expectedReturnDate)) {
      return res.status(400).json({ success: false, message: 'Invalid return date' });
    }
    if (isValidDate(expectedReturnDate) && new Date(expectedReturnDate).getTime() < Date.now() - 86400000) {
      return res.status(400).json({ success: false, message: 'Return date cannot be in the past' });
    }

    const allComponents = await dataService.getComponents();

    // Validate availability for each requested component
    const preparedItems = [];
    for (const item of items) {
      let comp = item.componentId ? await dataService.getComponentById(item.componentId) : null;

      if (!comp) {
        const searchHint = (item.matchedDbName || item.componentName || '').trim().toLowerCase();
        const rawName = (item.componentName || '').trim().toLowerCase();
        if (searchHint || rawName) {
          comp = allComponents.find(c => {
            const dbName = (c.name || '').toLowerCase();
            return (
              dbName === rawName ||
              dbName === searchHint ||
              (searchHint && dbName.includes(searchHint)) ||
              (rawName && dbName.length > 2 && rawName.includes(dbName))
            );
          });
        }
      }

      if (!comp) {
        return res.status(400).json({
          success: false,
          message: `Component "${item.componentName || item.componentId}" not found in database`
        });
      }

      const qty = Number(item.quantity);
      if (!Number.isInteger(qty) || qty <= 0) {
        return res.status(400).json({ success: false, message: `Invalid quantity for ${comp.name} (must be a whole number of at least 1)` });
      }

      // Same component listed twice → merge so availability is checked against the combined quantity
      const compId = String(comp._id || comp.id);
      const dup = preparedItems.find(p => String(p.component) === compId);
      if (dup) {
        dup.requestedQuantity += qty;
        if (dup.requestedQuantity > comp.availableStock) {
          return res.status(400).json({
            success: false,
            message: `Insufficient stock for ${comp.name}. Requested: ${dup.requestedQuantity}, Available: ${comp.availableStock}`
          });
        }
        continue;
      }

      if (qty > comp.availableStock) {
        return res.status(400).json({ 
          success: false, 
          message: `Insufficient stock for ${comp.name}. Requested: ${qty}, Available: ${comp.availableStock}` 
        });
      }

      preparedItems.push({
        component: comp._id || comp.id,
        componentName: comp.name,
        componentCode: comp.componentCode,
        requestedQuantity: qty,
        approvedQuantity: 0,
        issuedQuantity: 0,
        returnedQuantity: 0,
        itemStatus: 'PENDING'
      });
    }

    // Generate Request Code safely without colliding after deletions
    const existingRequests = await dataService.getRequests();
    const year = new Date().getFullYear();
    const maxNum = existingRequests.reduce((max, r) => {
      const m = String(r.requestCode || '').match(new RegExp(`REQ-${year}-(\\d+)`));
      return m ? Math.max(max, Number(m[1])) : max;
    }, 0);
    const requestCode = `REQ-${year}-${String(maxNum + 1).padStart(3, '0')}`;

    // Senior Approver details (look up registered Senior first, then fallback to User)
    let registeredSenior = null;
    let seniorUser = null;
    if (seniorApproverId) {
      registeredSenior = await dataService.getSeniorById(seniorApproverId);
      if (!registeredSenior) {
        seniorUser = await dataService.findUserById(seniorApproverId);
      } else if (registeredSenior.linkedUserId) {
        seniorUser = await dataService.findUserById(registeredSenior.linkedUserId);
      }
    }
    if (!registeredSenior && !seniorUser) {
      const registeredList = await dataService.getSeniors();
      if (registeredList.length > 0) {
        registeredSenior = registeredList[0];
        if (registeredSenior.linkedUserId) {
          seniorUser = await dataService.findUserById(registeredSenior.linkedUserId);
        }
      }
      if (!seniorUser) {
        const allUsers = await dataService.getUsers();
        seniorUser = allUsers.find(u => u.role === 'SENIOR' || u.role === 'ADMIN');
      }
    }

    const assignedSeniorUserId = seniorUser?._id || seniorUser?.id || registeredSenior?.linkedUserId || undefined;
    const assignedSeniorName = req.body.seniorApproverName || registeredSenior?.fullName || seniorUser?.fullName || 'Any Senior / Admin';
    const assignedSeniorPhone = seniorContact || req.body.seniorPhone || registeredSenior?.phoneNumber || '';
    const assignedSeniorDept = registeredSenior?.department || seniorUser?.department || 'Robotics Lab 304';
    const assignedSeniorPos = registeredSenior?.position || 'Club Senior Coordinator';

    const requesterName = (studentName && studentName.trim()) || req.user.fullName;

    const newRequest = await dataService.createRequest({
      requestCode,
      user: req.user._id || req.user.id,
      userName: requesterName,
      userEmail: req.user.email,
      projectName: String(projectName).trim(),
      projectPurpose: String(projectPurpose).trim(),
      seniorContact: assignedSeniorPhone,
      ...(assignedSeniorUserId ? { seniorApprover: assignedSeniorUserId } : {}),
      seniorApproverName: assignedSeniorName,
      seniorDepartment: assignedSeniorDept,
      seniorPosition: assignedSeniorPos,
      items: preparedItems,
      status: 'SUBMITTED',
      expectedPickupDate: expectedPickupDate || new Date(Date.now() + 86400000).toISOString(),
      expectedReturnDate: expectedReturnDate || new Date(Date.now() + 7 * 86400000).toISOString(),
      notes: notes || '',
      approvalHistory: []
    });

    // Notify the senior approver (routes to Senior Portal & assigned senior)
    await dataService.createNotification({
      ...(assignedSeniorUserId ? { user: assignedSeniorUserId } : {}),
      userRole: 'SENIOR',
      title: `New Component Request for ${assignedSeniorName}`,
      message: `${requesterName} requested ${preparedItems.map(i => i.componentName).join(', ')} (${requestCode}).`,
      link: `/approvals?id=${newRequest._id || newRequest.id}`,
      type: 'INFO'
    });

    // Audit log
    await dataService.recordAuditLog({
      user: req.user._id || req.user.id,
      userName: req.user.fullName,
      userRole: req.user.role,
      action: 'REQUEST_SUBMITTED',
      entityType: 'REQUEST',
      entityId: String(newRequest._id || newRequest.id),
      details: { requestCode, itemsCount: preparedItems.length }
    });

    res.status(201).json({ success: true, request: newRequest });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getRequests = async (req, res) => {
  try {
    const { status } = req.query;
    let filter = {};
    if (status) filter.status = status;

    // Strict role-based isolation:
    // If student/member: only return their own requests
    // If Admin/Senior: return all requests across the club
    const normalizedRole = String(req.user.role || '').toUpperCase();
    if (normalizedRole === 'MEMBER' || normalizedRole === 'STUDENT') {
      filter.user = req.user._id || req.user.id;
    }

    const requests = await dataService.getRequests(filter);
    res.json({ success: true, count: requests.length, requests });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getRequestById = async (req, res) => {
  try {
    const request = await dataService.getRequestById(req.params.id);
    if (!request) {
      return res.status(404).json({ success: false, message: 'Request not found' });
    }

    // Role security: students/members can only view their own requests
    const normalizedRole = String(req.user.role || '').toUpperCase();
    if (normalizedRole === 'MEMBER' || normalizedRole === 'STUDENT') {
      const isOwnerId = String(request.user?._id || request.user?.id || request.user) === String(req.user._id || req.user.id);
      if (!isOwnerId) {
        return res.status(403).json({ success: false, message: 'Access denied to this request' });
      }
    }

    res.json({ success: true, request });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const reviewRequest = async (req, res) => {
  try {
    const { id } = req.params;
    const { action, comments, adjustedQuantities } = req.body;

    if (!['APPROVED', 'PARTIALLY_APPROVED', 'REJECTED', 'REQUESTED_INFO'].includes(action)) {
      return res.status(400).json({ success: false, message: 'Invalid review action' });
    }

    const request = await dataService.getRequestById(id);
    if (!request) {
      return res.status(404).json({ success: false, message: 'Request not found' });
    }

    // Only authorized Seniors and Administrators have permission to approve or reject permission requests
    const reviewerRole = String(req.user.role || '').toUpperCase();
    if (!['SENIOR', 'ADMIN'].includes(reviewerRole)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Only authorized Seniors and Administrators have permission to review or approve requests.'
      });
    }

    // A request can only be reviewed while it is still pending. Without this check an already
    // approved/issued/cancelled request could be re-approved (double-reserving stock) or rejected
    // while its stock is still reserved/issued.
    if (!['SUBMITTED', 'UNDER_REVIEW', 'AWAITING_INFO'].includes(request.status)) {
      return res.status(409).json({
        success: false,
        message: `Request ${request.requestCode} is already '${request.status}' and can no longer be reviewed.`
      });
    }

    // Prevent members from approving their own requests
    if (String(request.user) === String(req.user._id || req.user.id)) {
      return res.status(403).json({ success: false, message: 'You cannot approve your own request' });
    }

    const approvalRecord = {
      approver: req.user._id || req.user.id,
      approverName: req.user.fullName,
      action,
      comments: comments || (action === 'APPROVED' ? 'Approved by senior reviewer' : 'Reviewed'),
      timestamp: new Date().toISOString()
    };

    const history = Array.isArray(request.approvalHistory) ? [...request.approvalHistory.map(toPlain), approvalRecord] : [approvalRecord];

    // Work on a plain copy so a failed/rolled-back review never leaves the stored request half-modified
    const reviewedItems = (request.items || []).map(toPlain);
    let finalStatus = request.status;

    if (action === 'APPROVED' || action === 'PARTIALLY_APPROVED') {
      // Pre-validate all items before modifying any component stock
      const plannedReservations = [];
      for (let i = 0; i < request.items.length; i++) {
        const item = request.items[i];
        const comp = await dataService.getComponentById(item.component);
        if (!comp) {
          return res.status(404).json({
            success: false,
            message: `Component "${item.componentName || item.component}" no longer exists in inventory`
          });
        }

        let approvedQty = item.requestedQuantity;
        const adjKey = String(item.component);
        if (action === 'PARTIALLY_APPROVED' && adjustedQuantities && adjustedQuantities[adjKey] !== undefined) {
          approvedQty = Number(adjustedQuantities[adjKey]);
        }

        if (!Number.isInteger(approvedQty) || approvedQty < 0 || approvedQty > item.requestedQuantity) {
          return res.status(400).json({
            success: false,
            message: `Invalid approved quantity for ${comp.name}`
          });
        }

        if (approvedQty > comp.availableStock) {
          return res.status(400).json({
            success: false,
            message: `Cannot approve ${comp.name}. Requested: ${approvedQty}, Available: ${comp.availableStock}`
          });
        }

        plannedReservations.push({ index: i, item, comp, approvedQty });
      }

      if (plannedReservations.every(p => p.approvedQty === 0)) {
        return res.status(400).json({
          success: false,
          message: 'Nothing to approve: every item has an approved quantity of 0. Reject the request instead.'
        });
      }

      // Atomically reserve stock with rollback if a concurrent change causes any item to fail
      const appliedReservations = [];
      try {
        for (const plan of plannedReservations) {
          if (plan.approvedQty > 0) {
            await dataService.adjustComponentStock(plan.item.component, {
              deltaAvailable: -plan.approvedQty,
              deltaReserved: plan.approvedQty
            });
            appliedReservations.push(plan);

            const updatedComp = await dataService.getComponentById(plan.item.component);
            await dataService.recordTransaction({
              component: plan.item.component,
              componentName: plan.comp.name,
              componentCode: plan.comp.componentCode,
              user: req.user._id || req.user.id,
              userName: req.user.fullName,
              type: 'RESERVATION',
              quantityChange: plan.approvedQty,
              resultingStock: {
                available: updatedComp.availableStock,
                reserved: updatedComp.reservedStock,
                issued: updatedComp.issuedStock,
                damaged: updatedComp.damagedStock
              },
              requestId: request._id || request.id,
              requestCode: request.requestCode,
              reason: `Reserved for request ${request.requestCode}`
            });
          }

          reviewedItems[plan.index].approvedQuantity = plan.approvedQty;
          reviewedItems[plan.index].itemStatus = plan.approvedQty > 0 ? 'APPROVED' : 'REJECTED';
        }
      } catch (reserveErr) {
        for (const applied of appliedReservations) {
          try {
            const restored = await dataService.adjustComponentStock(applied.item.component, {
              deltaAvailable: applied.approvedQty,
              deltaReserved: -applied.approvedQty
            });
            // Keep the immutable ledger honest: reverse the RESERVATION entry we just wrote
            await dataService.recordTransaction({
              component: applied.item.component,
              componentName: applied.comp.name,
              componentCode: applied.comp.componentCode,
              user: req.user._id || req.user.id,
              userName: req.user.fullName,
              type: 'RESERVATION_CANCEL',
              quantityChange: applied.approvedQty,
              resultingStock: {
                available: restored.availableStock,
                reserved: restored.reservedStock,
                issued: restored.issuedStock,
                damaged: restored.damagedStock
              },
              requestId: request._id || request.id,
              requestCode: request.requestCode,
              reason: `Reservation rolled back for request ${request.requestCode} (concurrent stock change)`
            });
          } catch (rollbackErr) {
            console.error('Reservation rollback failed:', rollbackErr.message);
          }
        }
        return res.status(409).json({
          success: false,
          message: reserveErr.message || 'Stock changed concurrently while reserving items'
        });
      }

      finalStatus = 'READY_FOR_PICKUP';

      const approverName = req.user.fullName || 'Senior Reviewer';
      const approverRole = String(req.user.role || '').toUpperCase() === 'ADMIN' ? 'Administrator' : 'Senior Coordinator';

      // Notify requesting student with the name of the senior/admin who approved the request
      await dataService.createNotification({
        user: request.user,
        title: action === 'APPROVED' 
          ? `Request Approved by ${approverName}` 
          : `Request Partially Approved by ${approverName}`,
        message: `Your request ${request.requestCode} has been approved by ${approverName} (${approverRole}).${comments ? ` Note: "${comments}".` : ''} Please visit Lab 304 to collect your components.`,
        link: `/my-requests?id=${request._id || request.id}`,
        type: 'SUCCESS'
      });

      // Notify inventory manager that items are ready to be physically handed over
      await dataService.createNotification({
        userRole: 'INVENTORY_MANAGER',
        title: 'New Approved Request Ready for Issuance',
        message: `${request.requestCode} for ${request.userName} was approved by ${approverName} (${approverRole}). Ready for physical checkout.`,
        link: `/inventory?tab=issuance`,
        type: 'INFO'
      });

    } else if (action === 'REJECTED') {
      finalStatus = 'REJECTED';
      reviewedItems.forEach(item => { item.itemStatus = 'REJECTED'; });

      // Anonymous rejection notification: do NOT reveal who rejected the request
      await dataService.createNotification({
        user: request.user,
        title: 'Request Rejected',
        message: `Your request ${request.requestCode} was reviewed and rejected.${comments ? ` Note: "${comments}".` : ' No remarks provided.'}`,
        link: `/my-requests?id=${request._id || request.id}`,
        type: 'DANGER'
      });

    } else if (action === 'REQUESTED_INFO') {
      finalStatus = 'AWAITING_INFO';

      await dataService.createNotification({
        user: request.user,
        title: 'Additional Information Requested',
        message: `More details requested on ${request.requestCode}: "${comments || 'Please provide additional project details.'}"`,
        link: `/my-requests?id=${request._id || request.id}`,
        type: 'WARNING'
      });
    }

    const updatePayload = {
      status: finalStatus,
      items: reviewedItems,
      approvalHistory: history
    };

    // Only update seniorApproverName on approval; keep rejections anonymous
    if (action === 'APPROVED' || action === 'PARTIALLY_APPROVED') {
      updatePayload.seniorApproverName = req.user.fullName || request.seniorApproverName;
    }

    const updated = await dataService.updateRequest(id, updatePayload);

    res.json({ success: true, request: updated });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const cancelRequest = async (req, res) => {
  try {
    const { id } = req.params;
    const request = await dataService.getRequestById(id);
    if (!request) {
      return res.status(404).json({ success: false, message: 'Request not found' });
    }

    if (String(request.user) !== String(req.user._id || req.user.id) && String(req.user.role || '').toUpperCase() !== 'ADMIN') {
      return res.status(403).json({ success: false, message: 'Not authorized to cancel this request' });
    }

    if (!['SUBMITTED', 'UNDER_REVIEW', 'AWAITING_INFO'].includes(request.status)) {
      return res.status(400).json({ 
        success: false, 
        message: `Cannot cancel request in '${request.status}' state. Contact inventory manager.` 
      });
    }

    const updated = await dataService.updateRequest(id, { status: 'CANCELLED' });
    res.json({ success: true, message: 'Request cancelled successfully', request: updated });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
