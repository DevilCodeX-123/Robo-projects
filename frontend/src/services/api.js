const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';

const getHeaders = () => {
  const headers = { 'Content-Type': 'application/json' };
  const token = localStorage.getItem('robo_token');
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  const demoUserId = localStorage.getItem('robo_demo_user_id');
  if (demoUserId) {
    headers['x-demo-user-id'] = demoUserId;
  }
  return headers;
};

const safeJson = async (res) => {
  try {
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      const text = await res.text();
      if (text.includes('<!DOCTYPE') || text.includes('<html')) {
        return {
          success: false,
          message: 'Backend server offline or still waking up. Please verify your backend API URL.'
        };
      }
      return { success: false, message: text || `Server returned ${res.status}` };
    }
    const data = await res.json();
    if (!res.ok && data && data.success === undefined) {
      return { ...data, success: false };
    }
    return data;
  } catch (err) {
    return { success: false, message: err.message || 'Error communicating with server.' };
  }
};

const requestJson = async (path, options = {}, networkErrorMsg = 'Error communicating with server.') => {
  try {
    const res = await fetch(`${API_BASE}${path}`, options);
    return await safeJson(res);
  } catch (err) {
    return { success: false, message: err.message || networkErrorMsg };
  }
};

export const api = {
  // Health Check
  getHealth() {
    return requestJson('/health');
  },

  // Auth
  login(email, password) {
    return requestJson(
      '/auth/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      },
      'Network error: Backend server is unreachable.'
    );
  },

  register(userData) {
    return requestJson(
      '/auth/register',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(userData)
      },
      'Network error: Backend server is unreachable.'
    );
  },

  getProfile() {
    return requestJson('/auth/profile', { headers: getHeaders() });
  },

  updateProfile(data) {
    return requestJson('/auth/profile', {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
  },

  updatePreferences(preferences) {
    return requestJson('/auth/preferences', {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(preferences)
    });
  },

  changePassword(data) {
    return requestJson('/auth/password', {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
  },

  getDemoAccounts() {
    return requestJson('/auth/demo-accounts');
  },

  // Components
  getComponents(params = {}) {
    const query = new URLSearchParams();
    if (params.category && params.category !== 'All') query.append('category', params.category);
    if (params.search) query.append('search', params.search);
    if (params.includeArchived) query.append('includeArchived', 'true');
    const qs = query.toString();
    return requestJson(`/components${qs ? `?${qs}` : ''}`);
  },

  getComponentById(id) {
    return requestJson(`/components/${id}`);
  },

  createComponent(data) {
    return requestJson('/components', {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
  },

  bulkCreateComponents(components) {
    return requestJson('/components/bulk', {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ components })
    });
  },

  updateComponent(id, data) {
    return requestJson(`/components/${id}`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
  },

  restoreComponent(id) {
    return requestJson(`/components/${id}/restore`, {
      method: 'PUT',
      headers: getHeaders()
    });
  },

  deleteComponent(id, permanent = false) {
    const query = permanent ? '?permanent=true' : '';
    return requestJson(`/components/${id}${query}`, {
      method: 'DELETE',
      headers: getHeaders()
    });
  },

  // Requests
  createRequest(data) {
    return requestJson('/requests', {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
  },

  getRequests(status = '') {
    const query = status ? `?status=${encodeURIComponent(status)}` : '';
    return requestJson(`/requests${query}`, { headers: getHeaders() });
  },

  getRequestById(id) {
    return requestJson(`/requests/${id}`, { headers: getHeaders() });
  },

  reviewRequest(id, reviewData) {
    return requestJson(`/requests/${id}/review`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(reviewData)
    });
  },

  cancelRequest(id) {
    return requestJson(`/requests/${id}/cancel`, {
      method: 'POST',
      headers: getHeaders()
    });
  },

  // Inventory
  issueRequest(id) {
    return requestJson(`/inventory/issue/${id}`, {
      method: 'POST',
      headers: getHeaders()
    });
  },

  processReturn(id, returnItems) {
    return requestJson(`/inventory/return/${id}`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ returnItems })
    });
  },

  adjustStock(data) {
    return requestJson('/inventory/adjust', {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
  },

  getTransactions() {
    return requestJson('/inventory/transactions', { headers: getHeaders() });
  },

  async exportInventoryCSV() {
    const res = await fetch(`${API_BASE}/inventory/export`, {
      headers: getHeaders()
    });
    if (!res.ok) {
      throw new Error(`Failed to export inventory CSV: ${res.statusText}`);
    }
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `robotics_club_inventory_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  },

  // Projects
  getProjects() {
    return requestJson('/projects', { headers: getHeaders() });
  },

  createProject(data) {
    return requestJson('/projects', {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
  },

  updateProject(id, data) {
    return requestJson(`/projects/${id}`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
  },

  // Maintenance
  getMaintenanceTickets() {
    return requestJson('/maintenance', { headers: getHeaders() });
  },

  createMaintenanceTicket(data) {
    return requestJson('/maintenance', {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
  },

  updateMaintenanceTicket(id, data) {
    return requestJson(`/maintenance/${id}`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
  },

  // Analytics
  getAnalytics() {
    return requestJson('/analytics', { headers: getHeaders() });
  },

  // Seniors Management
  getSeniors(search = '') {
    const query = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
    return requestJson(`/seniors${query}`, { headers: getHeaders() });
  },

  getSeniorById(id) {
    return requestJson(`/seniors/${id}`, { headers: getHeaders() });
  },

  createSenior(data) {
    return requestJson('/seniors', {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
  },

  updateSenior(id, data) {
    return requestJson(`/seniors/${id}`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
  },

  deleteSenior(id) {
    return requestJson(`/seniors/${id}`, {
      method: 'DELETE',
      headers: getHeaders()
    });
  },

  // Users
  getUsers() {
    return requestJson('/users', { headers: getHeaders() });
  },

  createStudentUser(data) {
    return requestJson('/users', {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
  },

  deleteUser(id) {
    return requestJson(`/users/${id}`, {
      method: 'DELETE',
      headers: getHeaders()
    });
  },

  updateUserRole(id, role) {
    return requestJson(`/users/${id}/role`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify({ role })
    });
  },

  toggleUserStatus(id) {
    return requestJson(`/users/${id}/status`, {
      method: 'PUT',
      headers: getHeaders()
    });
  },

  // Notifications
  getNotifications() {
    return requestJson('/notifications', { headers: getHeaders() });
  },

  markNotificationRead(id) {
    return requestJson(`/notifications/${id}/read`, {
      method: 'PUT',
      headers: getHeaders()
    });
  },

  getAuditLogs() {
    return requestJson('/audit-logs', { headers: getHeaders() });
  }
};
