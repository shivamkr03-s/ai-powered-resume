import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export interface EducationEntry {
  institution: string;
  degree: string;
  year: string;
  gpa?: string;
}

export interface ExperienceEntry {
  company: string;
  role: string;
  duration: string;
  highlights: string[];
}

export interface ProjectEntry {
  name: string;
  techStack: string[];
  summary: string;
}

export interface ExtractedProfileData {
  name: string;
  contact: string;
  education: EducationEntry[];
  skills: string[];
  projects: ProjectEntry[];
  experience: ExperienceEntry[];
  certifications: string[];
}

export interface SectionSuggestion {
  section: string;
  priority: 'High' | 'Medium' | 'Low';
  suggestion: string;
}

export interface BulletRewrite {
  before: string;
  after: string;
  rationale: string;
}

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    name: text('name').notNull(),
    role: text('role').notNull().default('candidate'), // 'candidate' | 'recruiter' | 'admin'
    avatarUrl: text('avatar_url'),
    isApproved: boolean('is_approved').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('users_email_idx').on(table.email), index('users_role_idx').on(table.role)]
);

export const companies = pgTable('companies', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  industry: text('industry').notNull(),
  website: text('website'),
  location: text('location').notNull(),
  description: text('description').notNull(),
  recruiterUid: text('recruiter_uid'),
  verified: boolean('verified').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const candidateProfiles = pgTable(
  'candidate_profiles',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    fullName: text('full_name').notNull(),
    email: text('email').notNull(),
    phone: text('phone').default(''),
    location: text('location').default('Bengaluru, India'),
    department: text('department').default('Computer Science'),
    graduationYear: integer('graduation_year').default(2026),
    cgpa: doublePrecision('cgpa').default(8.5),
    targetRole: text('target_role').default('Software Engineer'),
    headline: text('headline').default(''),
    bio: text('bio').default(''),
    skills: jsonb('skills').$type<string[]>().default([]).notNull(),
    education: jsonb('education').$type<EducationEntry[]>().default([]).notNull(),
    experience: jsonb('experience').$type<ExperienceEntry[]>().default([]).notNull(),
    projects: jsonb('projects').$type<ProjectEntry[]>().default([]).notNull(),
    certifications: jsonb('certifications').$type<string[]>().default([]).notNull(),
    linkedinUrl: text('linkedin_url').default(''),
    githubUrl: text('github_url').default(''),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('candidate_profiles_target_role_idx').on(table.targetRole)]
);

export const resumes = pgTable(
  'resumes',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    fileName: text('file_name').notNull(),
    fileType: text('file_type').notNull(),
    fileSize: integer('file_size').notNull(),
    extractedText: text('extracted_text').notNull(),
    targetRole: text('target_role').notNull(),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('resumes_user_id_idx').on(table.userId)]
);

