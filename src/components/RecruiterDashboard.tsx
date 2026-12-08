import React, { useMemo, useRef, useState } from 'react';
import { Calendar, Check, FileSpreadsheet, Plus, Search, Upload, X } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import type { JobRecord } from '../types/placeiq.ts';
import { parseJsonResponse, resolveApiUrl } from '../utils/api.ts';
import { extractResumeTextInBrowser } from '../utils/clientFileParser.ts';
import { computeKeywordMatch, filterCandidates, formatCtcRange } from '../utils/resumeAnalytics.ts';

type RecruiterTab = 'jobs' | 'candidates' | 'applicants' | 'bulk';

export const RecruiterDashboard: React.FC = () => {
  const {
    idToken,
    jobs,
    setJobs,
    candidates,
    applications,
    setApplications,
    addToast,
  } = useApp();

  const [tab, setTab] = useState<RecruiterTab>('applicants');

  // Post job form
  const [jobForm, setJobForm] = useState({
    title: '',
    companyName: 'Veridian Cloud',
    location: 'Bengaluru',
    ctcMin: 16,
    ctcMax: 22,
    minCgpa: 7.5,
    skillsText: 'TypeScript, React, PostgreSQL, Docker',
    deadline: '2027-02-15',
    description: '',
  });

  // Candidate search filters
  const [skillFilter, setSkillFilter] = useState('');
  const [minCgpaFilter, setMinCgpaFilter] = useState(0);
  const [locationFilter, setLocationFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Applicant ranking
  const [selectedJobId, setSelectedJobId] = useState<number>(() => jobs[0]?.id || 1);
  const [interviewDraft, setInterviewDraft] = useState<{
    appId: number;
    candidateName: string;
    scheduledAt: string;
    meetingLink: string;
  } | null>(null);

  // Bulk resume screening
  const bulkInputRef = useRef<HTMLInputElement | null>(null);
  const [bulkJd, setBulkJd] = useState(
    'Looking for a Software Development Engineer with TypeScript, React, Node.js, PostgreSQL, Docker, and measurable latency optimization.'
  );
  const [bulkFiles, setBulkFiles] = useState<File[]>([]);
  const [bulkResults, setBulkResults] = useState<
    { fileName: string; matchScore: number; matchedKeywords: string[]; summary: string }[]
  >([]);
  const [bulkLoading, setBulkLoading] = useState(false);

  const filteredCandidates = useMemo(() => {
    return filterCandidates(
      candidates.map((c) => ({ ...c, matchScore: c.latestScore ?? 80 })),
      {
        skill: skillFilter,
        minCgpa: minCgpaFilter,
        location: locationFilter,
        query: searchQuery,
      }
    );
  }, [candidates, skillFilter, minCgpaFilter, locationFilter, searchQuery]);

  const rankedApplicants = useMemo(() => {
    return applications
      .filter((a) => a.jobId === selectedJobId)
      .map((a) => {
        const cand = candidates.find((c) => c.userId === a.candidateId);
        return {
          ...a,
          candidateName: cand?.fullName || 'Candidate',
          department: cand?.department || 'Engineering',
          cgpa: cand?.cgpa ?? 8.0,
          skills: cand?.skills || [],
        };
      })
      .sort((a, b) => b.matchScore - a.matchScore);
  }, [applications, selectedJobId, candidates]);

  const handlePostJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (jobForm.title.trim().length < 3 || jobForm.description.trim().length < 20) {
      addToast('error', 'Enter a job title and description (at least 20 characters).');
      return;
    }

    const requiredSkills = jobForm.skillsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      if (idToken) {
        const res = await fetch(resolveApiUrl('/api/recruiter/jobs'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            title: jobForm.title,
            companyName: jobForm.companyName,
            location: jobForm.location,
            ctcMin: Number(jobForm.ctcMin),
            ctcMax: Number(jobForm.ctcMax),
            minCgpa: Number(jobForm.minCgpa),
            eligibleDepartments: ['All'],
            requiredSkills,
            description: jobForm.description,
            deadline: jobForm.deadline,
          }),
        });
        const parsed = await parseJsonResponse<{ job?: JobRecord }>(res);
        if (parsed.ok && parsed.data?.job) {
          setJobs((prev) => [parsed.data!.job!, ...prev]);
          setJobForm({ ...jobForm, title: '', description: '' });
          addToast('success', 'Job posted and submitted for Placement Cell review.');
          return;
        }
      }

      setJobs((prev) => [
        {
          id: Date.now(),
          title: jobForm.title,
          companyName: jobForm.companyName,
          location: jobForm.location,
          jobType: 'Full-time',
          ctcMin: Number(jobForm.ctcMin),
          ctcMax: Number(jobForm.ctcMax),
          minCgpa: Number(jobForm.minCgpa),
          eligibleDepartments: ['All'],
          requiredSkills,
          description: jobForm.description,
          deadline: jobForm.deadline,
          approvalStatus: 'approved',
        },
        ...prev,
      ]);
      setJobForm({ ...jobForm, title: '', description: '' });
      addToast('success', 'Job posting published.');
    } catch {
      addToast('error', 'Could not publish job.');
    }
  };

  const handleDecision = async (appId: number, status: 'Shortlisted' | 'Rejected') => {
    try {
      if (idToken) {
        await fetch(resolveApiUrl(`/api/applications/${appId}`), {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ status }),
        });
      }
      setApplications((prev) =>
        prev.map((a) => (a.id === appId ? { ...a, status } : a))
      );
      addToast('success', `Applicant marked as ${status}.`);
    } catch {
      addToast('error', 'Failed to update applicant status.');
    }
  };

  const handleScheduleInterview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!interviewDraft) return;
    const targetApp = applications.find((a) => a.id === interviewDraft.appId);
    if (!targetApp) return;

    try {
      if (idToken) {
        await fetch(resolveApiUrl('/api/recruiter/interviews'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            applicationId: targetApp.id,
            jobId: targetApp.jobId,
            candidateId: targetApp.candidateId,
            scheduledAt: interviewDraft.scheduledAt,
            mode: 'Video',
            meetingLink: interviewDraft.meetingLink,
          }),
        });
      }
      setApplications((prev) =>
        prev.map((a) => (a.id === targetApp.id ? { ...a, status: 'Interview' } : a))
      );
      addToast(
        'success',
        `Interview scheduled with ${interviewDraft.candidateName} for ${interviewDraft.scheduledAt}`
      );
      setInterviewDraft(null);
    } catch {
      addToast('error', 'Could not schedule interview.');
    }
  };

  const runBulkScreen = async () => {
    if (bulkJd.trim().length < 20) {
      addToast('error', 'Provide a job description for screening.');
      return;
    }

    setBulkLoading(true);
    try {
      if (idToken && bulkFiles.length > 0) {
        const formData = new FormData();
        formData.append('jobDescription', bulkJd);
        bulkFiles.forEach((f) => formData.append('files', f));
        const res = await fetch(resolveApiUrl('/api/recruiter/bulk-screen'), {
          method: 'POST',
          headers: { Authorization: `Bearer ${idToken}` },
          body: formData,
        });
        const parsed = await parseJsonResponse<{
          results?: { fileName: string; matchScore: number; matchedKeywords: string[]; summary: string }[];
        }>(res);
        if (parsed.ok && parsed.data?.results) {
          setBulkResults(parsed.data.results);
          addToast('success', `Ranked ${parsed.data.results.length} resumes against JD.`);
          setBulkLoading(false);
          return;
        }
      }

      // Client-side extraction + deterministic screening over uploaded PDF/DOCX files or seeded cohort
      if (bulkFiles.length > 0) {
        const extracted = await Promise.all(
          bulkFiles.map(async (f) => ({
            fileName: f.name,
            text: await extractResumeTextInBrowser(f),
          }))
        );
        const scored = extracted
          .map((item) => {
            const match = computeKeywordMatch(item.text || item.fileName, bulkJd);
            return {
              fileName: item.fileName,
              matchScore: match.matchScore,
              matchedKeywords: match.matchedKeywords.slice(0, 6),
              summary:
                match.matchedKeywords.length > 0
                  ? `Matches ${match.matchedKeywords.slice(0, 4).join(', ')}; missing ${match.missingKeywords.slice(0, 3).join(', ') || 'none'}.`
                  : item.text.length >= 40
                    ? 'Limited direct keyword overlap with the job description.'
                    : 'Scanned PDF or short file; review manually or upload a text-based PDF.',
            };
          })
          .sort((a, b) => b.matchScore - a.matchScore);

        setBulkResults(scored);
        addToast('success', `Screened and ranked ${scored.length} uploaded resumes.`);
        return;
      }

      const jdLower = bulkJd.toLowerCase();
      const scored = candidates
        .map((c) => {
          const matched = c.skills.filter((s) => jdLower.includes(s.toLowerCase()));
          const matchScore = Math.min(96, Math.max(48, 45 + matched.length * 11));
          return {
            fileName: `${c.fullName.replace(/\s+/g, '_')}_Resume.pdf`,
            matchScore,
            matchedKeywords: matched,
            summary:
              matched.length > 0
                ? `Strong match on ${matched.join(', ')}.`
                : 'Partial overlap; review core systems projects manually.',
          };
        })
        .sort((a, b) => b.matchScore - a.matchScore);

      setBulkResults(scored);
      addToast('success', `Screened and ranked ${scored.length} candidate resumes.`);
    } finally {
      setBulkLoading(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Recruiter Workspace · Talent Acquisition & Screening
          </p>
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-slate-100">
            Recruiter Command Center
          </h1>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 overflow-x-auto">
          {(
            [
              { id: 'applicants', label: 'Applicant Ranking' },
              { id: 'candidates', label: 'Candidate Search' },
              { id: 'jobs', label: 'Post & Manage Jobs' },
              { id: 'bulk', label: 'Bulk Resume Screening' },
            ] as { id: RecruiterTab; label: string }[]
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
      </div>

      {/* Tab 1: AI-Ranked Applicants */}
      {tab === 'applicants' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="w-full sm:w-96">
              <label
                htmlFor="recruiter-job-select"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
              >
                Select Opening to Review Applicants
              </label>
              <select
                id="recruiter-job-select"
                value={selectedJobId}
                onChange={(e) => setSelectedJobId(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              >
                {jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.title} — {j.companyName}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {rankedApplicants.length} applicants sorted by AI match score
            </p>
          </div>

          {rankedApplicants.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No candidates have applied to this role yet.
            </div>
          ) : (
            <div className="space-y-3">
              {rankedApplicants.map((app) => (
                <div
                  key={app.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 max-w-2xl">
                    <div className="flex items-center gap-3 text-sm">
                      <span className="font-display font-semibold text-slate-900 dark:text-slate-100">
                        {app.candidateName}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {app.department} · CGPA <span className="font-mono tabular-nums">{app.cgpa.toFixed(1)}</span>
                      </span>
                      <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                        {app.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      AI Summary: {app.aiSummary || app.whyMatches}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Skills: {app.skills.slice(0, 6).join(' · ')}
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right pr-2">
                      <span className="text-xl font-display font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
                        {app.matchScore}%
                      </span>
                      <span className="block text-[11px] text-slate-500">Match</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDecision(app.id, 'Shortlisted')}
                      className="px-3 py-2 rounded-lg border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Shortlist
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setInterviewDraft({
                          appId: app.id,
                          candidateName: app.candidateName,
                          scheduledAt: '2027-01-18 02:30 PM',
                          meetingLink: 'https://meet.placeiq.app/interview-room',
                        })
                      }
                      className="px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Calendar className="h-3.5 w-3.5" />
                      Schedule
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDecision(app.id, 'Rejected')}
                      aria-label={`Reject ${app.candidateName}`}
                      className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-600 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {interviewDraft && (
            <form
              onSubmit={handleScheduleInterview}
              className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-white dark:bg-slate-900 p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                  Schedule Interview with {interviewDraft.candidateName}
                </h3>
                <button
                  type="button"
                  onClick={() => setInterviewDraft(null)}
                  className="text-xs text-slate-500 hover:underline cursor-pointer"
                >
                  Cancel
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Date & Time
                  </label>
                  <input
                    type="text"
                    required
                    value={interviewDraft.scheduledAt}
                    onChange={(e) =>
                      setInterviewDraft({ ...interviewDraft, scheduledAt: e.target.value })
                    }
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Video Meeting Link
                  </label>
                  <input
                    type="text"
                    required
                    value={interviewDraft.meetingLink}
                    onChange={(e) =>
                      setInterviewDraft({ ...interviewDraft, meetingLink: e.target.value })
                    }
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
              >
                Confirm Interview Invite
              </button>
            </form>
          )}
        </div>
      )}

      {/* Tab 2: Candidate Search */}
      {tab === 'candidates' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name or keyword..."
                className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              />
            </div>
            <input
              type="text"
              value={skillFilter}
              onChange={(e) => setSkillFilter(e.target.value)}
              placeholder="Filter by skill (e.g. Python, React)"
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
            />
            <select
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              aria-label="Filter by location"
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
            >
              <option value="All">All Locations</option>
              <option value="Bengaluru">Bengaluru</option>
              <option value="Hyderabad">Hyderabad</option>
              <option value="Pune">Pune</option>
            </select>
            <div>
              <label className="sr-only" htmlFor="min-cgpa-filter">
                Minimum CGPA
              </label>
              <select
                id="min-cgpa-filter"
                value={minCgpaFilter}
                onChange={(e) => setMinCgpaFilter(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              >
                <option value={0}>Any CGPA</option>
                <option value={7.5}>CGPA 7.5+</option>
                <option value={8.0}>CGPA 8.0+</option>
                <option value={8.5}>CGPA 8.5+</option>
                <option value={9.0}>CGPA 9.0+</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {filteredCandidates.map((cand) => (
              <div
                key={cand.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
              >
                <div className="flex items-center gap-3">
                  {cand.avatarUrl ? (
                    <img
                      src={cand.avatarUrl}
                      alt={cand.fullName}
                      referrerPolicy="no-referrer"
                      className="h-11 w-11 rounded-full object-cover"
                    />
                  ) : (
                    <div className="h-11 w-11 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 flex items-center justify-center font-display font-bold text-sm">
                      {cand.fullName
                        .split(' ')
                        .map((n) => n[0])
                        .join('')
                        .slice(0, 2)}
                    </div>
                  )}
                  <div>
                    <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                      {cand.fullName}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {cand.department} · CGPA{' '}
                      <span className="font-mono tabular-nums">{cand.cgpa.toFixed(1)}</span>
                    </p>
                  </div>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{cand.headline}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {cand.skills.slice(0, 6).join(' · ')}
                </p>
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                  <span className="text-slate-500">{cand.location}</span>
                  <span className="font-mono tabular-nums font-semibold text-indigo-600 dark:text-indigo-400">
                    Resume Score {cand.latestScore ?? 82}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 3: Post & Manage Jobs */}
      {tab === 'jobs' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handlePostJob}
            className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <div className="flex items-center gap-2">
              <Plus className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                Post New Role
              </h2>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Job Title
              </label>
              <input
                type="text"
                required
                value={jobForm.title}
                onChange={(e) => setJobForm({ ...jobForm, title: e.target.value })}
                placeholder="e.g. Backend Software Engineer"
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
                  value={jobForm.companyName}
                  onChange={(e) => setJobForm({ ...jobForm, companyName: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Location
                </label>
                <input
                  type="text"
                  required
                  value={jobForm.location}
                  onChange={(e) => setJobForm({ ...jobForm, location: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Min CTC (LPA)
                </label>
                <input
                  type="number"
                  value={jobForm.ctcMin}
                  onChange={(e) => setJobForm({ ...jobForm, ctcMin: Number(e.target.value) })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Max CTC (LPA)
                </label>
                <input
                  type="number"
                  value={jobForm.ctcMax}
                  onChange={(e) => setJobForm({ ...jobForm, ctcMax: Number(e.target.value) })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Min CGPA
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={jobForm.minCgpa}
                  onChange={(e) => setJobForm({ ...jobForm, minCgpa: Number(e.target.value) })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Deadline
                </label>
                <input
                  type="date"
                  value={jobForm.deadline}
                  onChange={(e) => setJobForm({ ...jobForm, deadline: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Required Skills (comma-separated)
              </label>
              <input
                type="text"
                value={jobForm.skillsText}
                onChange={(e) => setJobForm({ ...jobForm, skillsText: e.target.value })}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Role Description
              </label>
              <textarea
                rows={3}
                required
                value={jobForm.description}
                onChange={(e) => setJobForm({ ...jobForm, description: e.target.value })}
                placeholder="Describe technical responsibilities and architecture ownership..."
                className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              />
            </div>

            <button
              type="submit"
              className="w-full h-10 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-xs font-semibold cursor-pointer"
            >
              Publish Job Opening
            </button>
          </form>

          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              Active Company Openings
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {jobs.map((job) => (
                <div key={job.id} className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {job.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {job.companyName} · {job.location} ·{' '}
                      <span className="font-mono tabular-nums">
                        {formatCtcRange(job.ctcMin, job.ctcMax)}
                      </span>{' '}
                      · Min CGPA {job.minCgpa.toFixed(1)}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-medium capitalize ${
                      job.approvalStatus === 'approved'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {job.approvalStatus}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Bulk Resume Screening */}
      {tab === 'bulk' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                Bulk Resume Screener
              </h2>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Target Job Description
              </label>
              <textarea
                rows={4}
                value={bulkJd}
                onChange={(e) => setBulkJd(e.target.value)}
                className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
              />
            </div>

            <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-4 text-center space-y-2">
              <input
                ref={bulkInputRef}
                type="file"
                multiple
                accept=".pdf,.docx,.txt"
                onChange={(e) => setBulkFiles(Array.from(e.target.files || []))}
                className="sr-only"
                aria-label="Upload multiple resumes for bulk screening"
              />
              <Upload className="h-5 w-5 mx-auto text-indigo-600 dark:text-indigo-400" />
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {bulkFiles.length > 0
                  ? `${bulkFiles.length} resumes selected`
                  : 'Select up to 10 PDF/DOCX resumes (or screen current campus pool)'}
              </p>
              <button
                type="button"
                onClick={() => bulkInputRef.current?.click()}
                className="px-3 py-1.5 rounded border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
              >
                Choose Files
              </button>
            </div>

            <button
              type="button"
              onClick={runBulkScreen}
              disabled={bulkLoading}
              className="w-full h-10 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {bulkLoading ? 'Ranking Resumes...' : 'Rank Resumes Against JD'}
            </button>
          </div>

          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              Ranked Screening Output
            </h2>
            {bulkResults.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-10 text-center">
                Run bulk screening to rank uploaded resumes or campus candidates by JD keyword fit.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                      <th className="py-2 pr-4">Candidate / File</th>
                      <th className="py-2 px-4">Matched Keywords</th>
                      <th className="py-2 pl-4 text-right">Match %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {bulkResults.map((row, idx) => (
                      <tr key={idx}>
                        <td className="py-3 pr-4">
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            {row.fileName}
                          </p>
                          <p className="text-xs text-slate-500">{row.summary}</p>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                          {row.matchedKeywords.join(', ') || '—'}
                        </td>
                        <td className="py-3 pl-4 text-right font-mono tabular-nums font-bold text-indigo-600 dark:text-indigo-400">
                          {row.matchScore}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
