import { dataService } from '../services/dataService.js';

export const issueRequest = async (req, res) => {
  try {
    const { id } = req.params;
    const request = await dataService.getRequestById(id);
    if (!request) {
      return res.status(404).json({ success: false, message: 'Request not found' });
    }

    if (request.status !== 'READY_FOR_PICKUP' && request.status !== 'APPROVED') {
      return res.status(400).json({ 
        success: false, 
        message: `Cannot issue request in status '${request.status}'. It must be approved and ready for pickup.` 
      });
    }

    // Work on a plain copy; only persist once every item has moved successfully
    const issuedItems = (request.items || []).map(it => (typeof it.toObject === 'function' ? it.toObject() : { ...it }));
    const qtyFor = (item) =>
      item.itemStatus === 'REJECTED'
        ? 0
        : item.approvedQuantity !== undefined && item.approvedQuantity !== null
          ? Number(item.approvedQuantity)
          : Number(item.requestedQuantity || 0);

    // Pre-validate every item so we never issue half a request
    for (const item of issuedItems) {
      const need = qtyFor(item);
      if (need <= 0) continue;
      const comp = await dataService.getComponentById(item.component);
      if (!comp) {
        return res.status(404).json({ success: false, message: `Component "${item.componentName}" no longer exists` });
      }
      if ((comp.reservedStock || 0) < need) {
        return res.status(409).json({
          success: false,
          message: `Reserved stock for ${comp.name} (${comp.reservedStock || 0}) is lower than the approved quantity (${need}). Check the inventory ledger.`
        });
      }
    }

    // Process physical issuance
    for (let i = 0; i < issuedItems.length; i++) {
      const item = issuedItems[i];
      const qty =
        item.itemStatus === 'REJECTED'
          ? 0
          : item.approvedQuantity !== undefined && item.approvedQuantity !== null
            ? Number(item.approvedQuantity)
            : Number(item.requestedQuantity || 0);

      if (qty <= 0) {
        issuedItems[i].issuedQuantity = 0;
        issuedItems[i].itemStatus = 'REJECTED';
        continue;
      }

      // Transfer from reserved to issued
      await dataService.adjustComponentStock(item.component, {
        deltaReserved: -qty,
        deltaIssued: qty
      });

      const comp = await dataService.getComponentById(item.component);

      // Record transaction
      await dataService.recordTransaction({
        component: item.component,
        componentName: comp.name,
        componentCode: comp.componentCode,
        user: req.user._id || req.user.id,
        userName: req.user.fullName,
        type: 'ISSUANCE',
        quantityChange: qty,
        resultingStock: {
          available: comp.availableStock,
          reserved: comp.reservedStock,
          issued: comp.issuedStock,
          damaged: comp.damagedStock
        },
        requestId: request._id || request.id,
        requestCode: request.requestCode,
        reason: `Physical issuance to ${request.userName} by ${req.user.fullName}`
      });

      issuedItems[i].issuedQuantity = qty;
      issuedItems[i].itemStatus = 'ISSUED';
    }

    const updated = await dataService.updateRequest(id, {
      status: 'ISSUED',
      items: issuedItems,
      actualPickupDate: new Date().toISOString()
    });

    // Notify student
    await dataService.createNotification({
      user: request.user,
      title: 'Components Issued Successfully',
      message: `Your requested components for ${request.projectName} have been checked out. Expected return: ${new Date(request.expectedReturnDate).toLocaleDateString()}.`,
      link: `/my-requests?id=${request._id || request.id}`,
      type: 'INFO'
    });

    res.json({ success: true, message: 'Components successfully issued', request: updated });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const processReturn = async (req, res) => {
  try {
    const { id } = req.params;
    const { returnItems } = req.body || {};
    // returnItems: [{ componentId, returnedQuantity, condition: 'GOOD'|'DAMAGED', notes }]

    const request = await dataService.getRequestById(id);
    if (!request) {
      return res.status(404).json({ success: false, message: 'Request not found' });
    }

    // Allow staff (SENIOR, INVENTORY_MANAGER, ADMIN) OR the requesting student returning their own issued items
    const isStaff = ['SENIOR', 'INVENTORY_MANAGER', 'ADMIN'].includes(req.user.role);
    const isOwner = String(request.user) === String(req.user._id || req.user.id);
    if (!isStaff && !isOwner) {
      return res.status(403).json({ success: false, message: 'Not authorized to return items for this request' });
    }

    if (request.status !== 'ISSUED' && request.status !== 'PARTIALLY_RETURNED' && request.status !== 'OVERDUE') {
      return res.status(400).json({ success: false, message: `Cannot return items for request in '${request.status}' status` });
    }

    const getIssuedQty = (it) => {
      if (it.itemStatus === 'REJECTED') return 0;
      if (it.issuedQuantity !== undefined && it.issuedQuantity !== null) return Number(it.issuedQuantity);
      if (it.approvedQuantity !== undefined && it.approvedQuantity !== null) return Number(it.approvedQuantity);
      return Number(it.requestedQuantity || 0);
    };

    // Default to returning all remaining items in GOOD condition if returnItems array is omitted
    const itemsToReturn = Array.isArray(returnItems) && returnItems.length > 0
      ? returnItems
      : request.items.map(it => ({
          componentId: it.component,
          returnedQuantity: Math.max(0, getIssuedQty(it) - (it.returnedQuantity || 0)),
          condition: 'GOOD',
          notes: `Returned by ${req.user.fullName}`
        }));

    const updatedComponents = [];
    // Plain copy so a mid-way failure can't leave in-memory request state half-modified
    const returnItemsState = (request.items || []).map(it => (typeof it.toObject === 'function' ? it.toObject() : { ...it }));

    for (const ret of itemsToReturn) {
      const itemIdx = returnItemsState.findIndex(it => String(it.component) === String(ret.componentId));
      if (itemIdx === -1) continue;

      const targetItem = returnItemsState[itemIdx];
      const issuedTotal = getIssuedQty(targetItem);
      const alreadyReturned = targetItem.returnedQuantity || 0;
      const remaining = Math.max(0, issuedTotal - alreadyReturned);

      const requestedQty = Number(ret.returnedQuantity) || 0;
      const qty = Math.min(requestedQty, remaining);
      if (qty <= 0) continue;

      const comp = await dataService.getComponentById(ret.componentId);
      if (!comp) continue;

      const isDamaged = ret.condition === 'DAMAGED';

      if (isDamaged) {
        // Transfer from issued to damaged
        await dataService.adjustComponentStock(ret.componentId, {
          deltaIssued: -qty,
          deltaDamaged: qty
        });

        // Automatically create a maintenance ticket for inspection
        const ticketCode = `MNT-${new Date().getFullYear()}-${Date.now().toString(36).toUpperCase().slice(-4)}${Math.floor(10 + Math.random() * 90)}`;
        await dataService.createMaintenanceTicket({
          ticketCode,
          component: comp._id || comp.id,
          componentName: comp.name,
          componentCode: comp.componentCode,
          reportedBy: req.user._id || req.user.id,
          reportedByName: req.user.fullName,
          severity: 'HIGH',
          status: 'OPEN',
          faultDescription: `Returned damaged from request ${request.requestCode}: ${ret.notes || 'Component malfunction detected during check-in inspection.'}`,
          repairCost: 0
        });

        // Record damage transaction
        const updatedComp = await dataService.getComponentById(ret.componentId);
        updatedComponents.push({
          id: updatedComp._id || updatedComp.id,
          name: updatedComp.name,
          availableStock: updatedComp.availableStock,
          issuedStock: updatedComp.issuedStock,
          damagedStock: updatedComp.damagedStock
        });

        await dataService.recordTransaction({
          component: comp._id || comp.id,
          componentName: comp.name,
          componentCode: comp.componentCode,
          user: req.user._id || req.user.id,
          userName: req.user.fullName,
          type: 'DAMAGE',
          quantityChange: qty,
          resultingStock: {
            available: updatedComp.availableStock,
            reserved: updatedComp.reservedStock,
            issued: updatedComp.issuedStock,
            damaged: updatedComp.damagedStock
          },
          requestId: request._id || request.id,
          requestCode: request.requestCode,
          reason: `Returned damaged: ${ret.notes || 'Damage on check-in'}`
        });

      } else {
        // Transfer from issued back to available stock (auto-restock)
        await dataService.adjustComponentStock(ret.componentId, {
          deltaIssued: -qty,
          deltaAvailable: qty
        });

        const updatedComp = await dataService.getComponentById(ret.componentId);
        updatedComponents.push({
          id: updatedComp._id || updatedComp.id,
          name: updatedComp.name,
          availableStock: updatedComp.availableStock,
          issuedStock: updatedComp.issuedStock,
          damagedStock: updatedComp.damagedStock
        });

        await dataService.recordTransaction({
          component: comp._id || comp.id,
          componentName: comp.name,
          componentCode: comp.componentCode,
          user: req.user._id || req.user.id,
          userName: req.user.fullName,
          type: 'RETURN',
          quantityChange: qty,
          resultingStock: {
            available: updatedComp.availableStock,
            reserved: updatedComp.reservedStock,
            issued: updatedComp.issuedStock,
            damaged: updatedComp.damagedStock
          },
          requestId: request._id || request.id,
          requestCode: request.requestCode,
          reason: `Returned in good condition: ${ret.notes || 'Checked in OK'}`
        });
      }

      returnItemsState[itemIdx].returnedQuantity = alreadyReturned + qty;
      if (returnItemsState[itemIdx].returnedQuantity >= issuedTotal) {
        returnItemsState[itemIdx].itemStatus = 'RETURNED';
      }
    }

    if (updatedComponents.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Nothing was returned: check the component and quantities (items may already be fully returned).'
      });
    }

    // Check if all items are fully returned
    const allReturned = returnItemsState.every(
      it => (it.returnedQuantity || 0) >= getIssuedQty(it)
    );
    const newStatus = allReturned ? 'RETURNED' : 'PARTIALLY_RETURNED';

    const updated = await dataService.updateRequest(id, {
      status: newStatus,
      items: returnItemsState,
      ...(allReturned ? { actualReturnDate: new Date().toISOString() } : {})
    });

    await dataService.recordAuditLog({
      user: req.user._id || req.user.id,
      userName: req.user.fullName,
      userRole: req.user.role,
      action: 'COMPONENT_RETURNED',
      entityType: 'REQUEST',
      entityId: String(request._id || request.id),
      details: { requestCode: request.requestCode, status: newStatus, updatedComponents }
    });

    // Notify member and senior/inventory staff
    await dataService.createNotification({
      user: request.user,
      title: allReturned ? 'Request Return Completed' : 'Partial Return Processed',
      message: `Your return for ${request.requestCode} has been checked into the laboratory inventory and stock updated.`,
      link: `/my-requests?id=${request._id || request.id}`,
      type: 'SUCCESS'
    });

    res.json({
      success: true,
      message: 'Components returned and inventory stock updated automatically!',
      request: updated,
      updatedComponents
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const adjustStock = async (req, res) => {
  try {
    const { componentId, deltaAvailable, reason } = req.body;

    if (!componentId || deltaAvailable === undefined || !reason) {
      return res.status(400).json({ success: false, message: 'Component ID, delta quantity, and mandatory reason are required' });
    }

    const comp = await dataService.getComponentById(componentId);
    if (!comp) {
      return res.status(404).json({ success: false, message: 'Component not found' });
    }

    const delta = Number(deltaAvailable);
    if (!Number.isInteger(delta) || delta === 0) {
      return res.status(400).json({ success: false, message: 'Adjustment must be a non-zero whole number' });
    }
    if (!String(reason).trim()) {
      return res.status(400).json({ success: false, message: 'A reason is required' });
    }
    if (comp.availableStock + delta < 0) {
      return res.status(400).json({ success: false, message: 'Adjustment would result in negative available stock' });
    }

    await dataService.adjustComponentStock(componentId, { deltaTotal: delta, deltaAvailable: delta });
    const updatedComp = await dataService.getComponentById(componentId);

    // Record adjustment in ledger
    const tx = await dataService.recordTransaction({
      component: comp._id || comp.id,
      componentName: comp.name,
      componentCode: comp.componentCode,
      user: req.user._id || req.user.id,
      userName: req.user.fullName,
      type: 'ADJUSTMENT',
      quantityChange: delta,
      resultingStock: {
        available: updatedComp.availableStock,
        reserved: updatedComp.reservedStock,
        issued: updatedComp.issuedStock,
        damaged: updatedComp.damagedStock
      },
      reason
    });

    res.json({ success: true, component: updatedComp, transaction: tx });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getTransactions = async (req, res) => {
  try {
    const limit = Math.min(1000, Math.max(1, Number(req.query.limit) || 100));
    const transactions = await dataService.getTransactions(limit);
    res.json({ success: true, count: transactions.length, transactions });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const exportCSV = async (req, res) => {
  try {
    const components = await dataService.getComponents();
    // Quote every text cell, double inner quotes, and neutralise spreadsheet formulas (CSV injection)
    const cell = (v) => {
      let t = String(v ?? '');
      if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
      return `"${t.replace(/"/g, '""')}"`;
    };
    let csv = 'Component Code,Name,Category,Available Stock,Reserved Stock,Issued Stock,Damaged Stock,Total Stock,Coordinates,Rack,Shelf,Box,Price,Supplier\n';
    for (const c of components) {
      csv += [
        cell(c.componentCode), cell(c.name), cell(c.category),
        c.availableStock ?? 0, c.reservedStock || 0, c.issuedStock || 0, c.damagedStock || 0, c.totalStock ?? 0,
        cell(c.location?.coordinates), cell(c.location?.rack), cell(c.location?.shelf), cell(c.location?.box),
        c.purchasePrice || 0, cell(c.supplier)
      ].join(',') + '\n';
    }

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="robotics_club_inventory.csv"');
    res.send(csv);
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
