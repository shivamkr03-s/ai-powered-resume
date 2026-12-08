import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Briefcase,
  CheckCircle2,
  ClipboardCopy,
  FileText,
  MessageSquare,
  Send,
  UserCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import type { ApplicationRecord, ApplicationStatus, JobRecord, MockInterviewRecord } from '../types/placeiq.ts';
import { parseJsonResponse, resolveApiUrl } from '../utils/api.ts';
import { calculateEligibility, formatCtcRange } from '../utils/resumeAnalytics.ts';
import { ResumeAnalyserView } from './ResumeAnalyserView.tsx';

type CandidateTab = 'analyser' | 'profile' | 'jobs' | 'kanban' | 'interview';

const KANBAN_COLUMNS: ApplicationStatus[] = [
  'Applied',
  'Shortlisted',
  'Interview',
  'Offer',
  'Rejected',
];

const ROLE_SKILL_BENCHMARKS: Record<string, { skill: string; resource: string }[]> = {
  'Software Engineer': [
    { skill: 'System Design', resource: 'System Design Primer & Scalability Patterns' },
    { skill: 'CI/CD', resource: 'GitHub Actions Automated Testing & Deployment Guide' },
    { skill: 'PostgreSQL', resource: 'PostgreSQL Indexing & EXPLAIN ANALYZE Workshop' },
    { skill: 'Docker', resource: 'Containerizing Node.js & TypeScript Microservices' },
    { skill: 'Unit Testing', resource: 'Node Test Runner & Contract Testing Practices' },
  ],
  'Data Analyst': [
    { skill: 'SQL', resource: 'Advanced Window Functions & Cohort Queries' },
    { skill: 'A/B Testing', resource: 'Statistical Significance & Experimentation Playbook' },
    { skill: 'dbt', resource: 'Analytics Engineering & Modular Data Modeling' },
    { skill: 'Tableau', resource: 'Executive Retention Dashboard Design' },
  ],
  'Core/ECE': [
    { skill: 'RTOS', resource: 'FreeRTOS Task Scheduling & Interrupt Latency' },
    { skill: 'Verilog', resource: 'RTL Synthesis & Static Timing Analysis' },
    { skill: 'ARM Cortex', resource: 'Bare-Metal Peripheral Bring-up on STM32' },
  ],
  Marketing: [
    { skill: 'Google Analytics', resource: 'Attribution Modeling & Funnel Cohort Analysis' },
    { skill: 'A/B Testing', resource: 'Landing Page Conversion Optimization' },
    { skill: 'CRM', resource: 'Lifecycle Automation & Lead Scoring' },
  ],
};

const MOCK_QUESTIONS: Record<string, string[]> = {
  'Software Engineer': [
    'How would you diagnose and fix a sudden spike in p95 API latency backed by PostgreSQL?',
    'Explain how you design an idempotent webhook delivery pipeline with retries and dead-letter queues.',
    'What trade-offs do you weigh between cursor-based and offset-based pagination on large tables?',
  ],
  'Data Analyst': [
    'How do you detect and handle Sample Ratio Mismatch (SRM) in a product A/B experiment?',
    'Walk through how you would investigate a 12% week-over-week drop in checkout conversion.',
  ],
  'Core/ECE': [
    'How do you prevent priority inversion in a FreeRTOS embedded firmware architecture?',
    'Explain setup and hold time violations and how you resolve them during RTL synthesis.',
  ],
  Marketing: [
    'How do you evaluate multi-touch attribution when organic search and paid social overlap?',
  ],
};

