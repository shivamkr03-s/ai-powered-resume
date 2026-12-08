import React, { useState } from 'react';
import { ArrowRight, ChevronDown, FileCheck2 } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { ResumeAnalyserView } from './ResumeAnalyserView.tsx';

const FAQS = [
  {
    q: 'How does PlaceIQ calculate ATS and Resume Scores?',
    a: 'PlaceIQ parses selectable PDF and DOCX text into structured sections, then scores six dimensions—ATS parseability, content depth, formatting, role keyword alignment, quantified impact, and grammar—using deterministic schema validation.',
  },
  {
    q: 'Are my uploaded resumes and personal data kept private?',
    a: 'Yes. API keys remain strictly server-side, file uploads are validated at 5 MB max, and candidates can permanently delete any resume version and its analysis history at any time.',
  },
  {
    q: 'Can recruiters screen multiple resumes against one job description?',
    a: 'Yes. The Recruiter Dashboard includes a Bulk Resume Screening tool that extracts and ranks up to 10 PDF/DOCX resumes simultaneously against a pasted job description.',
  },
  {
    q: 'How do placement officers manage campus eligibility rules?',
    a: 'Placement officers configure minimum CGPA cutoffs, eligible academic departments, and placement drives inside the Placement Cell panel, with one-click CSV reporting.',
  },
];

