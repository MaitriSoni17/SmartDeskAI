import React, { useEffect, useState } from 'react';
import { History, Pencil, Plus, Shield, Trash2, UserPlus, Users, X } from 'lucide-react';
import type {
  AgentDirectoryEntry,
  SupportCategory,
  SupportDepartment,
  TicketHistoryEntry,
  UserDepartment,
  UserProfile,
  UserRole,
} from '../models/types';
import { smartDeskService } from '../services/FirestoreSmartDeskService';
import { seedSampleDataManually } from '../services/authService';

interface GovernanceViewProps {
  user: UserProfile;
  usersList: UserProfile[];
  directory: AgentDirectoryEntry[];
  categories: SupportCategory[];
  ticketHistory: TicketHistoryEntry[];
}

const ROLES: UserRole[] = ['End Employee', 'Support Team Member', 'Support Admin', 'Administrator'];
const USER_DEPTS: UserDepartment[] = ['Engineering', 'Finance', 'Operations', 'IT', 'HR', 'Administration'];

export const GovernanceView: React.FC<GovernanceViewProps> = ({
  user,
  usersList,
  directory,
  categories,
  ticketHistory,
}) => {
  const [tab, setTab] = useState<'users' | 'categories' | 'history' | 'rbac'>('users');

  // Add User state
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('End Employee');
  const [newDept, setNewDept] = useState<UserDepartment>('IT');
  const [newJobTitle, setNewJobTitle] = useState('');
  const [newLocation, setNewLocation] = useState('Seattle, WA');
  const [userBusy, setUserBusy] = useState(false);
  const [userMsg, setUserMsg] = useState<string | null>(null);
  const [userErr, setUserErr] = useState<string | null>(null);

  // Edit & Delete User state
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('End Employee');
  const [editDept, setEditDept] = useState<UserDepartment>('IT');
  const [editJobTitle, setEditJobTitle] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editIsActive, setEditIsActive] = useState(true);
  const [editBusy, setEditBusy] = useState(false);
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);
  const [deleteBusyUid, setDeleteBusyUid] = useState<string | null>(null);

  // Category state
  const [catName, setCatName] = useState('');
  const [catDept, setCatDept] = useState<SupportDepartment>('IT');
  const [catDesc, setCatDesc] = useState('');
  const [catAgentId, setCatAgentId] = useState('');
  const [catTargetHours, setCatTargetHours] = useState(4);
  const [catBusy, setCatBusy] = useState(false);
  const [catErr, setCatErr] = useState<string | null>(null);

  // History filter
  const [historySearch, setHistorySearch] = useState('');
  const [seedBusy, setSeedBusy] = useState(false);

  if (user.role !== 'Administrator') {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-8 text-center">
        <h2 className="text-base font-semibold text-slate-900">Administrator Access Required</h2>
        <p className="mt-1 text-xs text-slate-500">
          Governance, User Provisioning, and Ticket History are restricted to Administrator accounts.
        </p>
      </div>
    );
  }

  const supportRoster = directory.filter(
    (d) =>
      d.isActive &&
      d.department === catDept &&
      (d.role === 'Support Team Member' || d.role === 'Support Admin')
  );

  const handleProvisionUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserErr(null);
    setUserMsg(null);
    setUserBusy(true);
    try {
      const created = await smartDeskService.provisionUserByAdmin({
        displayName: newName,
        email: newEmail,
        password: newPassword,
        role: newRole,
        department: newDept,
        jobTitle: newJobTitle,
        location: newLocation,
      });
      setUserMsg(`Provisioned ${created.displayName} (${created.role}). Immediately active in directory.`);
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setNewJobTitle('');
    } catch (err) {
      setUserErr(err instanceof Error ? err.message : 'Failed to provision user.');
    } finally {
      setUserBusy(false);
    }
  };

  useEffect(() => {
    if (!editingUser) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditingUser(null);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [editingUser]);

  const openEditUserModal = (target: UserProfile) => {
    setUserErr(null);
    setUserMsg(null);
    setEditingUser(target);
    setEditName(target.displayName);
    setEditRole(target.role);
    setEditDept(target.department);
    setEditJobTitle(target.jobTitle || '');
    setEditLocation(target.location || '');
    setEditIsActive(target.isActive);
  };

  const handleSaveUserEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setUserErr(null);
    setUserMsg(null);
    setEditBusy(true);
    try {
      await smartDeskService.updateUserByAdmin(editingUser, {
        displayName: editName.trim() || editingUser.displayName,
        role: editRole,
        department: editDept,
        jobTitle: editJobTitle.trim(),
        location: editLocation.trim(),
        isActive: editIsActive,
      });
      setUserMsg(`Updated ${editName.trim() || editingUser.displayName} (${editRole}).`);
      setEditingUser(null);
    } catch (err) {
      setUserErr(err instanceof Error ? err.message : 'Failed to update employee details.');
    } finally {
      setEditBusy(false);
    }
  };

  const handleDeleteUser = async (target: UserProfile) => {
    setUserErr(null);
    setUserMsg(null);
    setDeleteBusyUid(target.uid);
    try {
      await smartDeskService.deleteUserByAdmin(target, user);
      setUserMsg(`Deleted account for ${target.displayName} (${target.email}).`);
      setConfirmDeleteUid(null);
    } catch (err) {
      setUserErr(err instanceof Error ? err.message : 'Failed to delete employee account.');
    } finally {
      setDeleteBusyUid(null);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setCatErr(null);
    setCatBusy(true);
    try {
      const chosenAgent =
        supportRoster.find((a) => a.uid === catAgentId) ??
        supportRoster.find((a) => a.role === 'Support Admin') ??
        supportRoster[0];
      await smartDeskService.saveSupportCategory({
        name: catName,
        department: catDept,
        description: catDesc,
        defaultAgentId: chosenAgent?.uid || '',
        defaultAgentName: chosenAgent?.displayName || 'Unassigned',
        targetResponseHours: Number(catTargetHours),
        isActive: true,
      });
      setCatName('');
      setCatDesc('');
    } catch (err) {
      setCatErr(err instanceof Error ? err.message : 'Failed to save category.');
    } finally {
      setCatBusy(false);
    }
  };

  const filteredHistory = ticketHistory.filter((h) => {
    if (!historySearch.trim()) return true;
    const q = historySearch.toLowerCase();
    return `${h.ticketLookup} ${h.action} ${h.oldValue} ${h.newValue} ${h.changedBy}`
      .toLowerCase()
      .includes(q);
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Platform Governance</h1>
          <p className="text-xs text-slate-500 mt-1">
            Administrator Console · User Provisioning, Support Categories, RBAC Matrix, and Ticket History
          </p>
        </div>

        {categories.length === 0 && ticketHistory.length === 0 && (
          <button
            type="button"
            disabled={seedBusy}
            onClick={async () => {
              setUserErr(null);
              setUserMsg(null);
              setSeedBusy(true);
              try {
                await seedSampleDataManually(user);
                setUserMsg('Starter sample categories, Knowledge Base guides, and tickets loaded.');
              } catch (err) {
                setUserErr(err instanceof Error ? err.message : 'Unable to load sample data.');
              } finally {
                setSeedBusy(false);
              }
            }}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-60"
          >
            {seedBusy ? 'Loading Sample Data...' : 'Load Starter Sample Data'}
          </button>
        )}
      </div>

      {/* Segmented Navigation */}
      <div className="bg-white border border-slate-200 rounded-lg p-1.5 inline-flex flex-wrap gap-1">
        <button
          type="button"
          onClick={() => setTab('users')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors ${
            tab === 'users' ? 'bg-slate-100 text-slate-900' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          Users &amp; Roles ({usersList.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('categories')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors ${
            tab === 'categories' ? 'bg-slate-100 text-slate-900' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Support Categories ({categories.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('history')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors ${
            tab === 'history' ? 'bg-slate-100 text-slate-900' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          Ticket History ({ticketHistory.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('rbac')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors ${
            tab === 'rbac' ? 'bg-slate-100 text-slate-900' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Shield className="w-3.5 h-3.5" />
          RBAC Matrix
        </button>
      </div>

      {/* 1. User & Role Management */}
      {tab === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={handleProvisionUser}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-3.5"
          >
            <div className="flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[#0F6CBD]" />
              <h2 className="text-sm font-semibold text-slate-900">Provision Account</h2>
            </div>
            <p className="text-xs text-slate-500">
              Create End Employee, Support Admin, and Support Team Member accounts with email and password sign-in.
            </p>

            {userErr && (
              <div className="p-2.5 bg-red-50 border border-red-200 rounded text-xs text-red-700">
                {userErr}
              </div>
            )}
            {userMsg && (
              <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded text-xs text-emerald-800">
                {userMsg}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Display Name</label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Morgan Ellis"
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Corporate Email</label>
              <input
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="morgan.ellis@company.com"
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Initial Password</label>
              <input
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
                <select
                  value={newDept}
                  onChange={(e) => setNewDept(e.target.value as UserDepartment)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                >
                  {USER_DEPTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Job Title</label>
                <input
                  type="text"
                  value={newJobTitle}
                  onChange={(e) => setNewJobTitle(e.target.value)}
                  placeholder="IT Specialist"
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Location</label>
                <input
                  type="text"
                  value={newLocation}
                  onChange={(e) => setNewLocation(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={userBusy}
              className="w-full py-2 px-4 text-xs font-semibold text-white bg-[#0F6CBD] hover:bg-[#0c5aa0] rounded-md disabled:opacity-60"
            >
              {userBusy ? 'Provisioning...' : 'Add User Account'}
            </button>
          </form>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Managed Directory Accounts</h2>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {usersList.length} Accounts
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-500">
                    <th className="py-2.5 px-4">Name &amp; Email</th>
                    <th className="py-2.5 px-3">Department</th>
                    <th className="py-2.5 px-3">Role</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {usersList.map((u) => {
                    const isSelf = u.uid === user.uid;
                    const isConfirming = confirmDeleteUid === u.uid;
                    const isDeleting = deleteBusyUid === u.uid;
                    return (
                      <tr key={u.uid} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4">
                          <p className="font-medium text-slate-900">
                            {u.displayName}
                            {isSelf && (
                              <span className="ml-1.5 text-[10px] font-semibold text-[#0F6CBD]">(You)</span>
                            )}
                          </p>
                          <p className="text-[11px] text-slate-500 font-mono">{u.email}</p>
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">
                          <p>{u.department} · {u.jobTitle || 'Staff'}</p>
                          {u.location && (
                            <p className="text-[11px] text-slate-400">{u.location}</p>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <select
                            aria-label={`Change role for ${u.displayName}`}
                            value={u.role}
                            onChange={(e) =>
                              smartDeskService.updateUserByAdmin(u, { role: e.target.value as UserRole })
                            }
                            className="px-2 py-1 text-xs bg-white border border-slate-300 rounded"
                          >
                            {ROLES.map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5 px-3">
                          <button
                            type="button"
                            onClick={() =>
                              smartDeskService.updateUserByAdmin(u, { isActive: !u.isActive })
                            }
                            className={`px-2.5 py-1 text-[11px] font-medium rounded border ${
                              u.isActive
                                ? 'text-emerald-700 border-emerald-200 bg-emerald-50'
                                : 'text-slate-500 border-slate-200 bg-slate-100'
                            }`}
                          >
                            {u.isActive ? 'Active' : 'Disabled'}
                          </button>
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          {isConfirming ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => handleDeleteUser(u)}
                                className="px-2 py-1 text-[11px] font-semibold text-white bg-red-600 hover:bg-red-700 rounded disabled:opacity-60"
                              >
                                {isDeleting ? 'Deleting...' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => setConfirmDeleteUid(null)}
                                className="px-2 py-1 text-[11px] font-medium text-slate-600 bg-white border border-slate-300 hover:bg-slate-50 rounded"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditUserModal(u)}
                                className="p-1.5 text-slate-500 hover:text-[#0F6CBD] hover:bg-slate-100 rounded"
                                aria-label={`Edit ${u.displayName}`}
                                title="Edit employee details"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={isSelf}
                                onClick={() => setConfirmDeleteUid(u.uid)}
                                className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded disabled:opacity-30 disabled:pointer-events-none"
                                aria-label={`Delete ${u.displayName}`}
                                title={isSelf ? 'Cannot delete active session user' : 'Delete employee'}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Edit Employee Details Modal */}
      {editingUser && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Edit Employee Details"
        >
          <form
            onSubmit={handleSaveUserEdit}
            className="w-full max-w-md bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Edit Employee Details</h3>
                <p className="text-[11px] text-slate-500 font-mono">{editingUser.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                aria-label="Close edit modal"
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Display Name</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
                  <select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value as UserRole)}
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
                  <select
                    value={editDept}
                    onChange={(e) => setEditDept(e.target.value as UserDepartment)}
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {USER_DEPTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Job Title</label>
                  <input
                    type="text"
                    value={editJobTitle}
                    onChange={(e) => setEditJobTitle(e.target.value)}
                    placeholder="e.g. Support Specialist"
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Location</label>
                  <input
                    type="text"
                    value={editLocation}
                    onChange={(e) => setEditLocation(e.target.value)}
                    placeholder="e.g. Seattle, WA"
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs font-medium text-slate-700">Account Status</span>
                <button
                  type="button"
                  onClick={() => setEditIsActive((prev) => !prev)}
                  className={`px-3 py-1 text-xs font-medium rounded border ${
                    editIsActive
                      ? 'text-emerald-700 border-emerald-200 bg-emerald-50'
                      : 'text-slate-600 border-slate-300 bg-slate-100'
                  }`}
                >
                  {editIsActive ? 'Active' : 'Disabled'}
                </button>
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={editBusy}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-[#0F6CBD] hover:bg-[#0c5aa0] rounded-md disabled:opacity-60"
              >
                {editBusy ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 2. Support Categories */}
      {tab === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={handleAddCategory}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-3.5"
          >
            <div className="flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#0F6CBD]" />
              <h2 className="text-sm font-semibold text-slate-900">New Support Category</h2>
            </div>

            {catErr && (
              <div className="p-2.5 bg-red-50 border border-red-200 rounded text-xs text-red-700">
                {catErr}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category Name</label>
              <input
                type="text"
                required
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="e.g. Cloud Infrastructure"
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
                <select
                  value={catDept}
                  onChange={(e) => {
                    setCatDept(e.target.value as SupportDepartment);
                    setCatAgentId('');
                  }}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                >
                  <option value="IT">IT</option>
                  <option value="HR">HR</option>
                  <option value="Administration">Administration</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Target Response (hrs)
                </label>
                <input
                  type="number"
                  min={1}
                  max={720}
                  value={catTargetHours}
                  onChange={(e) => setCatTargetHours(Number(e.target.value))}
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Default Agent ({catDept} Support Only)
              </label>
              <select
                value={catAgentId || supportRoster[0]?.uid || ''}
                onChange={(e) => setCatAgentId(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
              >
                {supportRoster.length === 0 ? (
                  <option value="">Unassigned (No {catDept} Support Staff Yet)</option>
                ) : (
                  supportRoster.map((a) => (
                    <option key={a.uid} value={a.uid}>
                      {a.displayName} ({a.role})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
              <textarea
                rows={3}
                required
                value={catDesc}
                onChange={(e) => setCatDesc(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
              />
            </div>

            <button
              type="submit"
              disabled={catBusy}
              className="w-full py-2 px-4 text-xs font-semibold text-white bg-[#0F6CBD] hover:bg-[#0c5aa0] rounded-md disabled:opacity-60"
            >
              {catBusy ? 'Saving...' : 'Create Category'}
            </button>
          </form>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">Configured Support Categories</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-500">
                    <th className="py-2.5 px-4">Category</th>
                    <th className="py-2.5 px-3">Dept</th>
                    <th className="py-2.5 px-3">Default Agent</th>
                    <th className="py-2.5 px-3 text-right">Target Hrs</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {categories.map((cat) => (
                    <tr key={cat.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4">
                        <p className="font-medium text-slate-900">{cat.name}</p>
                        <p className="text-[11px] text-slate-500 line-clamp-1">{cat.description}</p>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">{cat.department}</td>
                      <td className="py-2.5 px-3 text-slate-700">{cat.defaultAgentName}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                        {cat.targetResponseHours}h
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => smartDeskService.deleteSupportCategory(cat.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                          aria-label={`Delete ${cat.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 3. Ticket History (Administrator Only) */}
      {tab === 'history' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Global Ticket History Audit Trail
              </h2>
              <p className="text-[11px] text-slate-500">
                Immutable Firestore audit records accessible exclusively to Administrator.
              </p>
            </div>
            <input
              type="text"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Filter by SD-#, action, actor..."
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-md w-60"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-4">Ticket</th>
                  <th className="py-2.5 px-3">Action</th>
                  <th className="py-2.5 px-3">Old Value</th>
                  <th className="py-2.5 px-3">New Value</th>
                  <th className="py-2.5 px-3">Changed By</th>
                  <th className="py-2.5 px-4 text-right">Changed On</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredHistory.map((h) => (
                  <tr key={h.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono tabular-nums font-semibold text-[#0F6CBD]">
                      {h.ticketLookup}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-900">{h.action}</td>
                    <td className="py-2.5 px-3 text-slate-500 max-w-[180px] truncate">{h.oldValue}</td>
                    <td className="py-2.5 px-3 text-slate-800 max-w-[240px] truncate">{h.newValue}</td>
                    <td className="py-2.5 px-3 text-slate-700">{h.changedBy}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {h.changedOn.slice(0, 16).replace('T', ' ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. RBAC Permissions Matrix */}
      {tab === 'rbac' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              Enforced Role-Based Access Control Matrix
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-4">Capability</th>
                  <th className="py-2.5 px-3">End Employee</th>
                  <th className="py-2.5 px-3">Support Team Member</th>
                  <th className="py-2.5 px-3">Support Admin</th>
                  <th className="py-2.5 px-4">Administrator</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {[
                  ['Ticket Visibility', 'Own submitted only', 'Assigned to self + own', 'Own dept + assigned + own', 'All IT, HR & Admin'],
                  ['Assign / Reassign Tickets', 'No', 'No', 'Own dept Support Team Members only', 'Dept Support Admin / Team Member'],
                  ['Escalate to Critical', 'No', 'No', 'Yes (Own dept / Assigned)', 'Yes (All)'],
                  ['Internal Support Notes', 'Hidden & Blocked', 'Assigned tickets', 'Own dept & assigned tickets', 'All tickets'],
                  ['Knowledge Base Authoring', 'Read Published', 'Draft own dept articles', 'Publish own dept articles', 'Publish All depts'],
                  ['User & Category Provisioning', 'No', 'No', 'No', 'Yes'],
                  ['Ticket History Audit Trail', 'Blocked', 'Blocked', 'Blocked', 'Full Access'],
                ].map((row) => (
                  <tr key={row[0]} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-medium text-slate-900">{row[0]}</td>
                    <td className="py-2.5 px-3 text-slate-600">{row[1]}</td>
                    <td className="py-2.5 px-3 text-slate-600">{row[2]}</td>
                    <td className="py-2.5 px-3 text-slate-600">{row[3]}</td>
                    <td className="py-2.5 px-4 font-medium text-[#0F6CBD]">{row[4]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
