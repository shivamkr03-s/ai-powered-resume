import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  FileText,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import type { ResumeAnalysisRecord } from '../types/placeiq.ts';
import { parseJsonResponse } from '../utils/api.ts';
import { extractResumeTextInBrowser } from '../utils/clientFileParser.ts';
import {
  buildDeterministicFallbackAnalysis,
  validateFileMetadata,
} from '../utils/resumeAnalytics.ts';
import {
  CategoryRadarChart,
  CircularScoreGauge,
  VersionProgressChart,
} from './ScoreVisuals.tsx';

const TARGET_ROLES = ['Software Engineer', 'Data Analyst', 'Core/ECE', 'Marketing'];

const SAMPLE_RESUMES: Record<string, string> = {
  'Software Engineer': `Aarav Mehta
aarav.mehta@campus.edu | +91 98450 22190 | Bengaluru, India

EDUCATION
National Institute of Technology — B.Tech in Computer Science (2022–2026) | CGPA: 8.9/10

EXPERIENCE
Software Engineering Intern, KitePay Systems (May 2025 – Jul 2025)
- Reduced webhook delivery p95 latency by 34% by introducing Redis-backed worker queues.
- Built automated integration test harness covering 42 payment reconciliation endpoints.

PROJECTS
PulseDB Query Profiler (TypeScript, PostgreSQL, React)
- Visualizes slow Postgres execution plans and suggests composite indexes for high-traffic tables.

SKILLS
TypeScript, React, Node.js, PostgreSQL, Docker, Go, REST API, Git`,

  'Data Analyst': `Priya Nair
priya.nair@campus.edu | +91 98201 77412 | Hyderabad, India

EDUCATION
National Institute of Technology — B.Tech in Data Science & AI (2022–2026) | CGPA: 9.2/10

EXPERIENCE
Data Analytics Intern, CartGrid Retail (Jun 2025 – Aug 2025)
- Designed cohort retention dashboards in Tableau tracking 180K weekly active shoppers.
- Automated SQL ETL pipelines cutting weekly reporting prep from 6 hours to 15 minutes.

PROJECTS
CohortIQ Experimentation Engine (Python, SQL, FastAPI)
- Built a Bayesian A/B test calculator with sample-ratio mismatch detection.

SKILLS
Python, SQL, Pandas, Tableau, Power BI, A/B Testing, PostgreSQL, Scikit-Learn`,
};