export const CandidateDashboard: React.FC = () => {
  const {
    idToken,
    currentUser,
    candidates,
    setCandidates,
    jobs,
    applications,
    setApplications,
    mockInterviews,
    setMockInterviews,
    addToast,
  } = useApp();

  const [tab, setTab] = useState<CandidateTab>('jobs');

  const activeCandidate = useMemo(() => {
    if (currentUser) {
      const found = candidates.find((c) => c.userId === currentUser.id);
      if (found) return found;
    }
    return candidates[0] || null;
  }, [candidates, currentUser]);

  const [profileForm, setProfileForm] = useState(() => ({
    fullName: activeCandidate?.fullName || 'Aarav Mehta',
    location: activeCandidate?.location || 'Bengaluru, India',
    department: activeCandidate?.department || 'Computer Science',
    cgpa: activeCandidate?.cgpa ?? 8.9,
    targetRole: activeCandidate?.targetRole || 'Software Engineer',
    headline: activeCandidate?.headline || '',
    skillsText: (activeCandidate?.skills || []).join(', '),
    linkedinUrl: activeCandidate?.linkedinUrl || '',
    githubUrl: activeCandidate?.githubUrl || '',
  }));

  React.useEffect(() => {
    if (activeCandidate) {
      setProfileForm({
        fullName: activeCandidate.fullName,
        location: activeCandidate.location || 'Bengaluru, India',
        department: activeCandidate.department || 'Computer Science',
        cgpa: activeCandidate.cgpa ?? 8.5,
        targetRole: activeCandidate.targetRole || 'Software Engineer',
        headline: activeCandidate.headline || '',
        skillsText: (activeCandidate.skills || []).join(', '),
        linkedinUrl: activeCandidate.linkedinUrl || '',
        githubUrl: activeCandidate.githubUrl || '',
      });
    }
  }, [activeCandidate?.id]);

  const [selectedQuestion, setSelectedQuestion] = useState(
    MOCK_QUESTIONS['Software Engineer'][0]
  );
  const [mockAnswer, setMockAnswer] = useState('');
  const [mockLoading, setMockLoading] = useState(false);

  const [coverJobId, setCoverJobId] = useState<number>(() => jobs[0]?.id || 1);
  const [coverLetter, setCoverLetter] = useState<string>('');
  const [coverLoading, setCoverLoading] = useState(false);

  const approvedJobs = useMemo(
    () => jobs.filter((j) => j.approvalStatus === 'approved'),
    [jobs]
  );

  const rankedJobs = useMemo(() => {
    const mySkills = (activeCandidate?.skills || []).map((s) => s.toLowerCase());
    return approvedJobs
      .map((job) => {
        const matched = job.requiredSkills.filter((rs) =>
          mySkills.some((ms) => ms.includes(rs.toLowerCase()) || rs.toLowerCase().includes(ms))
        );
        const eligibility = calculateEligibility(
          {
            cgpa: activeCandidate?.cgpa ?? 8.5,
            department: activeCandidate?.department || 'Computer Science',
          },
          { minCgpa: job.minCgpa, eligibleDepartments: job.eligibleDepartments }
        );
        const matchScore = Math.min(
          98,
          Math.max(
            45,
            Math.round(
              (matched.length / Math.max(1, job.requiredSkills.length)) * 78 +
                (eligibility.eligible ? 20 : 0)
            )
          )
        );
        const existingApp = applications.find(
          (a) =>
            a.jobId === job.id &&
            a.candidateId === (activeCandidate?.userId || 1)
        );
        return {
          ...job,
          matchScore,
          eligible: eligibility.eligible,
          eligibilityReasons: eligibility.reasons,
          whyMatches:
            matched.length > 0
              ? `Matches ${matched.length}/${job.requiredSkills.length} required skills (${matched.join(', ')})`
              : `Open to ${job.eligibleDepartments.join(', ')}`,
          applicationStatus: existingApp?.status || null,
        };
      })
      .sort((a, b) => b.matchScore - a.matchScore);
  }, [approvedJobs, activeCandidate, applications]);

  const myApplications = useMemo(() => {
    const uid = activeCandidate?.userId || 1;
    return applications.filter((a) => a.candidateId === uid);
  }, [applications, activeCandidate]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const skillsArr = profileForm.skillsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      if (idToken) {
        const res = await fetch(resolveApiUrl('/api/candidate/profile'), {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            fullName: profileForm.fullName,
            location: profileForm.location,
            department: profileForm.department,
            cgpa: Number(profileForm.cgpa),
            targetRole: profileForm.targetRole,
            headline: profileForm.headline,
            skills: skillsArr,
            linkedinUrl: profileForm.linkedinUrl,
            githubUrl: profileForm.githubUrl,
          }),
        });
        if (!res.ok) throw new Error('Profile save failed');
      }

      if (activeCandidate) {
        setCandidates((prev) =>
          prev.map((c) =>
            c.userId === activeCandidate.userId
              ? {
                  ...c,
                  fullName: profileForm.fullName,
                  location: profileForm.location,
                  department: profileForm.department,
                  cgpa: Number(profileForm.cgpa),
                  targetRole: profileForm.targetRole,
                  headline: profileForm.headline,
                  skills: skillsArr,
                  linkedinUrl: profileForm.linkedinUrl,
                  githubUrl: profileForm.githubUrl,
                }
              : c
          )
        );
      }
      addToast('success', 'Candidate profile saved.');
    } catch {
      addToast('error', 'Unable to save profile.');
    }
  };

  const handleApplyJob = async (job: JobRecord) => {
    const uid = activeCandidate?.userId || 1;
    if (applications.some((a) => a.jobId === job.id && a.candidateId === uid)) {
      addToast('info', `Already applied to ${job.companyName}`);
      return;
    }

    try {
      if (idToken) {
        const res = await fetch(resolveApiUrl('/api/applications'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ jobId: job.id, coverLetter }),
        });
        const parsed = await parseJsonResponse<{ application?: ApplicationRecord }>(res);
        if (parsed.ok && parsed.data?.application) {
          setApplications((prev) => [parsed.data!.application!, ...prev]);
          addToast('success', `Applied to ${job.title} at ${job.companyName}`);
          return;
        }
      }

      setApplications((prev) => [
        {
          id: Date.now(),
          jobId: job.id,
          candidateId: uid,
          status: 'Applied',
          matchScore: job.matchScore || 82,
          whyMatches: job.whyMatches || 'Skill alignment verified',
          aiSummary: `${activeCandidate?.fullName || 'Candidate'} (${activeCandidate?.cgpa ?? 8.5} CGPA)`,
        },
        ...prev,
      ]);
      addToast('success', `Applied to ${job.title} at ${job.companyName}`);
    } catch {
      addToast('error', 'Failed to submit application.');
    }
  };

  const handleMoveStatus = async (appId: number, status: ApplicationStatus) => {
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
      addToast('info', `Application moved to ${status}`);
    } catch {
      addToast('error', 'Could not update application status.');
    }
  };

  const handleSubmitMockInterview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mockAnswer.trim().length < 20) {
      addToast('error', 'Write at least 20 characters for interview feedback.');
      return;
    }
    setMockLoading(true);
    try {
      const role = activeCandidate?.targetRole || 'Software Engineer';
      if (idToken) {
        const res = await fetch(resolveApiUrl('/api/candidate/mock-interviews'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            targetRole: role,
            question: selectedQuestion,
            answer: mockAnswer.trim(),
          }),
        });
        const parsed = await parseJsonResponse<{ session?: MockInterviewRecord }>(res);
        if (parsed.ok && parsed.data?.session) {
          setMockInterviews((prev) => [parsed.data!.session!, ...prev]);
          setMockAnswer('');
          addToast('success', `Mock interview scored: ${parsed.data.session.score}/100`);
          setMockLoading(false);
          return;
        }
      }

      // Public/demo deterministic scoring
      const words = mockAnswer.trim().split(/\s+/).length;
      const score = Math.min(93, Math.max(54, 48 + Math.round(words * 0.75)));
      setMockInterviews((prev) => [
        {
          id: Date.now(),
          userId: activeCandidate?.userId || 1,
          targetRole: role,
          question: selectedQuestion,
          answer: mockAnswer.trim(),
          score,
          feedback:
            words >= 35
              ? 'Well-structured answer with clear engineering reasoning. Mention concrete failure-mode metrics to stand out further.'
              : 'Concise response—add a specific project example and measurable outcome using the STAR framework.',
          improvements: [
            'Quantify scale or latency outcomes from a real project.',
            'Discuss edge cases and monitoring signals.',
          ],
        },
        ...prev,
      ]);
      setMockAnswer('');
      addToast('success', `Mock interview scored: ${score}/100`);
    } finally {
      setMockLoading(false);
    }
  };

  const handleGenerateCoverLetter = async () => {
    const job = jobs.find((j) => j.id === coverJobId) || jobs[0];
    if (!job) return;
    setCoverLoading(true);
    try {
      if (idToken) {
        const res = await fetch(resolveApiUrl('/api/candidate/cover-letter'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ jobId: job.id }),
        });
        const parsed = await parseJsonResponse<{ coverLetter?: string }>(res);
        if (parsed.ok && parsed.data?.coverLetter) {
          setCoverLetter(parsed.data.coverLetter);
          addToast('success', 'Tailored cover letter generated.');
          setCoverLoading(false);
          return;
        }
      }
      const name = activeCandidate?.fullName || 'Candidate';
      const skills = (activeCandidate?.skills || ['TypeScript', 'SQL']).slice(0, 5).join(', ');
      setCoverLetter(
        `Dear Hiring Team at ${job.companyName},\n\nI am excited to apply for the ${job.title} position at ${job.companyName}. As a ${activeCandidate?.department || 'Computer Science'} student (${activeCandidate?.cgpa ?? 8.5} CGPA) with practical experience in ${skills}, I focus on shipping reliable software and measurable outcomes.\n\nIn my recent engineering projects and internship work, I built scalable pipelines and automated test suites aligned directly with ${job.companyName}'s stack (${job.requiredSkills.slice(0, 4).join(', ')}). I would welcome the opportunity to bring this execution speed to your team.\n\nSincerely,\n${name}`
      );
      addToast('success', 'Tailored cover letter generated.');
    } finally {
      setCoverLoading(false);
    }
  };

  const candidateSkillsLower = (activeCandidate?.skills || []).map((s) => s.toLowerCase());
  const roleBenchmarks =
    ROLE_SKILL_BENCHMARKS[activeCandidate?.targetRole || 'Software Engineer'] ||
    ROLE_SKILL_BENCHMARKS['Software Engineer'];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Sub-Header & Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Candidate Workspace · {activeCandidate?.fullName || 'Student'} · CGPA{' '}
            <span className="font-mono tabular-nums">{activeCandidate?.cgpa ?? 8.5}</span>
          </p>
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-slate-100">
            Career & Placement Hub
          </h1>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 overflow-x-auto">
          {(
            [
              { id: 'jobs', label: 'Matched Jobs' },
              { id: 'analyser', label: 'Resume Analyser' },
              { id: 'profile', label: 'Profile & Skill Gap' },
              { id: 'kanban', label: 'Application Tracker' },
              { id: 'interview', label: 'Mock Interview & Cover Letter' },
            ] as { id: CandidateTab; label: string }[]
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

      {tab === 'analyser' && <ResumeAnalyserView />}

      {tab === 'jobs' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              AI-Recommended Roles Ranked by Fit
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {rankedJobs.length} approved openings
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {rankedJobs.map((job) => (
              <div
                key={job.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between space-y-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {job.companyName} · {job.location} · {job.jobType}
                      </p>
                      <h3 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                        {job.title}
                      </h3>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-xl font-display font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
                        {job.matchScore}%
                      </span>
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                        match
                      </span>
                    </div>
                  </div>

                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {job.description}
                  </p>

                  <p className="text-xs text-indigo-600 dark:text-indigo-400 font-medium">
                    Why this matches: {job.whyMatches}
                  </p>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400 pt-1">
                    <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {formatCtcRange(job.ctcMin, job.ctcMax)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">Min CGPA {job.minCgpa.toFixed(1)}</span>
                    <span aria-hidden="true">·</span>
                    <span>Deadline {job.deadline}</span>
                  </div>

                  {!job.eligible && job.eligibilityReasons && (
                    <p className="text-xs text-amber-600 dark:text-amber-400">
                      Note: {job.eligibilityReasons.join('; ')}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setCoverJobId(job.id);
                      setTab('interview');
                    }}
                    className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                  >
                    Draft cover letter
                  </button>

                  {job.applicationStatus ? (
                    <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {job.applicationStatus}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleApplyJob(job)}
                      className="px-4 py-2 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      Apply Now
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveProfile}
            className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                Candidate Profile Builder
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={profileForm.fullName}
                  onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Target Role
                </label>
                <select
                  value={profileForm.targetRole}
                  onChange={(e) => setProfileForm({ ...profileForm, targetRole: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                >
                  <option>Software Engineer</option>
                  <option>Data Analyst</option>
                  <option>Core/ECE</option>
                  <option>Marketing</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Department
                </label>
                <input
                  type="text"
                  value={profileForm.department}
                  onChange={(e) => setProfileForm({ ...profileForm, department: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  CGPA (out of 10)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="10"
                  value={profileForm.cgpa}
                  onChange={(e) =>
                    setProfileForm({ ...profileForm, cgpa: Number(e.target.value) })
                  }
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Location
                </label>
                <input
                  type="text"
                  value={profileForm.location}
                  onChange={(e) => setProfileForm({ ...profileForm, location: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  GitHub URL
                </label>
                <input
                  type="text"
                  value={profileForm.githubUrl}
                  onChange={(e) => setProfileForm({ ...profileForm, githubUrl: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Headline
              </label>
              <input
                type="text"
                value={profileForm.headline}
                onChange={(e) => setProfileForm({ ...profileForm, headline: e.target.value })}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Skills (comma-separated)
              </label>
              <input
                type="text"
                value={profileForm.skillsText}
                onChange={(e) => setProfileForm({ ...profileForm, skillsText: e.target.value })}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              />
            </div>

            <button
              type="submit"
              className="px-5 py-2.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 cursor-pointer"
            >
              Save Profile Changes
            </button>
          </form>

          <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                Skill-Gap & Learning Roadmap
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Benchmarked against {profileForm.targetRole} job openings:
            </p>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {roleBenchmarks.map((item) => {
                const hasSkill = candidateSkillsLower.some((s) =>
                  s.includes(item.skill.toLowerCase())
                );
                return (
                  <div key={item.skill} className="py-3 first:pt-0 last:pb-0 space-y-1">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {item.skill}
                      </span>
                      <span
                        className={`text-xs font-medium ${
                          hasSkill
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {hasSkill ? 'Verified on Profile' : 'Recommended Gap'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Resource: {item.resource}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {tab === 'kanban' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              Application Tracker (Kanban)
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {myApplications.length} tracked applications
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-4">
            {KANBAN_COLUMNS.map((col) => {
              const items = myApplications.filter((a) => a.status === col);
              return (
                <div
                  key={col}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4 space-y-3 min-h-[240px]"
                >
                  <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {col}
                    </span>
                    <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {items.length}
                    </span>
                  </div>

                  {items.length === 0 ? (
                    <p className="text-xs text-slate-400 py-6 text-center">No applications</p>
                  ) : (
                    <div className="space-y-2.5">
                      {items.map((app) => {
                        const job = jobs.find((j) => j.id === app.jobId);
                        return (
                          <div
                            key={app.id}
                            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-3 space-y-2"
                          >
                            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {job?.title || `Job #${app.jobId}`}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {job?.companyName || 'Company'} ·{' '}
                              <span className="font-mono tabular-nums">{app.matchScore}% match</span>
                            </p>
                            <label className="sr-only" htmlFor={`move-status-${app.id}`}>
                              Move status for {job?.title}
                            </label>
                            <select
                              id={`move-status-${app.id}`}
                              value={app.status}
                              onChange={(e) =>
                                handleMoveStatus(app.id, e.target.value as ApplicationStatus)
                              }
                              className="w-full h-8 px-2 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-[11px] text-slate-700 dark:text-slate-300"
                            >
                              {KANBAN_COLUMNS.map((s) => (
                                <option key={s} value={s}>
                                  Move to {s}
                                </option>
                              ))}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'interview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Mock Interview Practice */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                AI Mock Interview Practice
              </h2>
            </div>

            <form onSubmit={handleSubmitMockInterview} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Select Technical Prompt ({activeCandidate?.targetRole || 'Software Engineer'})
                </label>
                <select
                  value={selectedQuestion}
                  onChange={(e) => setSelectedQuestion(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm"
                >
                  {(
                    MOCK_QUESTIONS[activeCandidate?.targetRole || 'Software Engineer'] ||
                    MOCK_QUESTIONS['Software Engineer']
                  ).map((q) => (
                    <option key={q} value={q}>
                      {q}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Your Response
                </label>
                <textarea
                  rows={4}
                  value={mockAnswer}
                  onChange={(e) => setMockAnswer(e.target.value)}
                  placeholder="Structure your answer using problem diagnosis, architecture trade-offs, and measurable impact..."
                  className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={mockLoading}
                className="px-5 py-2.5 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" />
                {mockLoading ? 'Evaluating Answer...' : 'Evaluate Response'}
              </button>
            </form>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
              <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Recent Interview Evaluations
              </h3>
              {mockInterviews.map((session) => (
                <div
                  key={session.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-2"
                >
                  <div className="flex items-start justify-between gap-4">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {session.question}
                    </p>
                    <span className="text-sm font-mono font-bold tabular-nums text-indigo-600 dark:text-indigo-400 shrink-0">
                      {session.score}/100
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{session.feedback}</p>
                  {session.improvements?.length > 0 && (
                    <ul className="text-xs text-slate-500 dark:text-slate-400 space-y-0.5">
                      {session.improvements.map((imp, idx) => (
                        <li key={idx}>• {imp}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Cover Letter Generator */}
          <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                Tailored Cover Letter Generator
              </h2>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Target Opening
              </label>
              <select
                value={coverJobId}
                onChange={(e) => setCoverJobId(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              >
                {jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.companyName} — {j.title}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleGenerateCoverLetter}
              disabled={coverLoading}
              className="w-full h-10 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <Briefcase className="h-3.5 w-3.5" />
              {coverLoading ? 'Drafting...' : 'Generate Tailored Cover Letter'}
            </button>

            {coverLetter && (
              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Generated Draft
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(coverLetter);
                      addToast('info', 'Cover letter copied to clipboard.');
                    }}
                    className="inline-flex items-center gap-1 text-xs text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    <ClipboardCopy className="h-3.5 w-3.5" />
                    Copy
                  </button>
                </div>
                <textarea
                  rows={11}
                  value={coverLetter}
                  onChange={(e) => setCoverLetter(e.target.value)}
                  className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-200 leading-relaxed"
                />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
