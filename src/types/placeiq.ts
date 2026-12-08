import type {
  BulletRewrite,
  EducationEntry,
  ExperienceEntry,
  ExtractedProfileData,
  ProjectEntry,
  SectionSuggestion,
} from '../db/schema.ts';

export type {
  BulletRewrite,
  EducationEntry,
  ExperienceEntry,
  ExtractedProfileData,
  ProjectEntry,
  SectionSuggestion,
};

export type UserRole = 'candidate' | 'recruiter' | 'admin';

export interface UserSummary {
  id: number;
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  avatarUrl: string | null;
  isApproved: boolean;
}

export interface CandidateProfileRecord {
  id: number;
  userId: number;
  fullName: string;
  email: string;
  phone: string;
  location: string;
  department: string;
  graduationYear: number;
  cgpa: number;
  targetRole: string;
  headline: string;
  bio: string;
  skills: string[];
  education: EducationEntry[];
  experience: ExperienceEntry[];
  projects: ProjectEntry[];
  certifications: string[];
  linkedinUrl: string;
  githubUrl: string;
  avatarUrl?: string | null;
  latestScore?: number;
}

export interface ResumeRecord {
  id: number;
  userId: number;
  fileName: string;
  fileType: string;
  fileSize: number;
  extractedText: string;
  targetRole: string;
  version: number;
  createdAt: string;
}

export interface ResumeAnalysisRecord {
  id?: number;
  resumeId?: number;
  userId?: number;
  overallScore: number;
  atsScore: number;
  contentScore: number;
  formattingScore: number;
  keywordScore: number;
  impactScore: number;
  grammarScore: number;
  targetRole: string;
  extractedProfile: ExtractedProfileData;
  strengths: string[];
  weaknesses: string[];
  sectionSuggestions: SectionSuggestion[];
  bulletRewrites: BulletRewrite[];
  missingSkills: string[];
  jdMatchScore: number | null;
  jdMissingKeywords: string[];
  jdChecklist: string[];
  createdAt?: string;
}

export interface JobRecord {
  id: number;
  companyId?: number | null;
  recruiterId?: number | null;
  title: string;
  companyName: string;
  location: string;
  jobType: string;
  ctcMin: number;
  ctcMax: number;
  minCgpa: number;
  eligibleDepartments: string[];
  requiredSkills: string[];
  description: string;
  deadline: string;
  approvalStatus: 'pending' | 'approved' | 'rejected';
  createdAt?: string;
  matchScore?: number;
  eligible?: boolean;
  eligibilityReasons?: string[];
  whyMatches?: string;
  applicationStatus?: string | null;
}

export type ApplicationStatus = 'Applied' | 'Shortlisted' | 'Interview' | 'Offer' | 'Rejected';

export interface ApplicationRecord {
  id: number;
  jobId: number;
  candidateId: number;
  resumeId?: number | null;
  status: ApplicationStatus;
  matchScore: number;
  aiSummary?: string;
  whyMatches?: string;
  coverLetter?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface PlacementDriveRecord {
  id: number;
  title: string;
  companyName: string;
  role: string;
  packageLpa: number;
  minCgpa: number;
  departments: string[];
  driveDate: string;
  status: string;
  shortlistedCount: number;
}

export interface MockInterviewRecord {
  id: number;
  userId: number;
  targetRole: string;
  question: string;
  answer: string;
  score: number;
  feedback: string;
  improvements: string[];
  createdAt?: string;
}

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}
