import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User as FirebaseUser } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import type {
  ApplicationRecord,
  CandidateProfileRecord,
  JobRecord,
  MockInterviewRecord,
  PlacementDriveRecord,
  ResumeAnalysisRecord,
  ResumeRecord,
  ToastItem,
  UserRole,
  UserSummary,
} from '../types/placeiq.ts';

export type ActivePage = 'landing' | 'analyser' | 'candidate' | 'recruiter' | 'admin';

interface AppContextValue {
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  activePage: ActivePage;
  setActivePage: (page: ActivePage) => void;
  firebaseUser: FirebaseUser | null;
  idToken: string | null;
  currentUser: UserSummary | null;
  activeRole: UserRole;
  switchDemoRole: (role: UserRole) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  authLoading: boolean;
  dataLoading: boolean;
  jobs: JobRecord[];
  setJobs: React.Dispatch<React.SetStateAction<JobRecord[]>>;
  candidates: CandidateProfileRecord[];
  setCandidates: React.Dispatch<React.SetStateAction<CandidateProfileRecord[]>>;
  resumes: ResumeRecord[];
  setResumes: React.Dispatch<React.SetStateAction<ResumeRecord[]>>;
  analyses: ResumeAnalysisRecord[];
  setAnalyses: React.Dispatch<React.SetStateAction<ResumeAnalysisRecord[]>>;
  applications: ApplicationRecord[];
  setApplications: React.Dispatch<React.SetStateAction<ApplicationRecord[]>>;
  drives: PlacementDriveRecord[];
  setDrives: React.Dispatch<React.SetStateAction<PlacementDriveRecord[]>>;
  users: UserSummary[];
  setUsers: React.Dispatch<React.SetStateAction<UserSummary[]>>;
  mockInterviews: MockInterviewRecord[];
  setMockInterviews: React.Dispatch<React.SetStateAction<MockInterviewRecord[]>>;
  toasts: ToastItem[];
  addToast: (type: ToastItem['type'], message: string) => void;
  dismissToast: (id: string) => void;
  refreshOverview: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window !== 'undefined') {
      return window.localStorage.getItem('placeiq-theme') === 'dark' ? 'dark' : 'light';
    }
    return 'light';
  });

  const [activePage, setActivePage] = useState<ActivePage>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') return 'analyser';
    }
    return 'landing';
  });

  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<UserSummary | null>(null);
  const [activeRole, setActiveRole] = useState<UserRole>('candidate');
  const [authLoading, setAuthLoading] = useState(true);
  const [dataLoading, setDataLoading] = useState(true);

  const [jobs, setJobs] = useState<JobRecord[]>([]);
  const [candidates, setCandidates] = useState<CandidateProfileRecord[]>([]);
  const [resumes, setResumes] = useState<ResumeRecord[]>([]);
  const [analyses, setAnalyses] = useState<ResumeAnalysisRecord[]>([]);
  const [applications, setApplications] = useState<ApplicationRecord[]>([]);
  const [drives, setDrives] = useState<PlacementDriveRecord[]>([]);
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [mockInterviews, setMockInterviews] = useState<MockInterviewRecord[]>([
    {
      id: 1,
      userId: 1,
      targetRole: 'Software Engineer',
      question: 'How would you diagnose and fix a sudden spike in p95 API latency backed by PostgreSQL?',
      answer:
        'Check pg_stat_statements for slow queries, inspect EXPLAIN ANALYZE for sequential scans, add composite indexes, and introduce Redis caching for hot read paths.',
      score: 86,
      feedback:
        'Strong systematic triage covering observability, query plan inspection, and caching layers. Mentioning lock contention and connection pool saturation would make it complete.',
      improvements: [
        'Check for table/row lock contention and long-running transactions.',
        'Discuss cache invalidation strategy and stampede protection.',
      ],
    },
  ]);

  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const addToast = useCallback((type: ToastItem['type'], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    window.localStorage.setItem('placeiq-theme', theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const refreshOverview = useCallback(async () => {
    setDataLoading(true);
    try {
      const res = await fetch('/api/public/overview');
      if (!res.ok) throw new Error('Failed to load platform data');
      const data = await res.json();
      setJobs(data.jobs || []);
      setCandidates(data.candidates || []);
      setResumes(data.resumes || []);
      setAnalyses(data.analyses || []);
      setDrives(data.drives || []);
      setApplications(data.applications || []);
      setUsers(data.users || []);
    } catch (err) {
      console.error('Overview load failed:', err);
      addToast('error', 'Could not load placement workspace data.');
    } finally {
      setDataLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    refreshOverview();
  }, [refreshOverview]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (fbUser) {
        try {
          const token = await fbUser.getIdToken();
          setIdToken(token);
          const res = await fetch('/api/auth/me', {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (res.ok) {
            const payload = await res.json();
            setCurrentUser(payload.user);
            setActiveRole((payload.user?.role as UserRole) || 'candidate');
            // Also fetch authenticated resumes & applications
            const [resumesRes, appsRes, mockRes] = await Promise.all([
              fetch('/api/resumes', { headers: { Authorization: `Bearer ${token}` } }),
              fetch('/api/applications', { headers: { Authorization: `Bearer ${token}` } }),
              fetch('/api/candidate/mock-interviews', { headers: { Authorization: `Bearer ${token}` } }),
            ]);
            if (resumesRes.ok) {
              const rData = await resumesRes.json();
              if (rData.resumes?.length) setResumes(rData.resumes);
              if (rData.analyses?.length) setAnalyses(rData.analyses);
            }
            if (appsRes.ok) {
              const aData = await appsRes.json();
              if (aData.applications?.length) setApplications(aData.applications);
            }
            if (mockRes.ok) {
              const mData = await mockRes.json();
              if (mData.sessions?.length) setMockInterviews(mData.sessions);
            }
          }
        } catch (err) {
          console.error('Auth sync error:', err);
        }
      } else {
        setIdToken(null);
        setCurrentUser(null);
      }
      setAuthLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const signInWithGoogle = useCallback(async () => {
    try {
      const result = await signInWithPopup(auth, googleAuthProvider);
      const token = await result.user.getIdToken();
      setIdToken(token);
      addToast('success', `Signed in as ${result.user.displayName || result.user.email}`);
    } catch (err: any) {
      if (err?.code === 'auth/popup-closed-by-user') return;
      console.error('Google sign-in failed:', err);
      addToast('error', 'Google sign-in could not be completed. You can continue using Demo Mode.');
    }
  }, [addToast]);

  const logout = useCallback(async () => {
    await signOut(auth);
    setIdToken(null);
    setCurrentUser(null);
    setActiveRole('candidate');
    setActivePage('landing');
    addToast('info', 'Signed out of PlaceIQ.');
    await refreshOverview();
  }, [addToast, refreshOverview]);

  const switchDemoRole = useCallback(
    async (role: UserRole) => {
      setActiveRole(role);
      if (idToken) {
        try {
          const res = await fetch('/api/auth/role', {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({ role }),
          });
          if (res.ok) {
            const data = await res.json();
            setCurrentUser(data.user);
          }
        } catch (err) {
          console.error('Role switch error:', err);
        }
      }
      if (role === 'candidate') setActivePage('candidate');
      if (role === 'recruiter') setActivePage('recruiter');
      if (role === 'admin') setActivePage('admin');
    },
    [idToken]
  );

  return (
    <AppContext.Provider
      value={{
        theme,
        toggleTheme,
        activePage,
        setActivePage,
        firebaseUser,
        idToken,
        currentUser,
        activeRole,
        switchDemoRole,
        signInWithGoogle,
        logout,
        authLoading,
        dataLoading,
        jobs,
        setJobs,
        candidates,
        setCandidates,
        resumes,
        setResumes,
        analyses,
        setAnalyses,
        applications,
        setApplications,
        drives,
        setDrives,
        users,
        setUsers,
        mockInterviews,
        setMockInterviews,
        toasts,
        addToast,
        dismissToast,
        refreshOverview,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
