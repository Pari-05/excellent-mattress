import React, { useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import {
  createCustomDepartment,
  provisionWorkerAccount,
  renameDepartment,
  safeDeleteDepartment,
  seedDemoDepartmentWorkers,
  setDepartmentActive,
  updateWorkerProfileTransaction,
} from '@mms/shared-firebase';
import { Edit2, Plus, Search, Shield, Trash2, Users, X } from 'lucide-react';
import { ALL_WORKER_PERMISSIONS, DEFAULT_WORKER_PERMISSIONS } from '@mms/shared-constants';
import type { Department, Order, UserProfile, UserRole, WorkerPermission } from '@mms/shared-types';
import { db, firebaseConfig } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import {
  Badge,
  Button,
  Card,
  CardContent,
  DataTable,
  Input,
  Label,
  Modal,
  Select,
} from '@/components/ui/primitives';
import { formatDate } from '@/lib/utils';

type WorkerModuleTab = 'workers' | 'departments';

interface WorkerRow {
  profile: UserProfile;
  assignedCount: number;
  pendingCount: number;
  completedCount: number;
}

export function AdminWorkersView({
  workers,
  departments,
  orders,
}: {
  workers: UserProfile[];
  departments: Department[];
  orders: Order[];
}) {
  const { profile } = useAuth();
  const { toast } = useToast();
  const [tab, setTab] = useState<WorkerModuleTab>('workers');
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedWorker, setSelectedWorker] = useState<UserProfile | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingWorker, setEditingWorker] = useState<UserProfile | null>(null);
  const [newDeptName, setNewDeptName] = useState('');
  const [renamingDept, setRenamingDept] = useState<{ id: string; name: string } | null>(null);
  const [creating, setCreating] = useState(false);

  const activeDepartments = useMemo(() => departments.filter((d) => d.active), [departments]);

  const [form, setForm] = useState({
    displayName: '',
    email: '',
    phone: '',
    employeeCode: '',
    role: 'worker' as UserRole,
    departmentId: '',
    password: '',
    permissions: DEFAULT_WORKER_PERMISSIONS as WorkerPermission[],
  });

  const rows: WorkerRow[] = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workers
      .filter((w) => {
        if (deptFilter !== 'ALL' && w.departmentId !== deptFilter) return false;
        if (statusFilter === 'ACTIVE' && !w.active) return false;
        if (statusFilter === 'INACTIVE' && w.active) return false;
        if (q) {
          const hay = `${w.displayName || ''} ${w.email || ''} ${w.departmentName || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map((w) => {
        const assigned = orders.filter(
          (o) => Array.isArray(o.assignedWorkerIds) && o.assignedWorkerIds.includes(w.uid)
        );
        const pending = assigned.filter(
          (o) => o.orderStatus === 'Open' || o.orderStatus === 'In Production'
        );
        const completed = assigned.filter(
          (o) => o.orderStatus === 'Completed' || o.orderStatus === 'Dispatched'
        );
        return {
          profile: w,
          assignedCount: assigned.length,
          pendingCount: pending.length,
          completedCount: completed.length,
        };
      });
  }, [workers, orders, search, deptFilter, statusFilter]);

  const handleAddDepartment = async () => {
    if (!db || !newDeptName.trim()) return;
    try {
      await createCustomDepartment(db, newDeptName, departments.length + 1);
      setNewDeptName('');
      toast('Department Added', 'Custom department is now available.', 'success');
    } catch (err: unknown) {
      toast('Department Error', err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  const handleRenameDept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!db || !renamingDept) return;
    try {
      await renameDepartment(db, renamingDept.id, renamingDept.name);
      setRenamingDept(null);
      toast('Department Renamed', 'Updated across Firestore.', 'success');
    } catch (err: unknown) {
      toast('Rename Failed', err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  const handleToggleDept = async (d: Department) => {
    if (!db) return;
    await setDepartmentActive(db, d.id, !d.active);
    toast('Department Updated', `${d.name} is now ${!d.active ? 'Active' : 'Inactive'}.`, 'info');
  };

  const handleDeleteDept = async (d: Department) => {
    if (!db) return;
    try {
      await safeDeleteDepartment(db, d.id);
      toast('Department Deleted', `${d.name} removed.`, 'info');
    } catch (err: unknown) {
      toast('Deletion Blocked', err instanceof Error ? err.message : 'Cannot delete', 'error');
    }
  };

  const handleSeedDemoWorkers = async () => {
    if (!db || !profile) return;
    try {
      const count = await seedDemoDepartmentWorkers(db, profile, departments);
      toast(
        'Demo Profiles Ready',
        count > 0
          ? `Created ${count} DEMO worker profiles across departments.`
          : 'All 5 department DEMO profiles already exist.',
        'success'
      );
    } catch (err: unknown) {
      toast('Error', err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  const handleCreateWorker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!db || !firebaseConfig || !profile) return;
    setCreating(true);
    try {
      await provisionWorkerAccount({
        db,
        firebaseConfig,
        actor: profile,
        input: form,
      });
      toast('Account Created', `${form.displayName} can now log in.`, 'success');
      setModalOpen(false);
      setForm({
        displayName: '',
        email: '',
        phone: '',
        employeeCode: '',
        role: 'worker',
        departmentId: '',
        password: '',
        permissions: DEFAULT_WORKER_PERMISSIONS,
      });
    } catch (err: unknown) {
      toast('Creation Failed', err instanceof Error ? err.message : 'Error', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!db || !profile || !editingWorker) return;
    try {
      await updateWorkerProfileTransaction({
        db,
        actor: profile,
        uid: editingWorker.uid,
        updates: {
          displayName: editingWorker.displayName,
          phone: editingWorker.phone,
          departmentId: editingWorker.departmentId,
          permissions: editingWorker.permissions,
          active: editingWorker.active,
        },
      });
      toast('Worker Updated', `${editingWorker.displayName} saved.`, 'success');
      setEditingWorker(null);
    } catch (err: unknown) {
      toast('Update Failed', err instanceof Error ? err.message : 'Error', 'error');
    }
  };

  const toggleActive = async (w: UserProfile) => {
    if (!db || !profile) return;
    await updateWorkerProfileTransaction({
      db,
      actor: profile,
      uid: w.uid,
      updates: { active: !w.active },
    });
    toast('Account Updated', `${w.displayName} is now ${!w.active ? 'Active' : 'Deactivated'}.`, 'info');
  };

  const columns: ColumnDef<WorkerRow, unknown>[] = [
    {
      id: 'worker',
      header: 'Worker',
      cell: ({ row }) => {
        const w = row.original.profile;
        return (
          <div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-900">
                {w.displayName || w.email || 'Worker'}
              </span>
              {w.isDemo && <Badge tone="amber">DEMO</Badge>}
              <Badge tone="blue">{w.role}</Badge>
            </div>
            <p className="text-[11px] text-slate-500">{w.email}</p>
          </div>
        );
      },
    },
    {
      id: 'department',
      header: 'Department',
      cell: ({ row }) => (
        <span className="text-xs font-medium text-slate-700">
          {row.original.profile.departmentName || 'Unassigned'}
        </span>
      ),
    },
    {
      accessorKey: 'assignedCount',
      header: 'Assigned Tasks',
      cell: ({ row }) => <span className="text-xs font-semibold">{row.original.assignedCount}</span>,
    },
    {
      accessorKey: 'pendingCount',
      header: 'Pending Tasks',
      cell: ({ row }) => (
        <span className="text-xs font-semibold text-amber-700">{row.original.pendingCount}</span>
      ),
    },
    {
      accessorKey: 'completedCount',
      header: 'Completed Tasks',
      cell: ({ row }) => (
        <span className="text-xs font-semibold text-emerald-700">
          {row.original.completedCount}
        </span>
      ),
    },
    {
      id: 'status',
      header: 'Account Status',
      cell: ({ row }) => (
        <Badge tone={row.original.profile.active ? 'green' : 'red'}>
          {row.original.profile.active ? 'Active' : 'Inactive'}
        </Badge>
      ),
    },
    {
      id: 'actions',
      header: 'Actions',
      cell: ({ row }) => {
        const w = row.original.profile;
        const perms = Array.isArray(w.permissions) ? w.permissions : [];
        return (
          <div className="flex gap-1.5" onClick={(e) => e.stopPropagation()}>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setEditingWorker({ ...w, permissions: perms })}
            >
              Edit
            </Button>
            <Button size="sm" variant="ghost" onClick={() => toggleActive(w)}>
              {w.active ? 'Deactivate' : 'Activate'}
            </Button>
          </div>
        );
      },
    },
  ];

  const liveSelectedWorker = selectedWorker
    ? workers.find((w) => w.uid === selectedWorker.uid) ?? selectedWorker
    : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Worker &amp; Department Management</h1>
          <p className="text-xs text-slate-500">
            Manage authenticated factory staff, demo profiles, permissions, and departments
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={handleSeedDemoWorkers}>
            <Users className="h-4 w-4" />
            Seed 5 Dept DEMO
          </Button>
          <Button onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Add Worker
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setTab('workers')}
          className={`rounded-md px-3 py-1.5 text-xs font-medium ${
            tab === 'workers'
              ? 'bg-[#2454D6] text-white'
              : 'bg-white text-slate-600 border border-slate-200'
          }`}
        >
          Workers ({workers.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('departments')}
          className={`rounded-md px-3 py-1.5 text-xs font-medium ${
            tab === 'departments'
              ? 'bg-[#2454D6] text-white'
              : 'bg-white text-slate-600 border border-slate-200'
          }`}
        >
          Departments ({departments.length})
        </button>
      </div>

      {tab === 'workers' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-3">
            <div className="relative w-64">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                className="pl-8"
                placeholder="Search worker name or email..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <Select
              className="w-44"
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
            >
              <option value="ALL">All Departments</option>
              {activeDepartments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
            <Select
              className="w-40"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </Select>
          </div>

          <DataTable
            data={rows}
            columns={columns}
            onRowClick={(row) => setSelectedWorker(row.profile)}
          />
        </div>
      )}

      {tab === 'departments' && (
        <Card>
          <CardContent className="space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Factory Departments</h2>
                <p className="text-xs text-slate-500">
                  Active departments sync automatically to all assignment dropdowns
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  className="w-56"
                  placeholder="New custom department"
                  value={newDeptName}
                  onChange={(e) => setNewDeptName(e.target.value)}
                />
                <Button size="sm" onClick={handleAddDepartment}>
                  Add Dept
                </Button>
              </div>
            </div>

            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {departments.map((d) => (
                <div key={d.id} className="flex items-center justify-between px-4 py-3 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-900">{d.name}</span>
                    <Badge tone={d.active ? 'green' : 'neutral'}>
                      {d.active ? 'Active' : 'Inactive'}
                    </Badge>
                    {d.isDefault && <Badge tone="blue">Default</Badge>}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setRenamingDept({ id: d.id, name: d.name })}
                    >
                      <Edit2 className="h-3.5 w-3.5" /> Rename
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => handleToggleDept(d)}>
                      {d.active ? 'Deactivate' : 'Activate'}
                    </Button>
                    {!d.isDefault && (
                      <Button size="sm" variant="ghost" onClick={() => handleDeleteDept(d)}>
                        <Trash2 className="h-3.5 w-3.5 text-red-600" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Worker Details Side Panel */}
      {liveSelectedWorker && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40">
          <div className="h-full w-full max-w-lg overflow-y-auto border-l border-slate-200 bg-white p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold text-slate-900">
                    {liveSelectedWorker.displayName}
                  </h2>
                  {liveSelectedWorker.isDemo && <Badge tone="amber">DEMO</Badge>}
                </div>
                <p className="text-xs text-slate-500">{liveSelectedWorker.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedWorker(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-4 text-xs">
              <div>
                <p className="text-slate-500">Department</p>
                <p className="font-semibold text-slate-900">
                  {liveSelectedWorker.departmentName || 'Unassigned'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Phone</p>
                <p className="font-semibold text-slate-900">{liveSelectedWorker.phone || '-'}</p>
              </div>
              <div>
                <p className="text-slate-500">Status</p>
                <p className="font-semibold text-slate-900">
                  {liveSelectedWorker.active ? 'Active' : 'Inactive'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Joined</p>
                <p className="font-semibold text-slate-900">
                  {formatDate(liveSelectedWorker.joinedAt || liveSelectedWorker.createdAt)}
                </p>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase text-slate-500">
                Permissions ({(liveSelectedWorker.permissions ?? []).length})
              </h3>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(liveSelectedWorker.permissions ?? []).map((p) => (
                  <Badge key={p} tone="blue">
                    <Shield className="mr-1 h-3 w-3" />
                    {p}
                  </Badge>
                ))}
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase text-slate-500">
                Assigned Orders
              </h3>
              <div className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200 text-xs">
                {orders
                  .filter(
                    (o) =>
                      Array.isArray(o.assignedWorkerIds) &&
                      o.assignedWorkerIds.includes(liveSelectedWorker.uid)
                  )
                  .map((o) => (
                    <div key={o.id} className="flex justify-between p-3">
                      <span className="font-semibold text-blue-700">{o.orderNumber}</span>
                      <span>{o.productionStage}</span>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create Worker Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Worker / Staff Account">
        <form onSubmit={handleCreateWorker} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <Label>Full Name *</Label>
              <Input
                required
                value={form.displayName}
                onChange={(e) => setForm({ ...form, displayName: e.target.value })}
              />
            </div>
            <div>
              <Label>Email *</Label>
              <Input
                required
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div>
              <Label>Phone Number</Label>
              <Input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
            <div>
              <Label>Employee Code</Label>
              <Input
                value={form.employeeCode}
                onChange={(e) => setForm({ ...form, employeeCode: e.target.value })}
                placeholder="WRK-001"
              />
            </div>
            <div>
              <Label>Initial Password *</Label>
              <Input
                required
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="Min 8 characters"
              />
            </div>
            <div>
              <Label>Role</Label>
              <Select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}
              >
                <option value="worker">Worker</option>
                <option value="manager">Manager</option>
                <option value="admin">Admin</option>
              </Select>
            </div>
            <div className="md:col-span-2">
              <Label>Department</Label>
              <Select
                value={form.departmentId}
                onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
              >
                <option value="">-- Select Department --</option>
                {activeDepartments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label>Permissions</Label>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {ALL_WORKER_PERMISSIONS.map((perm) => (
                <label
                  key={perm.key}
                  className="flex items-start gap-2 rounded border border-slate-200 p-2 text-xs"
                >
                  <input
                    type="checkbox"
                    checked={form.permissions.includes(perm.key)}
                    onChange={(e) => {
                      setForm((prev) => ({
                        ...prev,
                        permissions: e.target.checked
                          ? [...prev.permissions, perm.key]
                          : prev.permissions.filter((p) => p !== perm.key),
                      }));
                    }}
                  />
                  <span>
                    <strong className="block text-slate-800">{perm.label}</strong>
                    <span className="text-[11px] text-slate-500">{perm.description}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={creating}>
              {creating ? 'Creating...' : 'Create Account'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Worker Modal */}
      <Modal
        open={Boolean(editingWorker)}
        onClose={() => setEditingWorker(null)}
        title={`Edit Worker: ${editingWorker?.displayName || ''}`}
      >
        {editingWorker && (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <Label>Full Name</Label>
                <Input
                  value={editingWorker.displayName}
                  onChange={(e) =>
                    setEditingWorker({ ...editingWorker, displayName: e.target.value })
                  }
                />
              </div>
              <div>
                <Label>Phone</Label>
                <Input
                  value={editingWorker.phone || ''}
                  onChange={(e) => setEditingWorker({ ...editingWorker, phone: e.target.value })}
                />
              </div>
              <div className="md:col-span-2">
                <Label>Department</Label>
                <Select
                  value={editingWorker.departmentId || ''}
                  onChange={(e) =>
                    setEditingWorker({ ...editingWorker, departmentId: e.target.value })
                  }
                >
                  <option value="">-- Select Department --</option>
                  {activeDepartments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Permissions</Label>
              <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                {ALL_WORKER_PERMISSIONS.map((perm) => (
                  <label
                    key={perm.key}
                    className="flex items-start gap-2 rounded border border-slate-200 p-2 text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={editingWorker.permissions.includes(perm.key)}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? [...editingWorker.permissions, perm.key]
                          : editingWorker.permissions.filter((p) => p !== perm.key);
                        setEditingWorker({ ...editingWorker, permissions: next });
                      }}
                    />
                    <span className="font-medium text-slate-800">{perm.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditingWorker(null)}>
                Cancel
              </Button>
              <Button type="submit">Save Changes</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Rename Department Modal */}
      <Modal
        open={Boolean(renamingDept)}
        onClose={() => setRenamingDept(null)}
        title="Rename Department"
      >
        {renamingDept && (
          <form onSubmit={handleRenameDept} className="space-y-3">
            <Label>Department Name</Label>
            <Input
              value={renamingDept.name}
              onChange={(e) => setRenamingDept({ ...renamingDept, name: e.target.value })}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setRenamingDept(null)}>
                Cancel
              </Button>
              <Button type="submit">Save Name</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
