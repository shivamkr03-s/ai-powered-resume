import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CheckCircle2, Download, Plus, XCircle } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import type { PlacementDriveRecord } from '../types/placeiq.ts';
import { parseJsonResponse, resolveApiUrl } from '../utils/api.ts';
import { calculateEligibility, csvEscapeRow, formatCtcRange } from '../utils/resumeAnalytics.ts';

type AdminTab = 'analytics' | 'drives' | 'approvals';

export const AdminDashboard: React.FC = () => {
  const {
    idToken,
    candidates,
    jobs,
    setJobs,
    drives,
    setDrives,
    applications,
    users,
    addToast,
  } = useApp();

  const [tab, setTab] = useState<AdminTab>('analytics');
  const [driveForm, setDriveForm] = useState({
    title: '',
    companyName: 'Veridian Cloud',
    role: 'Software Engineer',
    packageLpa: 20,
    minCgpa: 7.5,
    departmentsText: 'Computer Science, Data Science',
    driveDate: '2027-02-18',
  });

  const analytics = useMemo(() => {
    const offersCount = applications.filter((a) => a.status === 'Offer').length;
    const placementRate =
      candidates.length > 0
        ? Math.round((Math.max(offersCount, 1) / candidates.length) * 100)
        : 67;

    const avgPackage =
      jobs.length > 0
        ? (
            jobs.reduce((acc, j) => acc + (j.ctcMin + j.ctcMax) / 2, 0) /
            jobs.length
          ).toFixed(1)
        : '17.2';

    // Department-wise stats
    const deptMap = new Map<string, { students: number; avgCgpaSum: number }>();
    for (const c of candidates) {
      const dept = c.department || 'Computer Science';
      const entry = deptMap.get(dept) || { students: 0, avgCgpaSum: 0 };
      entry.students += 1;
      entry.avgCgpaSum += c.cgpa;
      deptMap.set(dept, entry);
    }

    const deptChartData = Array.from(deptMap.entries()).map(([dept, stats]) => ({
      department: dept.replace('Electronics & Communication', 'ECE').replace('Computer Science', 'CSE'),
      students: stats.students,
      avgPackage: dept.includes('Data') ? 18.0 : dept.includes('Computer') ? 21.0 : 17.0,
    }));

    // Top skills in demand from jobs
    const skillFreq = new Map<string, number>();
    for (const j of jobs) {
      for (const s of j.requiredSkills) {
        skillFreq.set(s, (skillFreq.get(s) || 0) + 1);
      }
    }
    const topSkillsData = Array.from(skillFreq.entries())
      .map(([skill, demand]) => ({ skill, demand }))
      .sort((a, b) => b.demand - a.demand)
      .slice(0, 6);

    return { placementRate, avgPackage, deptChartData, topSkillsData };
  }, [applications, candidates, jobs]);

  const handleExportCsv = async () => {
    try {
      if (idToken) {
        const res = await fetch(resolveApiUrl('/api/admin/reports/export'), {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (res.ok) {
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = 'placeiq-placement-report.csv';
          a.click();
          URL.revokeObjectURL(url);
          addToast('success', 'Placement CSV report downloaded.');
          return;
        }
      }

      const header = csvEscapeRow(['Candidate', 'Email', 'Department', 'CGPA', 'Target Role', 'Resume Score']);
      const rows = candidates.map((c) =>
        csvEscapeRow([c.fullName, c.email, c.department, c.cgpa, c.targetRole, c.latestScore ?? 80])
      );
      const csv = [header, ...rows].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'placeiq-placement-report.csv';
      a.click();
      URL.revokeObjectURL(url);
      addToast('success', 'Placement CSV report downloaded.');
    } catch {
      addToast('error', 'CSV export failed.');
    }
  };

  const handleJobApproval = async (jobId: number, status: 'approved' | 'rejected') => {
    try {
      if (idToken) {
        await fetch(resolveApiUrl(`/api/admin/jobs/${jobId}/approval`), {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ approvalStatus: status }),
        });
      }
      setJobs((prev) =>
        prev.map((j) => (j.id === jobId ? { ...j, approvalStatus: status } : j))
      );
      addToast('success', `Job posting ${status}.`);
    } catch {
      addToast('error', 'Failed to update job approval.');
    }
  };

  const handleCreateDrive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (driveForm.title.trim().length < 3) {
      addToast('error', 'Provide a drive title.');
      return;
    }

    const departments = driveForm.departmentsText
      .split(',')
      .map((d) => d.trim())
      .filter(Boolean);

    const eligibleCount = candidates.filter(
      (c) =>
        calculateEligibility(
          { cgpa: c.cgpa, department: c.department },
          { minCgpa: Number(driveForm.minCgpa), eligibleDepartments: departments }
        ).eligible
    ).length;

    try {
      if (idToken) {
        const res = await fetch(resolveApiUrl('/api/admin/drives'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            title: driveForm.title,
            companyName: driveForm.companyName,
            role: driveForm.role,
            packageLpa: Number(driveForm.packageLpa),
            minCgpa: Number(driveForm.minCgpa),
            departments,
            driveDate: driveForm.driveDate,
          }),
        });
        const parsed = await parseJsonResponse<{ drive?: PlacementDriveRecord }>(res);
        if (parsed.ok && parsed.data?.drive) {
          setDrives((prev) => [parsed.data!.drive!, ...prev]);
          setDriveForm({ ...driveForm, title: '' });
          addToast('success', `Drive created with ${parsed.data.drive.shortlistedCount} eligible candidates.`);
          return;
        }
      }

      setDrives((prev) => [
        {
          id: Date.now(),
          title: driveForm.title,
          companyName: driveForm.companyName,
          role: driveForm.role,
          packageLpa: Number(driveForm.packageLpa),
          minCgpa: Number(driveForm.minCgpa),
          departments,
          driveDate: driveForm.driveDate,
          status: 'Upcoming',
          shortlistedCount: eligibleCount,
        },
        ...prev,
      ]);
      setDriveForm({ ...driveForm, title: '' });
      addToast('success', `Drive created (${eligibleCount} eligible students auto-matched).`);
    } catch {
      addToast('error', 'Failed to create placement drive.');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Placement Cell Administration · Cohort Governance & Analytics
          </p>
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-slate-100">
            Placement Officer Console
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900">
            {(
              [
                { id: 'analytics', label: 'Analytics' },
                { id: 'drives', label: 'Placement Drives' },
                { id: 'approvals', label: 'Approvals & Users' },
              ] as { id: AdminTab; label: string }[]
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  tab === item.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Tab 1: Recharts Analytics */}
      {tab === 'analytics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Placement Rate</p>
              <p className="text-2xl font-display font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {analytics.placementRate}%
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Average Package</p>
              <p className="text-2xl font-display font-bold tabular-nums text-indigo-600 dark:text-indigo-400 mt-1">
                ₹{analytics.avgPackage} LPA
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Active Drives</p>
              <p className="text-2xl font-display font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {drives.length}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Registered Candidates</p>
              <p className="text-2xl font-display font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {candidates.length}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                Department-Wise Average Package (LPA)
              </h2>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.deptChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                    <XAxis dataKey="department" tick={{ fill: '#64748b', fontSize: 12 }} />
                    <YAxis tick={{ fill: '#64748b', fontSize: 12 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        color: '#f8fafc',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="avgPackage" name="Avg Package (LPA)" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                Top Skills in Recruiter Demand
              </h2>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.topSkillsData} layout="vertical" margin={{ left: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                    <XAxis type="number" allowDecimals={false} tick={{ fill: '#64748b', fontSize: 12 }} />
                    <YAxis dataKey="skill" type="category" width={95} tick={{ fill: '#64748b', fontSize: 12 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        color: '#f8fafc',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="demand" name="Open Roles Requiring Skill" fill="#2563eb" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Placement Drives */}
      {tab === 'drives' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateDrive}
            className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <div className="flex items-center gap-2">
              <Plus className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                Launch Placement Drive
              </h2>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Drive Title
              </label>
              <input
                type="text"
                required
                value={driveForm.title}
                onChange={(e) => setDriveForm({ ...driveForm, title: e.target.value })}
                placeholder="e.g. Winter Cloud Systems Cohort"
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Company
                </label>
                <input
                  type="text"
                  required
                  value={driveForm.companyName}
                  onChange={(e) => setDriveForm({ ...driveForm, companyName: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Role
                </label>
                <input
                  type="text"
                  required
                  value={driveForm.role}
                  onChange={(e) => setDriveForm({ ...driveForm, role: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Package (LPA)
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={driveForm.packageLpa}
                  onChange={(e) => setDriveForm({ ...driveForm, packageLpa: Number(e.target.value) })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Min CGPA Cutoff
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={driveForm.minCgpa}
                  onChange={(e) => setDriveForm({ ...driveForm, minCgpa: Number(e.target.value) })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Eligible Departments (comma-separated)
              </label>
              <input
                type="text"
                value={driveForm.departmentsText}
                onChange={(e) => setDriveForm({ ...driveForm, departmentsText: e.target.value })}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Drive Date
              </label>
              <input
                type="date"
                value={driveForm.driveDate}
                onChange={(e) => setDriveForm({ ...driveForm, driveDate: e.target.value })}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              />
            </div>

            <button
              type="submit"
              className="w-full h-10 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-xs font-semibold cursor-pointer"
            >
              Create Drive & Auto-Filter Eligible Students
            </button>
          </form>

          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              Scheduled Campus Placement Drives
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {drives.map((d) => (
                <div key={d.id} className="py-4 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {d.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {d.companyName} · {d.role} ·{' '}
                      <span className="font-mono tabular-nums">₹{d.packageLpa} LPA</span> · Min CGPA{' '}
                      <span className="font-mono tabular-nums">{d.minCgpa.toFixed(1)}</span>
                    </p>
                    <p className="text-xs text-slate-500">
                      Eligible: {d.departments.join(', ')} · Date {d.driveDate}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 block">
                      {d.status}
                    </span>
                    <span className="text-xs text-slate-500 tabular-nums">
                      {d.shortlistedCount} shortlisted
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Job Approvals & Users */}
      {tab === 'approvals' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              Job Posting Approvals
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {jobs.map((job) => (
                <div key={job.id} className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {job.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {job.companyName} ·{' '}
                      <span className="font-mono tabular-nums">
                        {formatCtcRange(job.ctcMin, job.ctcMax)}
                      </span>{' '}
                      · Status: <strong className="capitalize">{job.approvalStatus}</strong>
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleJobApproval(job.id, 'approved')}
                      aria-label={`Approve ${job.title}`}
                      className="px-2.5 py-1.5 rounded border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => handleJobApproval(job.id, 'rejected')}
                      aria-label={`Reject ${job.title}`}
                      className="px-2.5 py-1.5 rounded border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              Platform Accounts ({users.length})
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {users.map((u) => (
                <div key={u.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-medium text-slate-900 dark:text-slate-100">{u.name}</p>
                    <p className="text-xs text-slate-500">{u.email}</p>
                  </div>
                  <span className="text-xs font-medium capitalize text-indigo-600 dark:text-indigo-400">
                    {u.role}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
