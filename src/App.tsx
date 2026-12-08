import React from 'react';
import { X } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { CandidateDashboard } from './components/CandidateDashboard.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import { Navbar } from './components/Navbar.tsx';
import { RecruiterDashboard } from './components/RecruiterDashboard.tsx';
import { ResumeAnalyserView } from './components/ResumeAnalyserView.tsx';

const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full px-4 sm:px-0"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs font-medium shadow-lg ${
            t.type === 'error'
              ? 'bg-red-50 dark:bg-red-950 border-red-200 dark:border-red-900 text-red-800 dark:text-red-200'
              : t.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100'
          }`}
        >
          <span>{t.message}</span>
          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            aria-label="Dismiss notification"
            className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
};

const MainRouter: React.FC = () => {
  const { activePage, dataLoading } = useApp();

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Navbar />
      <main>
        {dataLoading && activePage !== 'landing' ? (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-6 animate-pulse">
            <div className="h-8 w-64 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="h-44 rounded-xl bg-slate-200 dark:bg-slate-800" />
              <div className="h-44 rounded-xl bg-slate-200 dark:bg-slate-800" />
              <div className="h-44 rounded-xl bg-slate-200 dark:bg-slate-800" />
            </div>
          </div>
        ) : (
          <>
            {activePage === 'landing' && <LandingPage />}
            {activePage === 'analyser' && (
              <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
                <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    PlaceIQ Resume Engine · PDF & DOCX Diagnostic Suite
                  </p>
                  <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-slate-100">
                    AI Resume Analyser & JD Matcher
                  </h1>
                </div>
                <ResumeAnalyserView />
              </div>
            )}
            {activePage === 'candidate' && <CandidateDashboard />}
            {activePage === 'recruiter' && <RecruiterDashboard />}
            {activePage === 'admin' && <AdminDashboard />}
          </>
        )}
      </main>
      <ToastContainer />
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <MainRouter />
    </AppProvider>
  );
}