export const LandingPage: React.FC = () => {
  const { setActivePage, switchDemoRole } = useApp();
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [heroImgError, setHeroImgError] = useState(false);

  return (
    <div className="space-y-24 pb-20">
      {/* 1. Hero Section */}
      <section className="pt-10 sm:pt-16 max-w-7xl mx-auto px-4 sm:px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between space-y-8 py-2">
            <div className="space-y-5">
              <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                AI Resume Diagnostics · Campus & Early-Career Placement
              </p>
              <h1
                className="font-display font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-[1.08]"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.65rem)', textWrap: 'balance' }}
              >
                Upload your resume, get hired faster
              </h1>
              <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                Measure ATS readiness across six dimensions, rewrite passive bullets into
                quantified achievements, and connect directly with verified campus recruiters and
                placement drives.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => setActivePage('analyser')}
                className="px-6 py-3 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Analyse My Resume
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => switchDemoRole('candidate')}
                className="px-5 py-3 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Explore Workspaces
              </button>
            </div>

            <div className="grid grid-cols-3 gap-6 pt-6 border-t border-slate-200 dark:border-slate-800">
              <div>
                <p className="text-2xl font-display font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  94%
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  ATS parse accuracy
                </p>
              </div>
              <div>
                <p className="text-2xl font-display font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  3.2x
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Shortlist conversion
                </p>
              </div>
              <div>
                <p className="text-2xl font-display font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  &lt; 8s
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Full JD audit time
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[320px] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-100 dark:bg-slate-900">
              {!heroImgError ? (
                <img
                  src="/src/assets/images/hero_placeiq_workspace_1796712008993.jpg"
                  alt="Modern university career studio with a laptop showing resume diagnostics"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-10 bg-gradient-to-br from-slate-100 to-indigo-50 dark:from-slate-900 dark:to-indigo-950/40">
                  <FileCheck2 className="h-12 w-12 text-indigo-600 dark:text-indigo-400 mb-3" />
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    PlaceIQ Resume & Placement Studio
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Embedded Live Demo Section */}
      <section id="live-demo" className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1.5">
            <h2 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-slate-100">
              Live Resume Analyser Demo
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Drop a PDF/DOCX or load a sample resume below to preview instant scoring and radar
              diagnostics.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActivePage('analyser')}
            className="text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            Open full analyser workspace
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <ResumeAnalyserView compactDemo />
      </section>

      {/* 3. How It Works in 3 Steps */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8">
        <div className="max-w-2xl space-y-2">
          <h2 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-slate-100">
            How PlaceIQ works in three steps
          </h2>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300">
            Built around real recruiter screening workflows from initial file parse to final offer.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
            <p className="text-xs font-mono font-semibold text-indigo-600 dark:text-indigo-400">
              01. Parse & Diagnose
            </p>
            <h3 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
              Structured ATS Audit
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Upload any PDF or DOCX up to 5 MB. PlaceIQ extracts education, skills, and project
              impact, scoring six categories against your chosen target track.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
            <p className="text-xs font-mono font-semibold text-indigo-600 dark:text-indigo-400">
              02. Match & Rewrite
            </p>
            <h3 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
              Targeted JD Calibration
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Compare your resume directly against live job descriptions, surface missing keywords,
              and apply before-and-after action-verb bullet rewrites.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
            <p className="text-xs font-mono font-semibold text-indigo-600 dark:text-indigo-400">
              03. Shortlist & Place
            </p>
            <h3 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
              Connected Hiring Loops
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Apply to ranked roles, practice mock interviews, and let campus recruiters and
              placement officers shortlist eligible cohorts transparently.
            </p>
          </div>
        </div>
      </section>

      {/* 4. Asymmetric Feature Grid */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8">
        <div className="max-w-2xl space-y-2">
          <h2 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-slate-100">
            One platform across candidates, recruiters, and placement cells
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 flex flex-col justify-between space-y-6">
            <div className="space-y-2">
              <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                Candidate Workspace
              </p>
              <h3 className="text-xl font-display font-semibold text-slate-900 dark:text-slate-100">
                Profile Builder, Job Match Explanations, Kanban Tracker & Mock Interviews
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Auto-populate your academic profile from your parsed resume, track every application
                across five stages, generate tailored cover letters, and receive rubric-graded mock
                interview feedback.
              </p>
            </div>
            <div>
              <button
                type="button"
                onClick={() => switchDemoRole('candidate')}
                className="text-sm font-semibold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1.5 cursor-pointer"
              >
                Open Candidate Workspace
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 flex flex-col justify-between space-y-6">
            <div className="space-y-2">
              <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                Recruiter Suite
              </p>
              <h3 className="text-xl font-display font-semibold text-slate-900 dark:text-slate-100">
                Bulk Resume Screening & Ranked Shortlists
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Post roles with CGPA and branch rules, filter candidates, upload multiple resumes
                against a JD, and schedule interviews in one click.
              </p>
            </div>
            <div>
              <button
                type="button"
                onClick={() => switchDemoRole('recruiter')}
                className="text-sm font-semibold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1.5 cursor-pointer"
              >
                Open Recruiter Workspace
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 flex flex-col justify-between space-y-6">
            <div className="space-y-2">
              <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                Placement Cell Analytics
              </p>
              <h3 className="text-xl font-display font-semibold text-slate-900 dark:text-slate-100">
                Campus Drives & CSV Exports
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Approve incoming job postings, monitor placement rates and department packages with
                interactive Recharts dashboards, and export reports.
              </p>
            </div>
            <div>
              <button
                type="button"
                onClick={() => switchDemoRole('admin')}
                className="text-sm font-semibold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1.5 cursor-pointer"
              >
                Open Placement Cell Panel
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 grid grid-cols-1 sm:grid-cols-3 gap-6">
            <div className="sm:col-span-3">
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                Verified Cohort Outcomes
              </h3>
            </div>
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <img
                  src="/src/assets/images/avatar_candidate_aarav_1796712010180.jpg"
                  alt="Aarav Mehta portrait"
                  referrerPolicy="no-referrer"
                  className="h-10 w-10 rounded-full object-cover"
                />
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Aarav Mehta
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    B.Tech CSE · NIT Cohort
                  </p>
                </div>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Raised ATS score from 71 to 86 in two revisions after rewriting latency metrics,
                converting into SDE-I interviews at Veridian Cloud.
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <img
                  src="/src/assets/images/avatar_candidate_priya_1796712008736.jpg"
                  alt="Priya Nair portrait"
                  referrerPolicy="no-referrer"
                  className="h-10 w-10 rounded-full object-cover"
                />
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Priya Nair
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Data Science · FinScale Offer
                  </p>
                </div>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Used JD keyword matching and mock interview scoring to prepare for experimentation
                case rounds and accept an ₹18 LPA analyst offer.
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <img
                  src="/src/assets/images/avatar_recruiter_elena_1796712010247.jpg"
                  alt="Elena Rostova portrait"
                  referrerPolicy="no-referrer"
                  className="h-10 w-10 rounded-full object-cover"
                />
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Elena Rostova
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Talent Lead · Veridian Cloud
                  </p>
                </div>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Cut campus resume shortlisting time by 68% using bulk PDF ranking and instant
                eligibility verification.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Pricing / Access Tiers */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8">
        <div className="max-w-2xl space-y-2">
          <h2 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-slate-100">
            Transparent access for students and universities
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 space-y-5">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                For Students & Job-Seekers
              </p>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-3xl font-display font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  Free
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Always included with campus email
                </span>
              </div>
            </div>
            <ul className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300 border-t border-slate-100 dark:border-slate-800 pt-4">
              <li>• Unlimited PDF/DOCX ATS audits & version score history</li>
              <li>• Job description match % & tailored resume checklists</li>
              <li>• Kanban application tracker, mock interviews & cover letters</li>
            </ul>
            <button
              type="button"
              onClick={() => setActivePage('analyser')}
              className="w-full py-2.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer"
            >
              Start Free Analysis
            </button>
          </div>

          <div className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-white dark:bg-slate-900 p-7 space-y-5">
            <div>
              <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                For Recruiters & Placement Cells
              </p>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-3xl font-display font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  Campus Pro
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Full cohort & hiring analytics
                </span>
              </div>
            </div>
            <ul className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300 border-t border-slate-100 dark:border-slate-800 pt-4">
              <li>• Bulk resume screening (up to 10 files per batch)</li>
              <li>• Placement drive eligibility filtering & interview scheduling</li>
              <li>• Department package analytics & one-click CSV reporting</li>
            </ul>
            <button
              type="button"
              onClick={() => switchDemoRole('admin')}
              className="w-full py-2.5 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              Preview Placement Console
            </button>
          </div>
        </div>
      </section>

      {/* 6. FAQ */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 space-y-6">
        <h2 className="text-2xl font-display font-bold text-slate-900 dark:text-slate-100">
          Frequently asked questions
        </h2>
        <div className="divide-y divide-slate-200 dark:divide-slate-800 border-y border-slate-200 dark:border-slate-800">
          {FAQS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={idx} className="py-4">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full flex items-center justify-between gap-4 text-left text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 cursor-pointer"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {item.a}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 7. Quiet Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 pt-8 max-w-7xl mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
        <p>© 2026 PlaceIQ · AI Resume Diagnostics & Campus Placement Platform</p>
        <div className="flex items-center gap-6">
          <button type="button" onClick={() => setActivePage('analyser')} className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer">
            Analyser
          </button>
          <button type="button" onClick={() => switchDemoRole('candidate')} className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer">
            Candidate
          </button>
          <button type="button" onClick={() => switchDemoRole('recruiter')} className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer">
            Recruiter
          </button>
          <button type="button" onClick={() => switchDemoRole('admin')} className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer">
            Placement Cell
          </button>
        </div>
      </footer>
    </div>
  );
};