export const ResumeAnalyserView: React.FC<{ compactDemo?: boolean }> = ({
  compactDemo = false,
}) => {
  const {
    idToken,
    jobs,
    resumes,
    setResumes,
    analyses,
    setAnalyses,
    addToast,
  } = useApp();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [targetRole, setTargetRole] = useState<string>('Software Engineer');
  const [resumeText, setResumeText] = useState<string>('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [jobDescription, setJobDescription] = useState<string>('');
  const [isDragging, setIsDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [progressStep, setProgressStep] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeAnalysis, setActiveAnalysis] = useState<ResumeAnalysisRecord | null>(
    () => analyses[0] || null
  );

  React.useEffect(() => {
    if (!activeAnalysis && analyses.length > 0) {
      setActiveAnalysis(analyses[0]);
    }
  }, [analyses, activeAnalysis]);

  const displayedAnalysis = activeAnalysis || analyses[0] || null;

  const handleFileSelect = (file: File | null) => {
    setErrorMsg(null);
    if (!file) return;
    const validation = validateFileMetadata(file.name, file.type, file.size);
    if (!validation.valid) {
      setErrorMsg(validation.error);
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
    addToast('info', `Ready to analyse ${file.name}`);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0] || null;
    handleFileSelect(file);
  };

  const runAnalysis = async () => {
    setErrorMsg(null);
    if (!selectedFile && resumeText.trim().length < 40) {
      setErrorMsg('Upload a PDF/DOCX resume or paste at least 40 characters of resume text.');
      return;
    }

    setLoading(true);
    setProgressStep(1);
    const timer = setInterval(() => {
      setProgressStep((p) => (p < 3 ? p + 1 : p));
    }, 650);

    try {
      let preExtractedText = resumeText.trim();
      if (selectedFile && preExtractedText.length < 40) {
        preExtractedText = await extractResumeTextInBrowser(selectedFile);
      }

      const detectedExt: 'pdf' | 'docx' | 'txt' = selectedFile?.name.toLowerCase().endsWith('.docx')
        ? 'docx'
        : selectedFile?.name.toLowerCase().endsWith('.txt')
          ? 'txt'
          : selectedFile
            ? 'pdf'
            : 'txt';

      const endpoint = idToken ? '/api/resumes/upload' : '/api/public/demo-analyze';
      const baseHeaders: Record<string, string> = idToken ? { Authorization: `Bearer ${idToken}` } : {};

      const applyClientFallbackAnalysis = (textSource: string) => {
        const fallback = buildDeterministicFallbackAnalysis(
          textSource,
          targetRole,
          jobDescription.trim() || undefined
        );
        const demoId = Date.now();
        const fallbackRecord: ResumeAnalysisRecord = {
          id: demoId,
          resumeId: demoId,
          userId: 0,
          createdAt: new Date().toISOString(),
          ...fallback,
        };
        setActiveAnalysis(fallbackRecord);
        setResumes((prev) => [
          {
            id: demoId,
            userId: 0,
            fileName: selectedFile?.name || `${targetRole.replace(/\s+/g, '_')}_Draft.txt`,
            fileType: detectedExt,
            fileSize: selectedFile?.size || textSource.length,
            extractedText: textSource.slice(0, 400),
            targetRole,
            version: prev.length + 1,
            createdAt: new Date().toISOString(),
          },
          ...prev,
        ]);
        setAnalyses((prev) => [fallbackRecord, ...prev]);
        addToast('success', `Analysis complete — Overall Score ${fallbackRecord.overallScore}/100`);
      };

      let response: Response;
      try {
        if (preExtractedText.length >= 40) {
          response = await fetch(endpoint, {
            method: 'POST',
            headers: {
              ...baseHeaders,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              targetRole,
              jobDescription: jobDescription.trim() || undefined,
              resumeText: preExtractedText,
              fileName: selectedFile?.name,
              fileType: detectedExt,
              fileSize: selectedFile?.size,
            }),
          });
        } else {
          const formData = new FormData();
          formData.append('targetRole', targetRole);
          if (jobDescription.trim()) formData.append('jobDescription', jobDescription.trim());
          if (selectedFile) formData.append('file', selectedFile);
          response = await fetch(endpoint, {
            method: 'POST',
            headers: baseHeaders,
            body: formData,
          });
        }
      } catch (networkErr) {
        if (preExtractedText.length >= 40) {
          applyClientFallbackAnalysis(preExtractedText);
          return;
        }
        throw networkErr;
      }

      const parsed = await parseJsonResponse<{
        analysis?: ResumeAnalysisRecord;
        resume?: any;
        extractedTextPreview?: string;
        error?: string;
      }>(response);

      if (!parsed.ok || !parsed.data?.analysis) {
        if (preExtractedText.length >= 40 && (parsed.isEndpointMissing || parsed.status >= 500)) {
          applyClientFallbackAnalysis(preExtractedText);
          return;
        }
        if (parsed.isEndpointMissing) {
          const fallbackError =
            parsed.status >= 500
              ? parsed.error ||
                'Serverless PDF/DOCX processing encountered a temporary error. Please paste your resume text below to run an instant analysis.'
              : 'PDF/DOCX upload API is unavailable on this host (HTTP 404). Paste your resume text below to run an instant analysis.';
          throw new Error(fallbackError);
        }
        throw new Error(parsed.error || 'Resume analysis failed.');
      }

      const payload = parsed.data;
      const newAnalysis: ResumeAnalysisRecord = payload.analysis!;
      setActiveAnalysis(newAnalysis);

      if (payload.resume) {
        setResumes((prev) => [payload.resume, ...prev]);
        setAnalyses((prev) => [newAnalysis, ...prev]);
      } else {
        const demoId = Date.now();
        setResumes((prev) => [
          {
            id: demoId,
            userId: 0,
            fileName: selectedFile?.name || `${targetRole.replace(/\s+/g, '_')}_Draft.txt`,
            fileType: detectedExt,
            fileSize: selectedFile?.size || resumeText.length,
            extractedText: payload.extractedTextPreview || preExtractedText.slice(0, 400),
            targetRole,
            version: prev.length + 1,
            createdAt: new Date().toISOString(),
          },
          ...prev,
        ]);
        setAnalyses((prev) => [{ ...newAnalysis, id: demoId, resumeId: demoId }, ...prev]);
      }

      addToast('success', `Analysis complete — Overall Score ${newAnalysis.overallScore}/100`);
    } catch (err: any) {
      const msg = err?.message || 'Unable to process resume right now.';
      setErrorMsg(msg);
      addToast('error', msg);
    } finally {
      clearInterval(timer);
      setLoading(false);
      setProgressStep(0);
    }
  };

  const handleDeleteVersion = async (resumeId: number) => {
    try {
      if (idToken) {
        const res = await fetch(`/api/resumes/${resumeId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (!res.ok) throw new Error('Delete failed');
      }
      setResumes((prev) => prev.filter((r) => r.id !== resumeId));
      setAnalyses((prev) => prev.filter((a) => a.resumeId !== resumeId));
      if (displayedAnalysis?.resumeId === resumeId) {
        setActiveAnalysis(null);
      }
      addToast('info', 'Resume version and analysis permanently deleted.');
    } catch {
      addToast('error', 'Could not delete resume version.');
    }
  };

  const progressChartData = [...analyses]
    .slice(0, 6)
    .reverse()
    .map((a, idx) => ({
      label: `v${idx + 1}`,
      score: a.overallScore,
      ats: a.atsScore,
    }));

  const categories = displayedAnalysis
    ? [
        { label: 'ATS Compatibility', value: displayedAnalysis.atsScore },
        { label: 'Content Quality', value: displayedAnalysis.contentScore },
        { label: 'Formatting', value: displayedAnalysis.formattingScore },
        { label: 'Keyword Strength', value: displayedAnalysis.keywordScore },
        { label: 'Impact & Metrics', value: displayedAnalysis.impactScore },
        { label: 'Grammar & Clarity', value: displayedAnalysis.grammarScore },
      ]
    : [];

  return (
    <section className="space-y-8" aria-label="AI Resume Analyser">
      {/* Input & Controls Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
                Resume Diagnostics
              </h2>
              <button
                type="button"
                onClick={() => {
                  setSelectedFile(null);
                  setResumeText(SAMPLE_RESUMES[targetRole] || SAMPLE_RESUMES['Software Engineer']);
                  setErrorMsg(null);
                }}
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Load sample resume
              </button>
            </div>

            <div>
              <label
                htmlFor={compactDemo ? 'demo-target-role' : 'analyser-target-role'}
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Target Role
              </label>
              <select
                id={compactDemo ? 'demo-target-role' : 'analyser-target-role'}
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-2 focus:outline-indigo-600"
              >
                {TARGET_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {role}
                  </option>
                ))}
              </select>
            </div>

            {/* Drag and Drop Upload Zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`rounded-xl border border-dashed p-5 text-center transition-colors ${
                isDragging
                  ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/30'
                  : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                onChange={(e) => handleFileSelect(e.target.files?.[0] || null)}
                className="sr-only"
                aria-label="Upload resume PDF or DOCX"
              />
              <Upload className="h-6 w-6 mx-auto text-indigo-600 dark:text-indigo-400 mb-2" />
              {selectedFile ? (
                <div className="space-y-1">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {selectedFile.name}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {(selectedFile.size / 1024).toFixed(0)} KB · Ready
                  </p>
                  <button
                    type="button"
                    onClick={() => setSelectedFile(null)}
                    className="text-xs text-red-600 dark:text-red-400 hover:underline mt-1 cursor-pointer"
                  >
                    Remove file
                  </button>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <p className="text-sm text-slate-700 dark:text-slate-300">
                    Drag & drop PDF or DOCX (max 5 MB)
                  </p>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Browse file
                  </button>
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor={compactDemo ? 'demo-resume-text' : 'analyser-resume-text'}
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Or Paste Resume Text
              </label>
              <textarea
                id={compactDemo ? 'demo-resume-text' : 'analyser-resume-text'}
                rows={4}
                value={resumeText}
                onChange={(e) => setResumeText(e.target.value)}
                placeholder="Paste your resume content here to score ATS compatibility, impact metrics, and bullet rewrites..."
                className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-2 focus:outline-indigo-600"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor={compactDemo ? 'demo-jd-text' : 'analyser-jd-text'}
                  className="text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  Job Description Match (Optional)
                </label>
                {jobs.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setJobDescription(
                        `${jobs[0].title} at ${jobs[0].companyName}\nRequired skills: ${jobs[0].requiredSkills.join(', ')}\n${jobs[0].description}`
                      )
                    }
                    className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    Use {jobs[0].companyName} JD
                  </button>
                )}
              </div>
              <textarea
                id={compactDemo ? 'demo-jd-text' : 'analyser-jd-text'}
                rows={3}
                value={jobDescription}
                onChange={(e) => setJobDescription(e.target.value)}
                placeholder="Paste a target job description to calculate keyword match % and tailored resume checklist..."
                className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-2 focus:outline-indigo-600"
              />
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="button"
            onClick={runAnalysis}
            disabled={loading}
            className="w-full h-11 px-5 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Sparkles className="h-4 w-4" />
            {loading ? 'Analysing Resume...' : 'Run AI Resume Analysis'}
          </button>
        </div>

        {/* Right: Score Gauge, Radar & Category Breakdown */}
        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between">
          {loading ? (
            <div className="space-y-6 py-8" aria-live="polite">
              <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
                <span>
                  {progressStep === 1
                    ? 'Extracting structured text & sections...'
                    : progressStep === 2
                      ? 'Evaluating ATS compatibility & impact metrics...'
                      : 'Generating tailored bullet rewrites...'}
                </span>
                <span className="tabular-nums font-mono">{progressStep * 33}%</span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-blue-600 to-indigo-600 transition-all duration-500"
                  style={{ width: `${progressStep * 33}%` }}
                />
              </div>
              <div className="grid grid-cols-2 gap-4 animate-pulse">
                <div className="h-44 rounded-xl bg-slate-100 dark:bg-slate-800" />
                <div className="h-44 rounded-xl bg-slate-100 dark:bg-slate-800" />
              </div>
              <div className="space-y-2 animate-pulse">
                <div className="h-4 rounded bg-slate-100 dark:bg-slate-800 w-3/4" />
                <div className="h-4 rounded bg-slate-100 dark:bg-slate-800 w-1/2" />
              </div>
            </div>
          ) : displayedAnalysis ? (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {displayedAnalysis.targetRole} · {displayedAnalysis.extractedProfile.name}
                  </p>
                  <h3 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
                    ATS & Impact Scorecard
                  </h3>
                </div>
                {displayedAnalysis.jdMatchScore != null && (
                  <div className="text-right">
                    <span className="text-xs text-slate-500 dark:text-slate-400 block">
                      JD Match Score
                    </span>
                    <span className="text-xl font-display font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
                      {displayedAnalysis.jdMatchScore}%
                    </span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
                <CircularScoreGauge score={displayedAnalysis.overallScore} />
                <CategoryRadarChart analysis={displayedAnalysis} />
              </div>

              {/* 6-Category Horizontal Bars */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                {categories.map((cat) => (
                  <div key={cat.label} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {cat.label}
                      </span>
                      <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 font-semibold">
                        {cat.value}/100
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-indigo-600 dark:bg-indigo-500 transition-all duration-500"
                        style={{ width: `${cat.value}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="py-16 text-center space-y-3">
              <FileText className="h-10 w-10 mx-auto text-slate-400" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                No resume analysed yet
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Drop a PDF/DOCX file or load a sample resume on the left to inspect ATS scores,
                keyword gaps, and rewritten bullet suggestions.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Detailed Insights Sections (Full View or After Analysis) */}
      {displayedAnalysis && !compactDemo && (
        <div className="space-y-6">
          {/* Strengths, Weaknesses & Missing Keywords */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
              <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                Key Strengths
              </h3>
              <ul className="space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
                {displayedAnalysis.strengths.map((s, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>{s}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
              <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                Priority Gaps
              </h3>
              <ul className="space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
                {displayedAnalysis.weaknesses.map((w, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
              <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                Missing Role Keywords
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                High-signal skills recommended for {displayedAnalysis.targetRole}:
              </p>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-relaxed">
                {displayedAnalysis.missingSkills.length > 0
                  ? displayedAnalysis.missingSkills.join(' · ')
                  : 'All core role keywords detected'}
              </p>
              {displayedAnalysis.jdMissingKeywords.length > 0 && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Missing from Job Description
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {displayedAnalysis.jdMissingKeywords.join(' · ')}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Bullet Point Rewrites (Before -> After) */}
          {displayedAnalysis.bulletRewrites.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                Action-Verb & Metric Bullet Rewrites
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {displayedAnalysis.bulletRewrites.map((rw, idx) => (
                  <div key={idx} className="py-4 first:pt-0 last:pb-0 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                    <div className="lg:col-span-5">
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                        Before
                      </p>
                      <p className="text-sm text-slate-600 dark:text-slate-400 line-through decoration-slate-400/60">
                        {rw.before}
                      </p>
                    </div>
                    <div className="hidden lg:flex lg:col-span-1 justify-center text-slate-400">
                      <ArrowRight className="h-4 w-4" />
                    </div>
                    <div className="lg:col-span-6 space-y-1">
                      <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                        Suggested Rewrite
                      </p>
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {rw.after}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{rw.rationale}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Section Suggestions & Extracted Profile */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                Section-by-Section Action Plan
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {displayedAnalysis.sectionSuggestions.map((item, idx) => (
                  <div key={idx} className="py-3 first:pt-0 last:pb-0 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {item.section}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {item.priority} Priority
                      </span>
                    </div>
                    <p className="text-sm text-slate-600 dark:text-slate-300">{item.suggestion}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                Extracted Profile Snapshot
              </h3>
              <div className="space-y-3 text-sm">
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400 block">
                    Detected Contact
                  </span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {displayedAnalysis.extractedProfile.name} ·{' '}
                    {displayedAnalysis.extractedProfile.contact}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400 block">
                    Detected Skills ({displayedAnalysis.extractedProfile.skills.length})
                  </span>
                  <span className="text-slate-700 dark:text-slate-300">
                    {displayedAnalysis.extractedProfile.skills.join(' · ') || 'None detected'}
                  </span>
                </div>
                {displayedAnalysis.jdChecklist.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                      Tailored-Resume JD Checklist
                    </span>
                    <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                      {displayedAnalysis.jdChecklist.map((c, idx) => (
                        <li key={idx}>• {c}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Version History & Score Progression Chart */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                  Resume Version History & Score Progression
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Compare score progression across uploads or permanently delete stored resume data.
                </p>
              </div>
            </div>

            {progressChartData.length > 0 && <VersionProgressChart history={progressChartData} />}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pr-4 font-medium">File</th>
                    <th className="py-2.5 px-4 font-medium">Target Role</th>
                    <th className="py-2.5 px-4 font-medium text-right">Overall</th>
                    <th className="py-2.5 px-4 font-medium text-right">ATS</th>
                    <th className="py-2.5 pl-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {resumes.map((r) => {
                    const matchedAnalysis = analyses.find((a) => a.resumeId === r.id);
                    return (
                      <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 pr-4 font-medium text-slate-900 dark:text-slate-100">
                          <button
                            type="button"
                            onClick={() => matchedAnalysis && setActiveAnalysis(matchedAnalysis)}
                            className="hover:text-indigo-600 dark:hover:text-indigo-400 text-left cursor-pointer"
                          >
                            {r.fileName} (v{r.version})
                          </button>
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                          {r.targetRole}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          {matchedAnalysis?.overallScore ?? '—'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {matchedAnalysis?.atsScore ?? '—'}
                        </td>
                        <td className="py-3 pl-4 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteVersion(r.id)}
                            aria-label={`Delete ${r.fileName}`}
                            className="inline-flex items-center gap-1 text-xs text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete
                          </button>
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
    </section>
  );
};