export const resumeAnalyses = pgTable(
  'resume_analyses',
  {
    id: serial('id').primaryKey(),
    resumeId: integer('resume_id')
      .references(() => resumes.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    overallScore: integer('overall_score').notNull(),
    atsScore: integer('ats_score').notNull(),
    contentScore: integer('content_score').notNull(),
    formattingScore: integer('formatting_score').notNull(),
    keywordScore: integer('keyword_score').notNull(),
    impactScore: integer('impact_score').notNull(),
    grammarScore: integer('grammar_score').notNull(),
    targetRole: text('target_role').notNull(),
    extractedProfile: jsonb('extracted_profile').$type<ExtractedProfileData>().notNull(),
    strengths: jsonb('strengths').$type<string[]>().default([]).notNull(),
    weaknesses: jsonb('weaknesses').$type<string[]>().default([]).notNull(),
    sectionSuggestions: jsonb('section_suggestions').$type<SectionSuggestion[]>().default([]).notNull(),
    bulletRewrites: jsonb('bullet_rewrites').$type<BulletRewrite[]>().default([]).notNull(),
    missingSkills: jsonb('missing_skills').$type<string[]>().default([]).notNull(),
    jdMatchScore: integer('jd_match_score'),
    jdMissingKeywords: jsonb('jd_missing_keywords').$type<string[]>().default([]).notNull(),
    jdChecklist: jsonb('jd_checklist').$type<string[]>().default([]).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('resume_analyses_user_id_idx').on(table.userId)]
);

export const jobs = pgTable(
  'jobs',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id').references(() => companies.id, { onDelete: 'set null' }),
    recruiterId: integer('recruiter_id').references(() => users.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    companyName: text('company_name').notNull(),
    location: text('location').notNull(),
    jobType: text('job_type').notNull().default('Full-time'),
    ctcMin: integer('ctc_min').notNull(), // in LPA
    ctcMax: integer('ctc_max').notNull(), // in LPA
    minCgpa: doublePrecision('min_cgpa').notNull().default(6.5),
    eligibleDepartments: jsonb('eligible_departments').$type<string[]>().default([]).notNull(),
    requiredSkills: jsonb('required_skills').$type<string[]>().default([]).notNull(),
    description: text('description').notNull(),
    deadline: text('deadline').notNull(),
    approvalStatus: text('approval_status').notNull().default('approved'), // 'pending' | 'approved' | 'rejected'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('jobs_approval_idx').on(table.approvalStatus)]
);

export const applications = pgTable(
  'applications',
  {
    id: serial('id').primaryKey(),
    jobId: integer('job_id')
      .references(() => jobs.id, { onDelete: 'cascade' })
      .notNull(),
    candidateId: integer('candidate_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    resumeId: integer('resume_id').references(() => resumes.id, { onDelete: 'set null' }),
    status: text('status').notNull().default('Applied'), // 'Applied' | 'Shortlisted' | 'Interview' | 'Offer' | 'Rejected'
    matchScore: integer('match_score').notNull().default(75),
    aiSummary: text('ai_summary').default(''),
    whyMatches: text('why_matches').default(''),
    coverLetter: text('cover_letter').default(''),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('applications_job_id_idx').on(table.jobId),
    index('applications_candidate_id_idx').on(table.candidateId),
  ]
);

export const interviews = pgTable('interviews', {
  id: serial('id').primaryKey(),
  applicationId: integer('application_id')
    .references(() => applications.id, { onDelete: 'cascade' })
    .notNull(),
  jobId: integer('job_id')
    .references(() => jobs.id, { onDelete: 'cascade' })
    .notNull(),
  candidateId: integer('candidate_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  recruiterId: integer('recruiter_id').references(() => users.id, { onDelete: 'set null' }),
  scheduledAt: text('scheduled_at').notNull(),
  mode: text('mode').notNull().default('Video'),
  meetingLink: text('meeting_link').default(''),
  notes: text('notes').default(''),
  status: text('status').notNull().default('Scheduled'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const mockInterviewSessions = pgTable('mock_interview_sessions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  targetRole: text('target_role').notNull(),
  question: text('question').notNull(),
  answer: text('answer').notNull(),
  score: integer('score').notNull(),
  feedback: text('feedback').notNull(),
  improvements: jsonb('improvements').$type<string[]>().default([]).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const placementDrives = pgTable('placement_drives', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  companyName: text('company_name').notNull(),
  role: text('role').notNull(),
  packageLpa: doublePrecision('package_lpa').notNull(),
  minCgpa: doublePrecision('min_cgpa').notNull(),
  departments: jsonb('departments').$type<string[]>().default([]).notNull(),
  driveDate: text('drive_date').notNull(),
  status: text('status').notNull().default('Upcoming'), // 'Upcoming' | 'Active' | 'Completed'
  shortlistedCount: integer('shortlisted_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Drizzle Relations
export const usersRelations = relations(users, ({ one, many }) => ({
  candidateProfile: one(candidateProfiles, {
    fields: [users.id],
    references: [candidateProfiles.userId],
  }),
  resumes: many(resumes),
  analyses: many(resumeAnalyses),
  applications: many(applications),
  mockInterviews: many(mockInterviewSessions),
  notifications: many(notifications),
}));

export const resumesRelations = relations(resumes, ({ one, many }) => ({
  user: one(users, { fields: [resumes.userId], references: [users.id] }),
  analyses: many(resumeAnalyses),
}));

export const resumeAnalysesRelations = relations(resumeAnalyses, ({ one }) => ({
  resume: one(resumes, { fields: [resumeAnalyses.resumeId], references: [resumes.id] }),
  user: one(users, { fields: [resumeAnalyses.userId], references: [users.id] }),
}));

export const jobsRelations = relations(jobs, ({ one, many }) => ({
  company: one(companies, { fields: [jobs.companyId], references: [companies.id] }),
  recruiter: one(users, { fields: [jobs.recruiterId], references: [users.id] }),
  applications: many(applications),
}));

export const applicationsRelations = relations(applications, ({ one, many }) => ({
  job: one(jobs, { fields: [applications.jobId], references: [jobs.id] }),
  candidate: one(users, { fields: [applications.candidateId], references: [users.id] }),
  resume: one(resumes, { fields: [applications.resumeId], references: [resumes.id] }),
  interviews: many(interviews),
}));
