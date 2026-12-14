import React from 'react';
import { 
  Archive, 
  FileText, 
  LayoutDashboard, 
  UserCheck, 
  Wrench, 
  FolderKanban, 
  BarChart3, 
  ShieldCheck, 
  Info,
  Sliders,
  User,
  Bell,
  LogOut,
  Layers,
  ChevronRight,
  X,
  Users
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export const LeftSidebar = ({ 
  currentView, 
  setCurrentView, 
  isOpen = false, 
  onClose = () => {},
  onOpenProfile = () => {},
  onOpenNotifications = () => {}
}) => {
  const { user, role, logout } = useAuth();

  // Requirement 10: Navigation Menu must include:
  // Home, Components, My Requests, About, Settings, User Profile, Notifications, Logout
  const mainNavItems = [
    {
      id: 'home',
      label: 'Home',
      sublabel: 'Storage Almirah Hub',
      icon: Archive
    },
    {
      id: 'components',
      label: 'Components',
      sublabel: 'All Inventory Catalog',
      icon: Layers
    },
    {
      id: 'my-requests',
      label: 'My Requests',
      sublabel: 'Status & Timeline',
      icon: FileText
    },
    {
      id: 'about',
      label: 'About',
      sublabel: 'Lab 304 Facilities',
      icon: Info
    },
    {
      id: 'settings',
      label: 'Settings',
      sublabel: 'Reminders & Alerts',
      icon: Sliders
    }
  ];

  // Admin Panel (Only two panels in system: Student & Admin)
  const isManagementRole = ['ADMIN', 'SENIOR', 'INVENTORY_MANAGER'].includes(role);
  const portalItems = [];

  if (isManagementRole) {
    portalItems.push({
      id: 'management-dashboard',
      label: 'Admin Dashboard',
      badge: 'Admin',
      icon: ShieldCheck,
      badgeColor: 'bg-[#9E2B11] text-orange-100 border-[#82220D]'
    });
  }

  return (
    <>
      {/* Mobile Backdrop Overlay */}
      {isOpen && (
        <div 
          onClick={onClose} 
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 lg:hidden"
        />
      )}

      {/* Sidebar Container */}
      <aside 
        className={`fixed lg:sticky top-16 left-0 h-[calc(100vh-4rem)] w-64 bg-[#C83E1B] border-r border-[#A22F12] flex flex-col justify-between shrink-0 z-50 transition-transform duration-300 ease-in-out ${
          isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Navigation List */}
        <div className="p-4 space-y-5 overflow-y-auto">
          
          {/* Mobile Header Close */}
          <div className="flex items-center justify-between pb-2 border-b border-[#A22F12] lg:hidden">
            <span className="text-xs font-bold tracking-wider text-orange-100 uppercase">Navigation Menu</span>
            <button 
              onClick={onClose}
              className="p-1 rounded-md text-orange-100 hover:text-white hover:bg-[#A22F12]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* MAIN MENU (Requirement 10) */}
          <div>
            <div className="px-3 mb-2 flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-orange-100">
                Menu Navigation
              </span>
              <span className="text-[10px] text-orange-200 font-mono">Lab 304</span>
            </div>

            <nav className="space-y-1">
              {mainNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = currentView === item.id;

                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setCurrentView(item.id);
                      onClose();
                    }}
                    className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all group ${
                      isActive
                        ? 'bg-[#9E2B11] text-white border border-white/25 shadow-md font-bold'
                        : 'text-orange-50 hover:text-white hover:bg-[#A22F12]/70'
                    }`}
                  >
                    <div className="flex items-center space-x-3 truncate">
                      <Icon className={`w-4 h-4 shrink-0 transition-transform group-hover:scale-110 ${
                        isActive ? 'text-white' : 'text-orange-200 group-hover:text-white'
                      }`} />
                      <div className="text-left truncate">
                        <div className="truncate">{item.label}</div>
                      </div>
                    </div>

                    {isActive && <ChevronRight className="w-3.5 h-3.5 text-white/90 shrink-0" />}
                  </button>
                );
              })}

              {/* Requirement 10: Notifications Button */}
              <button
                onClick={() => {
                  onOpenNotifications();
                  onClose();
                }}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold text-orange-50 hover:text-white hover:bg-[#A22F12]/70 transition-all group"
              >
                <div className="flex items-center space-x-3 truncate">
                  <Bell className="w-4 h-4 shrink-0 text-orange-200 group-hover:text-white transition-transform group-hover:scale-110" />
                  <span>Notifications</span>
                </div>
              </button>

              {/* Requirement 10: User Profile Button */}
              <button
                onClick={() => {
                  onOpenProfile();
                  onClose();
                }}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold text-orange-50 hover:text-white hover:bg-[#A22F12]/70 transition-all group"
              >
                <div className="flex items-center space-x-3 truncate">
                  <User className="w-4 h-4 shrink-0 text-orange-200 group-hover:text-white transition-transform group-hover:scale-110" />
                  <span>User Profile</span>
                </div>
              </button>
            </nav>
          </div>

          {/* PRIVILEGED ADMIN PANEL */}
          {portalItems.length > 0 && (
            <div className="pt-2 border-t border-[#A22F12]">
              <div className="px-3 mb-2 flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-orange-100">
                  Admin Panel
                </span>
              </div>

              <nav className="space-y-1">
                {portalItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = currentView === item.id || (item.id === 'management-dashboard' && ['management-dashboard', 'senior-portal', 'admin-portal'].includes(currentView));

                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        setCurrentView(item.id);
                        onClose();
                      }}
                      className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all group ${
                        isActive
                          ? 'bg-[#9E2B11] text-white border border-white/25 shadow-md font-bold'
                          : 'text-orange-50 hover:text-white hover:bg-[#A22F12]/70'
                      }`}
                    >
                      <div className="flex items-center space-x-3 truncate">
                        <Icon className={`w-4 h-4 shrink-0 transition-transform group-hover:scale-110 ${
                          isActive ? 'text-white' : 'text-orange-200 group-hover:text-white'
                        }`} />
                        <span className="truncate">{item.label}</span>
                      </div>

                      {item.badge && (
                        <span className={`text-[10px] px-1.5 py-0.5 rounded-md border font-mono shrink-0 ${
                          isActive ? 'bg-white/20 text-white border-white/30' : item.badgeColor
                        }`}>
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>
          )}

          {/* Quick Laboratory Status Panel */}
          <div className="p-3.5 rounded-2xl bg-[#A22F12]/80 border border-[#82220D] space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400"></span>
                </span>
                <span className="text-xs font-bold text-white">Lab 304 Operational</span>
              </div>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-100 border border-emerald-400/30 font-mono">
                Open
              </span>
            </div>
            <p className="text-[10px] text-orange-100 leading-tight">
              Hours: 9:00 AM – 7:00 PM &bull; Central Electronics Storage
            </p>
          </div>

        </div>

        {/* User Card & Logout at Bottom of Sidebar (Requirement 10) */}
        <div className="p-3 border-t border-[#A22F12] bg-[#9E2B11]/90 space-y-2">
          <div 
            onClick={onOpenProfile}
            className="flex items-center space-x-3 p-1.5 rounded-xl hover:bg-[#82220D] cursor-pointer transition-colors"
          >
            <div className="w-8 h-8 rounded-xl bg-[#C83E1B] border border-white/25 flex items-center justify-center text-white text-xs font-bold shadow-sm shrink-0">
              {user?.fullName?.charAt(0) || 'U'}
            </div>
            <div className="truncate flex-1">
              <div className="text-xs font-bold text-white truncate leading-tight">
                {user?.fullName || 'Student'}
              </div>
              <div className="text-[10px] text-orange-100 font-mono leading-tight">
                {user?.membershipId || 'ROBO-2026-042'}
              </div>
            </div>
          </div>

          {/* Requirement 10: Logout */}
          <button
            onClick={logout}
            className="w-full flex items-center space-x-2 px-3 py-1.5 text-xs text-orange-100 hover:text-white hover:bg-[#82220D] rounded-xl font-semibold transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Logout</span>
          </button>
        </div>

      </aside>
    </>
  );
};

export default LeftSidebar;
