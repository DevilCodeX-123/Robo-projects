import React, { useState, useEffect } from 'react';
import { Bot, Home, FileText, LayoutDashboard, LogIn, LogOut, Bell, ChevronDown, Check, ShieldCheck, UserCheck, Wrench, Sparkles, Menu, Layers, Info, Sliders, User } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';

export const Navbar = ({ 
  currentView, 
  setCurrentView, 
  onToggleSidebar = () => {},
  onOpenProfile = () => {},
  onOpenNotifications = () => {},
  onOpenLogin = () => {}
}) => {
  const { user, role, logout, switchRole, demoAccounts } = useAuth();
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);

  // Fetch notifications
  useEffect(() => {
    if (!user) return;
    const fetchNotifs = async () => {
      try {
        const res = await api.getNotifications();
        if (res.success) {
          setNotifications(res.notifications);
          setUnreadCount(res.unreadCount);
        }
      } catch (err) {
        console.error('Failed to load notifications:', err);
      }
    };
    fetchNotifs();
    const interval = setInterval(fetchNotifs, 15000);
    return () => clearInterval(interval);
  }, [user]);

  const handleMarkAsRead = async (id) => {
    await api.markNotificationRead(id);
    setNotifications(prev => prev.map(n => (n._id || n.id) === id ? { ...n, isRead: true } : n));
    setUnreadCount(prev => Math.max(0, prev - 1));
  };

  const getRoleBadge = (userRole) => {
    const r = String(userRole || '').toUpperCase();
    if (['ADMIN', 'SENIOR', 'INVENTORY_MANAGER'].includes(r)) {
      return { label: 'Admin', color: 'bg-[#9E2B11] text-white border-[#82220D]' };
    }
    return { label: 'Student', color: 'bg-white/15 text-orange-100 border-white/25' };
  };

  const roleInfo = getRoleBadge(role);

  return (
    <header className="sticky top-0 z-40 bg-[#C83E1B] border-b border-[#A22F12] shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          
          {/* Left: Mobile Hamburger & Brand Logo & Title */}
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={onToggleSidebar}
              className="p-2 -ml-2 rounded-lg text-orange-100 hover:text-white hover:bg-[#A22F12] lg:hidden focus:outline-none"
              title="Open Navigation"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div 
              onClick={() => setCurrentView('home')} 
              className="flex items-center space-x-3 cursor-pointer group"
            >
              <div className="w-10 h-10 rounded-xl bg-[#9E2B11] flex items-center justify-center text-white shadow-sm group-hover:bg-[#82220D] border border-white/20 transition-colors">
                <Bot className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center space-x-2">
                  <span className="text-white font-bold text-lg tracking-tight">Robotics Club</span>
                  <span className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] uppercase font-bold tracking-wider rounded bg-white/15 text-orange-100 border border-white/25">
                    Lab v2.0
                  </span>
                </div>
                <p className="text-xs text-orange-100/90 tracking-wide">Electronic Components Inventory</p>
              </div>
            </div>
          </div>

          {/* Center: Navigation Links */}
          <nav className="hidden md:flex items-center space-x-1 sm:space-x-1.5">
            <button
              onClick={() => setCurrentView('home')}
              className={`flex items-center space-x-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors relative ${
                currentView === 'home'
                  ? 'text-white bg-[#A22F12] font-bold'
                  : 'text-orange-100 hover:text-white hover:bg-[#A22F12]/60'
              }`}
            >
              <Home className="w-3.5 h-3.5 text-orange-200" />
              <span>Home</span>
              {currentView === 'home' && (
                <span className="absolute bottom-0 left-2 right-2 h-0.5 bg-white rounded-full" />
              )}
            </button>

            <button
              onClick={() => setCurrentView('components')}
              className={`flex items-center space-x-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors relative ${
                currentView === 'components'
                  ? 'text-white bg-[#A22F12] font-bold'
                  : 'text-orange-100 hover:text-white hover:bg-[#A22F12]/60'
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-orange-200" />
              <span>Components</span>
              {currentView === 'components' && (
                <span className="absolute bottom-0 left-2 right-2 h-0.5 bg-white rounded-full" />
              )}
            </button>

            <button
              onClick={() => setCurrentView('my-requests')}
              className={`flex items-center space-x-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors relative ${
                currentView === 'my-requests'
                  ? 'text-white bg-[#A22F12] font-bold'
                  : 'text-orange-100 hover:text-white hover:bg-[#A22F12]/60'
              }`}
            >
              <FileText className="w-3.5 h-3.5 text-orange-200" />
              <span>My Requests</span>
              {currentView === 'my-requests' && (
                <span className="absolute bottom-0 left-2 right-2 h-0.5 bg-white rounded-full" />
              )}
            </button>

            <button
              onClick={() => setCurrentView('about')}
              className={`hidden lg:flex items-center space-x-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors relative ${
                currentView === 'about'
                  ? 'text-white bg-[#A22F12] font-bold'
                  : 'text-orange-100 hover:text-white hover:bg-[#A22F12]/60'
              }`}
            >
              <Info className="w-3.5 h-3.5 text-orange-200" />
              <span>About</span>
              {currentView === 'about' && (
                <span className="absolute bottom-0 left-2 right-2 h-0.5 bg-white rounded-full" />
              )}
            </button>

            <button
              onClick={() => setCurrentView('settings')}
              className={`hidden lg:flex items-center space-x-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors relative ${
                currentView === 'settings'
                  ? 'text-white bg-[#A22F12] font-bold'
                  : 'text-orange-100 hover:text-white hover:bg-[#A22F12]/60'
              }`}
            >
              <Sliders className="w-3.5 h-3.5 text-orange-200" />
              <span>Settings</span>
              {currentView === 'settings' && (
                <span className="absolute bottom-0 left-2 right-2 h-0.5 bg-white rounded-full" />
              )}
            </button>

            {/* Two Primary Panels: Student Dashboard or Admin Dashboard */}
            <button
              onClick={() => {
                if (['ADMIN', 'SENIOR', 'INVENTORY_MANAGER'].includes(role)) setCurrentView('management-dashboard');
                else setCurrentView('dashboard');
              }}
              className={`flex items-center space-x-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors relative ${
                ['dashboard', 'management-dashboard'].includes(currentView)
                  ? 'text-white bg-[#A22F12] font-bold'
                  : 'text-orange-100 hover:text-white hover:bg-[#A22F12]/60'
              }`}
            >
              <LayoutDashboard className="w-3.5 h-3.5 text-orange-200" />
              <span>
                {['ADMIN', 'SENIOR', 'INVENTORY_MANAGER'].includes(role) ? 'Admin Dashboard' : 'Student Dashboard'}
              </span>
              {['dashboard', 'management-dashboard'].includes(currentView) && (
                <span className="absolute bottom-0 left-2 right-2 h-0.5 bg-white rounded-full" />
              )}
            </button>

            {user && (
              <button
                onClick={logout}
                className="flex items-center space-x-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-orange-100 hover:text-white hover:bg-[#A22F12]/70 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Logout</span>
              </button>
            )}
          </nav>

          {/* Right: Notifications & User Profile */}
          <div className="flex items-center space-x-3">
            
            {/* Notification Bell */}
            <div className="relative">
              <button
                onClick={() => setIsNotifOpen(!isNotifOpen)}
                className="relative p-2 text-orange-100 hover:text-white hover:bg-[#A22F12] rounded-lg transition-colors"
                title="Notifications"
              >
                <Bell className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-4 h-4 bg-white text-[#C83E1B] text-[10px] font-bold rounded-full flex items-center justify-center animate-pulse">
                    {unreadCount}
                  </span>
                )}
              </button>

              {/* Notification Popover */}
              {isNotifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white text-slate-800 rounded-xl shadow-2xl border border-slate-200 overflow-hidden z-50">
                  <div className="p-3.5 bg-[#C83E1B] text-white flex items-center justify-between">
                    <span className="font-semibold text-sm">Laboratory Notifications</span>
                    <span className="text-xs text-orange-100">{unreadCount} unread</span>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-sm text-slate-500">
                        No notifications yet
                      </div>
                    ) : (
                      notifications.slice(0, 8).map(n => (
                        <div
                          key={n._id || n.id}
                          onClick={() => handleMarkAsRead(n._id || n.id)}
                          className={`p-3 text-xs hover:bg-slate-50 cursor-pointer transition-colors ${
                            !n.isRead ? 'bg-blue-50/60 font-medium' : ''
                          }`}
                        >
                          <div className="flex justify-between items-start">
                            <span className="font-bold text-slate-900">{n.title}</span>
                            <span className="text-[10px] text-slate-400">
                              {new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                          <p className="mt-1 text-slate-600">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="p-2 border-t border-slate-100 bg-slate-50 text-center">
                    <button
                      onClick={() => {
                        setIsNotifOpen(false);
                        onOpenNotifications();
                      }}
                      className="text-xs text-blue-600 hover:text-blue-700 font-bold"
                    >
                      View All Notifications &amp; Reminders &rarr;
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* User Profile Card with Role Switcher Dropdown */}
            <div className="relative">
              <button
                onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                className="flex items-center space-x-2.5 p-1.5 rounded-lg hover:bg-[#A22F12]/80 transition-colors text-left"
              >
                <div className="w-8 h-8 rounded-full bg-[#9E2B11] border border-white/25 flex items-center justify-center text-white text-sm font-semibold">
                  {user?.fullName?.charAt(0) || 'U'}
                </div>
                <div className="hidden sm:block">
                  <div className="text-white text-xs font-semibold leading-tight">
                    {user?.fullName || 'User'}
                  </div>
                  <div className="text-[10px] text-orange-100 leading-tight">
                    {roleInfo.label}
                  </div>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-orange-100" />
              </button>

              {/* Role Switcher Menu */}
              {isDropdownOpen && (
                <div className="absolute right-0 mt-2 w-72 bg-white rounded-xl shadow-2xl border border-slate-200 py-2 z-50">
                  <div className="px-4 py-2 border-b border-slate-100 flex items-center justify-between">
                    <div className="truncate mr-2">
                      <p className="text-xs text-slate-500">Signed in as</p>
                      <p className="text-sm font-bold text-slate-900 truncate">{user?.fullName}</p>
                      <p className="text-xs text-slate-500 truncate">{user?.email}</p>
                      <div className="mt-1 inline-block px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                        ID: {user?.membershipId}
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        setIsDropdownOpen(false);
                        onOpenProfile();
                      }}
                      className="px-2.5 py-1 text-xs bg-blue-50 text-blue-700 rounded-lg font-bold border border-blue-200 hover:bg-blue-100 shrink-0"
                    >
                      Profile
                    </button>
                  </div>

                  {/* Quick Switcher: Student & Admin Panels */}
                  <div className="px-3 py-2 bg-slate-50">
                    <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                      ⚡ Switch Panel (Student / Admin)
                    </p>
                    <div className="space-y-1 max-h-48 overflow-y-auto">
                      {demoAccounts.filter(a => ['MEMBER', 'ADMIN'].includes(a.role)).map(account => (
                        <button
                          key={account.id || account.role}
                          onClick={() => {
                            switchRole(account.id || account.role);
                            setIsDropdownOpen(false);
                            if (['ADMIN', 'SENIOR', 'INVENTORY_MANAGER'].includes(account.role)) setCurrentView('management-dashboard');
                            else setCurrentView('dashboard');
                          }}
                          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                            (user?.id || user?._id) === account.id
                              ? 'bg-blue-600 text-white font-semibold'
                              : 'text-slate-700 hover:bg-slate-200/70'
                          }`}
                        >
                          <div className="flex items-center space-x-2">
                            {account.role === 'MEMBER' ? <Bot className="w-3.5 h-3.5" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                            <span>{account.fullName}</span>
                          </div>
                          <span className={`text-[10px] uppercase font-mono ${(user?.id || user?._id) === account.id ? 'text-blue-100' : 'text-slate-400'}`}>
                            {account.role === 'MEMBER' ? 'Student' : 'Admin'}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="border-t border-slate-100 pt-1">
                    <button
                      onClick={() => {
                        setIsDropdownOpen(false);
                        onOpenLogin();
                      }}
                      className="w-full px-4 py-2 text-left text-xs text-blue-700 font-semibold hover:bg-blue-50 flex items-center space-x-2"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      <span>Sign In with Email &amp; Password</span>
                    </button>
                    <button
                      onClick={() => {
                        logout();
                        setIsDropdownOpen(false);
                      }}
                      className="w-full px-4 py-2 text-left text-xs text-red-600 hover:bg-red-50 flex items-center space-x-2"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Log Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

          </div>

        </div>
      </div>
    </header>
  );
};
export default Navbar;
