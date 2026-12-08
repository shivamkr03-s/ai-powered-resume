import express, { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from './db/index.ts';
import {
  applications,
  candidateProfiles,
  interviews,
  jobs,
  mockInterviewSessions,
  notifications,
  placementDrives,
  resumeAnalyses,
  resumes,
  users,
} from './db/schema.ts';
import { ensureSeedData } from './db/seed.ts';
import { DEMO_PUBLIC_OVERVIEW } from './db/demoFallback.ts';
import { extractResumeText } from './lib/fileParser.ts';
import {
  analyzeResumeWithAI,
  evaluateMockInterviewWithAI,
  generateCoverLetterWithAI,
  rankBulkResumesWithAI,
} from './lib/gemini-ai.ts';
import { AuthRequest, requireAuth, requireRole } from './middleware/auth.ts';
import {
  calculateEligibility,
  computeKeywordMatch,
  csvEscapeRow,
  MAX_RESUME_SIZE_BYTES,
  sanitizeTextInput,
  validateFileMetadata,
} from './utils/resumeAnalytics.ts';

const app = express();

const configuredOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use((req: Request, res: Response, next: NextFunction) => {
  const origin = req.headers.origin;
  if (origin) {
    if (configuredOrigins.length === 0 || configuredOrigins.includes(origin) || configuredOrigins.includes('*')) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
  } else {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
  res.setHeader('Access-Control-Max-Age', '86400');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  next();
});

app.use(express.json({ limit: '4mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// Simple sliding-window rate limiter for AI endpoints
const aiRateStore = new Map<string, number[]>();
function rateLimitAI(maxRequests = 20, windowMs = 60_000) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = (req as AuthRequest).dbUser?.uid || req.ip || 'anonymous';
    const now = Date.now();
    const hits = (aiRateStore.get(key) || []).filter((ts) => now - ts < windowMs);
    if (hits.length >= maxRequests) {
      return res.status(429).json({
        error: 'Rate limit reached for AI analysis. Please wait a minute and try again.',
      });
    }
    hits.push(now);
    aiRateStore.set(key, hits);
    next();
  };
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_RESUME_SIZE_BYTES, files: 10 },
});

let seedChecked = false;
async function ensureSeededSafely() {
  if (seedChecked) return;
  try {
    await ensureSeedData();
    seedChecked = true;
  } catch (err) {
    console.error('Lazy seed check error:', err);
  }
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'placeiq' });
});

// Public overview endpoint (read-only seeded platform preview for landing + demo explorer)
app.get('/api/public/overview', async (_req, res) => {
  if (!process.env.SQL_HOST) {
    return res.json(DEMO_PUBLIC_OVERVIEW);
  }

  try {
    await ensureSeededSafely();

    const [allJobs, allProfiles, allAnalyses, allDrives, allApps, allResumes] = await Promise.all([
      db.select().from(jobs).orderBy(desc(jobs.id)),
      db.select().from(candidateProfiles).orderBy(candidateProfiles.id),
      db.select().from(resumeAnalyses).orderBy(desc(resumeAnalyses.id)),
      db.select().from(placementDrives).orderBy(desc(placementDrives.id)),
      db.select().from(applications).orderBy(desc(applications.id)),
      db.select().from(resumes).orderBy(desc(resumes.id)),
    ]);

    const allUsers = await db
      .select({
        id: users.id,
        uid: users.uid,
        name: users.name,
        email: users.email,
        role: users.role,
        avatarUrl: users.avatarUrl,
        isApproved: users.isApproved,
        createdAt: users.createdAt,
      })
      .from(users);

    if (allJobs.length === 0 && allAnalyses.length === 0) {
      return res.json(DEMO_PUBLIC_OVERVIEW);
    }

    res.json({
      jobs: allJobs,
      candidates: allProfiles.map((p) => {
        const userRow = allUsers.find((u) => u.id === p.userId);
        const latestAnalysis = allAnalyses.find((a) => a.userId === p.userId);
        return {
          ...p,
          avatarUrl: userRow?.avatarUrl || null,
          latestScore: latestAnalysis?.overallScore ?? 78,
        };
      }),
      analyses: allAnalyses,
      resumes: allResumes,
      drives: allDrives,
      applications: allApps,
      users: allUsers,
    });
  } catch (err) {
    console.error('Error loading public overview (returning demo snapshot):', err);
    res.json(DEMO_PUBLIC_OVERVIEW);
  }
});

// Public rate-limited Live Resume Analyser Demo (no DB writes)
app.post('/api/public/demo-analyze', rateLimitAI(15, 60_000), upload.single('file'), async (req, res) => {
  try {
    const targetRole = z
      .string()
      .min(2)
      .max(80)
      .catch('Software Engineer')
      .parse(req.body?.targetRole);
    const jobDescription =
      typeof req.body?.jobDescription === 'string'
        ? sanitizeTextInput(req.body.jobDescription, 6000)
        : undefined;

    let resumeText = '';
    if (req.file) {
      const check = validateFileMetadata(req.file.originalname, req.file.mimetype, req.file.size);
      if (!check.valid) {
        return res.status(400).json({ error: check.error });
      }
      try {
        resumeText = await extractResumeText(req.file.buffer, check.extension);
      } catch (parseErr: any) {
        const isCorruptHeader = /Invalid or corrupted PDF/i.test(parseErr?.message || '');
        const fallbackBodyText =
          typeof req.body?.resumeText === 'string' ? sanitizeTextInput(req.body.resumeText, 18000) : '';
        if (!isCorruptHeader && fallbackBodyText.length >= 40) {
          resumeText = fallbackBodyText;
        } else {
          throw parseErr;
        }
      }
    } else if (typeof req.body?.resumeText === 'string') {
      resumeText = sanitizeTextInput(req.body.resumeText, 18000);
    }

    if (!resumeText || resumeText.length < 40) {
      return res.status(400).json({
        error: 'Please upload a valid PDF/DOCX file or provide at least 40 characters of resume text.',
      });
    }

    const { analysis, engine } = await analyzeResumeWithAI(resumeText, targetRole, jobDescription);
    res.json({ analysis, engine, extractedTextPreview: resumeText.slice(0, 600) });
  } catch (err: any) {
    console.error('Demo resume analyze error:', err);
    res.status(400).json({ error: err?.message || 'Failed to analyze resume.' });
  }
});

// Authenticated User Session & Role Management
app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = req.dbUser!;
    const [profileRows, notifRows] = await Promise.all([
      db.select().from(candidateProfiles).where(eq(candidateProfiles.userId, dbUser.id)).limit(1),
      db.select().from(notifications).where(eq(notifications.userId, dbUser.id)).orderBy(desc(notifications.createdAt)),
    ]);

    res.json({
      user: dbUser,
      profile: profileRows[0] || null,
      notifications: notifRows,
    });
  } catch (err) {
    console.error('Error fetching auth profile:', err);
    res.status(500).json({ error: 'Failed to load user profile.' });
  }
});

app.patch('/api/auth/role', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({ role: z.enum(['candidate', 'recruiter', 'admin']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid role selected.' });
    }

    const updated = await db
      .update(users)
      .set({ role: parsed.data.role, updatedAt: new Date() })
      .where(eq(users.id, req.dbUser!.id))
      .returning();

    res.json({ user: updated[0] });
  } catch (err) {
    console.error('Role update error:', err);
    res.status(500).json({ error: 'Failed to update role.' });
  }
});

// Candidate Resume Upload, Analysis, History & Permanent Delete
app.get('/api/resumes', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userResumes = await db
      .select()
      .from(resumes)
      .where(eq(resumes.userId, req.dbUser!.id))
      .orderBy(desc(resumes.createdAt));

    const userAnalyses = await db
      .select()
      .from(resumeAnalyses)
      .where(eq(resumeAnalyses.userId, req.dbUser!.id))
      .orderBy(desc(resumeAnalyses.createdAt));

    res.json({ resumes: userResumes, analyses: userAnalyses });
  } catch (err) {
    console.error('Error fetching resumes:', err);
    res.status(500).json({ error: 'Failed to fetch resume history.' });
  }
});

app.post('/api/resumes/upload', requireAuth, rateLimitAI(15, 60_000), upload.single('file'), async (req: AuthRequest, res) => {
  try {
    const targetRole = z.string().min(2).max(80).catch('Software Engineer').parse(req.body?.targetRole);
    const jobDescription =
      typeof req.body?.jobDescription === 'string'
        ? sanitizeTextInput(req.body.jobDescription, 6000)
        : undefined;

    let fileName = 'Pasted_Resume.txt';
    let fileType: 'pdf' | 'docx' | 'txt' = 'txt';
    let fileSize = 0;
    let extractedText = '';

    if (req.file) {
      const check = validateFileMetadata(req.file.originalname, req.file.mimetype, req.file.size);
      if (!check.valid) {
        return res.status(400).json({ error: check.error });
      }
      fileName = req.file.originalname;
      fileType = check.extension;
      fileSize = req.file.size;
      try {
        extractedText = await extractResumeText(req.file.buffer, check.extension);
      } catch (parseErr: any) {
        const isCorruptHeader = /Invalid or corrupted PDF/i.test(parseErr?.message || '');
        const fallbackBodyText =
          typeof req.body?.resumeText === 'string' ? sanitizeTextInput(req.body.resumeText, 18000) : '';
        if (!isCorruptHeader && fallbackBodyText.length >= 40) {
          extractedText = fallbackBodyText;
        } else {
          throw parseErr;
        }
      }
    } else if (typeof req.body?.resumeText === 'string') {
      extractedText = sanitizeTextInput(req.body.resumeText, 18000);
      if (typeof req.body?.fileName === 'string' && req.body.fileName.trim()) {
        fileName = sanitizeTextInput(req.body.fileName, 140);
      }
      if (req.body?.fileType === 'pdf' || req.body?.fileType === 'docx' || req.body?.fileType === 'txt') {
        fileType = req.body.fileType;
      }
      const rawSize = Number(req.body?.fileSize);
      fileSize = Number.isFinite(rawSize) && rawSize > 0 ? Math.min(rawSize, MAX_RESUME_SIZE_BYTES) : Buffer.byteLength(extractedText, 'utf8');
    }

    if (extractedText.length < 40) {
      return res.status(400).json({ error: 'Resume text must be at least 40 characters.' });
    }

    const existing = await db
      .select({ id: resumes.id })
      .from(resumes)
      .where(eq(resumes.userId, req.dbUser!.id));
    const nextVersion = existing.length + 1;

    const insertedResume = await db
      .insert(resumes)
      .values({
        userId: req.dbUser!.id,
        fileName,
        fileType,
        fileSize,
        extractedText,
        targetRole,
        version: nextVersion,
      })
      .returning();

    const { analysis, engine } = await analyzeResumeWithAI(extractedText, targetRole, jobDescription);

    const insertedAnalysis = await db
      .insert(resumeAnalyses)
      .values({
        resumeId: insertedResume[0].id,
        userId: req.dbUser!.id,
        overallScore: analysis.overallScore,
        atsScore: analysis.atsScore,
        contentScore: analysis.contentScore,
        formattingScore: analysis.formattingScore,
        keywordScore: analysis.keywordScore,
        impactScore: analysis.impactScore,
        grammarScore: analysis.grammarScore,
        targetRole,
        extractedProfile: analysis.extractedProfile,
        strengths: analysis.strengths,
        weaknesses: analysis.weaknesses,
        sectionSuggestions: analysis.sectionSuggestions,
        bulletRewrites: analysis.bulletRewrites,
        missingSkills: analysis.missingSkills,
        jdMatchScore: analysis.jdMatchScore,
        jdMissingKeywords: analysis.jdMissingKeywords,
        jdChecklist: analysis.jdChecklist,
      })
      .returning();

    const currentProfile = await db
      .select()
      .from(candidateProfiles)
      .where(eq(candidateProfiles.userId, req.dbUser!.id))
      .limit(1);

    if (currentProfile[0] && currentProfile[0].skills.length === 0) {
      await db
        .update(candidateProfiles)
        .set({
          skills: analysis.extractedProfile.skills,
          education: analysis.extractedProfile.education,
          experience: analysis.extractedProfile.experience,
          projects: analysis.extractedProfile.projects,
          certifications: analysis.extractedProfile.certifications,
          targetRole,
          updatedAt: new Date(),
        })
        .where(eq(candidateProfiles.userId, req.dbUser!.id));
    }

    res.status(201).json({
      resume: insertedResume[0],
      analysis: insertedAnalysis[0],
      engine,
    });
  } catch (err: any) {
    console.error('Resume upload/analyze error:', err);
    res.status(400).json({ error: err?.message || 'Failed to upload and analyze resume.' });
  }
});

app.delete('/api/resumes/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const resumeId = Number(req.params.id);
    if (!Number.isInteger(resumeId) || resumeId <= 0) {
      return res.status(400).json({ error: 'Invalid resume ID.' });
    }
    const deleted = await db
      .delete(resumes)
      .where(eq(resumes.id, resumeId))
      .returning();

    if (deleted.length === 0 || deleted[0].userId !== req.dbUser!.id) {
      return res.status(404).json({ error: 'Resume not found.' });
    }

    res.json({ deleted: true, id: resumeId });
  } catch (err) {
    console.error('Resume delete error:', err);
    res.status(500).json({ error: 'Failed to permanently delete resume.' });
  }
});

// Candidate Profile Builder & Job Recommendations
app.put('/api/candidate/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      fullName: z.string().min(2).max(120),
      phone: z.string().max(40).optional(),
      location: z.string().max(120).optional(),
      department: z.string().max(80).optional(),
      graduationYear: z.number().int().min(2020).max(2035).optional(),
      cgpa: z.number().min(0).max(10).optional(),
      targetRole: z.string().max(80).optional(),
      headline: z.string().max(240).optional(),
      bio: z.string().max(1200).optional(),
      skills: z.array(z.string().max(60)).max(40).optional(),
      linkedinUrl: z.string().max(240).optional(),
      githubUrl: z.string().max(240).optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid profile details provided.' });
    }

    const updated = await db
      .update(candidateProfiles)
      .set({
        ...parsed.data,
        updatedAt: new Date(),
      })
      .where(eq(candidateProfiles.userId, req.dbUser!.id))
      .returning();

    res.json({ profile: updated[0] });
  } catch (err) {
    console.error('Profile update error:', err);
    res.status(500).json({ error: 'Failed to update candidate profile.' });
  }
});

app.get('/api/candidate/recommended-jobs', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [profileRows, approvedJobs, myApps] = await Promise.all([
      db.select().from(candidateProfiles).where(eq(candidateProfiles.userId, req.dbUser!.id)).limit(1),
      db.select().from(jobs).where(eq(jobs.approvalStatus, 'approved')).orderBy(desc(jobs.createdAt)),
      db.select().from(applications).where(eq(applications.candidateId, req.dbUser!.id)),
    ]);

    const profile = profileRows[0];
    const candidateSkills = (profile?.skills || []).map((s) => s.toLowerCase());

    const ranked = approvedJobs.map((job) => {
      const matchedSkills = job.requiredSkills.filter((rs) =>
        candidateSkills.some((cs) => cs.includes(rs.toLowerCase()) || rs.toLowerCase().includes(cs))
      );
      const skillRatio =
        job.requiredSkills.length > 0 ? matchedSkills.length / job.requiredSkills.length : 0.7;
      const eligibility = calculateEligibility(
        { cgpa: profile?.cgpa ?? 8.0, department: profile?.department ?? 'Computer Science' },
        { minCgpa: job.minCgpa, eligibleDepartments: job.eligibleDepartments }
      );
      const matchScore = Math.min(98, Math.max(42, Math.round(skillRatio * 80 + (eligibility.eligible ? 18 : 0))));
      const applied = myApps.find((a) => a.jobId === job.id);

      return {
        ...job,
        matchScore,
        eligible: eligibility.eligible,
        eligibilityReasons: eligibility.reasons,
        whyMatches:
          matchedSkills.length > 0
            ? `Matches ${matchedSkills.length}/${job.requiredSkills.length} required skills (${matchedSkills.join(', ')})`
            : `Aligns with your target role track (${job.location})`,
        applicationStatus: applied?.status || null,
      };
    });

    ranked.sort((a, b) => b.matchScore - a.matchScore);
    res.json({ jobs: ranked });
  } catch (err) {
    console.error('Recommended jobs error:', err);
    res.status(500).json({ error: 'Failed to rank recommended jobs.' });
  }
});

// Applications & Kanban Tracker
app.get('/api/applications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(applications)
      .where(eq(applications.candidateId, req.dbUser!.id))
      .orderBy(desc(applications.updatedAt));
    res.json({ applications: rows });
  } catch (err) {
    console.error('Error loading applications:', err);
    res.status(500).json({ error: 'Failed to load applications.' });
  }
});

app.post('/api/applications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      jobId: z.number().int().positive(),
      coverLetter: z.string().max(5000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid job application request.' });
    }

    const [jobRows, profileRows, resumeRows] = await Promise.all([
      db.select().from(jobs).where(eq(jobs.id, parsed.data.jobId)).limit(1),
      db.select().from(candidateProfiles).where(eq(candidateProfiles.userId, req.dbUser!.id)).limit(1),
      db.select().from(resumes).where(eq(resumes.userId, req.dbUser!.id)).orderBy(desc(resumes.createdAt)).limit(1),
    ]);

    const job = jobRows[0];
    if (!job) return res.status(404).json({ error: 'Job listing not found.' });

    const profile = profileRows[0];
    const matchInfo = computeKeywordMatch(
      `${(profile?.skills || []).join(' ')} ${resumeRows[0]?.extractedText || ''}`,
      `${job.title} ${job.requiredSkills.join(' ')} ${job.description}`
    );

    const inserted = await db
      .insert(applications)
      .values({
        jobId: job.id,
        candidateId: req.dbUser!.id,
        resumeId: resumeRows[0]?.id ?? null,
        status: 'Applied',
        matchScore: matchInfo.matchScore,
        whyMatches: `Matched keywords: ${matchInfo.matchedKeywords.slice(0, 5).join(', ') || 'Profile match'}`,
        aiSummary: `${req.dbUser!.name} (${profile?.department || 'Engineering'}, ${profile?.cgpa ?? 8.0} CGPA)`,
        coverLetter: parsed.data.coverLetter || '',
      })
      .returning();

    res.status(201).json({ application: inserted[0] });
  } catch (err) {
    console.error('Apply error:', err);
    res.status(500).json({ error: 'Failed to submit application.' });
  }
});

app.patch('/api/applications/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const appId = Number(req.params.id);
    const schema = z.object({
      status: z.enum(['Applied', 'Shortlisted', 'Interview', 'Offer', 'Rejected']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !Number.isInteger(appId)) {
      return res.status(400).json({ error: 'Invalid status update.' });
    }

    const updated = await db
      .update(applications)
      .set({ status: parsed.data.status, updatedAt: new Date() })
      .where(eq(applications.id, appId))
      .returning();

    res.json({ application: updated[0] });
  } catch (err) {
    console.error('Update application status error:', err);
    res.status(500).json({ error: 'Failed to update application status.' });
  }
});

// Candidate AI Mock Interview & Cover Letter
app.get('/api/candidate/mock-interviews', requireAuth, async (req: AuthRequest, res) => {
  try {
    const sessions = await db
      .select()
      .from(mockInterviewSessions)
      .where(eq(mockInterviewSessions.userId, req.dbUser!.id))
      .orderBy(desc(mockInterviewSessions.createdAt));
    res.json({ sessions });
  } catch (err) {
    console.error('Mock interviews load error:', err);
    res.status(500).json({ error: 'Failed to load mock interview history.' });
  }
});

app.post('/api/candidate/mock-interviews', requireAuth, rateLimitAI(15, 60_000), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      targetRole: z.string().min(2).max(80),
      question: z.string().min(10).max(500),
      answer: z.string().min(20).max(4000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please provide an answer of at least 20 characters.' });
    }

    const evaluation = await evaluateMockInterviewWithAI(
      parsed.data.targetRole,
      parsed.data.question,
      parsed.data.answer
    );

    const inserted = await db
      .insert(mockInterviewSessions)
      .values({
        userId: req.dbUser!.id,
        targetRole: parsed.data.targetRole,
        question: parsed.data.question,
        answer: parsed.data.answer,
        score: evaluation.score,
        feedback: evaluation.feedback,
        improvements: evaluation.improvements,
      })
      .returning();

    res.status(201).json({ session: inserted[0] });
  } catch (err) {
    console.error('Mock interview eval error:', err);
    res.status(500).json({ error: 'Failed to evaluate mock interview response.' });
  }
});

app.post('/api/candidate/cover-letter', requireAuth, rateLimitAI(15, 60_000), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({ jobId: z.number().int().positive() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid job selection.' });

    const [jobRows, profileRows] = await Promise.all([
      db.select().from(jobs).where(eq(jobs.id, parsed.data.jobId)).limit(1),
      db.select().from(candidateProfiles).where(eq(candidateProfiles.userId, req.dbUser!.id)).limit(1),
    ]);

    const job = jobRows[0];
    if (!job) return res.status(404).json({ error: 'Job not found.' });
    const profile = profileRows[0];

    const coverLetter = await generateCoverLetterWithAI({
      candidateName: profile?.fullName || req.dbUser!.name,
      skills: profile?.skills || ['Problem Solving', 'Teamwork'],
      headline: profile?.headline || '',
      jobTitle: job.title,
      companyName: job.companyName,
      jobDescription: job.description,
    });

    res.json({ coverLetter });
  } catch (err) {
    console.error('Cover letter gen error:', err);
    res.status(500).json({ error: 'Failed to generate tailored cover letter.' });
  }
});

// Recruiter Routes
app.post('/api/recruiter/jobs', requireAuth, requireRole('recruiter', 'admin'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      title: z.string().min(3).max(120),
      companyName: z.string().min(2).max(120),
      location: z.string().min(2).max(100),
      jobType: z.string().min(2).max(40).default('Full-time'),
      ctcMin: z.number().int().min(1).max(200),
      ctcMax: z.number().int().min(1).max(200),
      minCgpa: z.number().min(0).max(10).default(7.0),
      eligibleDepartments: z.array(z.string()).default(['All']),
      requiredSkills: z.array(z.string()).min(1),
      description: z.string().min(20).max(4000),
      deadline: z.string().min(4).max(40),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please complete all required job fields.' });
    }

    const inserted = await db
      .insert(jobs)
      .values({
        recruiterId: req.dbUser!.id,
        ...parsed.data,
        approvalStatus: req.dbUser!.role === 'admin' ? 'approved' : 'pending',
      })
      .returning();

    res.status(201).json({ job: inserted[0] });
  } catch (err) {
    console.error('Create job error:', err);
    res.status(500).json({ error: 'Failed to post job.' });
  }
});

app.get('/api/recruiter/jobs/:jobId/applicants', requireAuth, requireRole('recruiter', 'admin'), async (req, res) => {
  try {
    const jobId = Number(req.params.jobId);
    if (!Number.isInteger(jobId)) return res.status(400).json({ error: 'Invalid job ID.' });

    const appRows = await db
      .select()
      .from(applications)
      .where(eq(applications.jobId, jobId))
      .orderBy(desc(applications.matchScore));

    const profiles = await db.select().from(candidateProfiles);
    const enriched = appRows.map((a) => {
      const profile = profiles.find((p) => p.userId === a.candidateId);
      return {
        ...a,
        candidateName: profile?.fullName || 'Candidate',
        cgpa: profile?.cgpa ?? 8.0,
        department: profile?.department || 'Engineering',
        skills: profile?.skills || [],
      };
    });

    res.json({ applicants: enriched });
  } catch (err) {
    console.error('Fetch applicants error:', err);
    res.status(500).json({ error: 'Failed to fetch ranked applicants.' });
  }
});

app.post('/api/recruiter/interviews', requireAuth, requireRole('recruiter', 'admin'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      applicationId: z.number().int().positive(),
      jobId: z.number().int().positive(),
      candidateId: z.number().int().positive(),
      scheduledAt: z.string().min(4).max(80),
      mode: z.enum(['Video', 'In-Person', 'Phone']).default('Video'),
      meetingLink: z.string().max(300).optional(),
      notes: z.string().max(500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid interview schedule input.' });

    const [created] = await db
      .insert(interviews)
      .values({
        ...parsed.data,
        recruiterId: req.dbUser!.id,
      })
      .returning();

    await db
      .update(applications)
      .set({ status: 'Interview', updatedAt: new Date() })
      .where(eq(applications.id, parsed.data.applicationId));

    res.status(201).json({ interview: created });
  } catch (err) {
    console.error('Schedule interview error:', err);
    res.status(500).json({ error: 'Failed to schedule interview.' });
  }
});

app.post(
  '/api/recruiter/bulk-screen',
  requireAuth,
  requireRole('recruiter', 'admin'),
  rateLimitAI(10, 60_000),
  upload.array('files', 10),
  async (req, res) => {
    try {
      const jd = sanitizeTextInput(String(req.body?.jobDescription || ''), 5000);
      if (jd.length < 20) {
        return res.status(400).json({ error: 'Please provide a job description (at least 20 characters).' });
      }

      const files = (req.files as Express.Multer.File[]) || [];
      if (files.length === 0) {
        return res.status(400).json({ error: 'Please upload at least one PDF or DOCX resume.' });
      }

      const extractedItems: { fileName: string; text: string }[] = [];
      for (const f of files) {
        const check = validateFileMetadata(f.originalname, f.mimetype, f.size);
        if (!check.valid) continue;
        try {
          const text = await extractResumeText(f.buffer, check.extension);
          extractedItems.push({ fileName: f.originalname, text });
        } catch {
          extractedItems.push({ fileName: f.originalname, text: '' });
        }
      }

      const ranked = await rankBulkResumesWithAI(extractedItems, jd);
      res.json({ results: ranked });
    } catch (err) {
      console.error('Bulk screen error:', err);
      res.status(500).json({ error: 'Bulk resume screening failed.' });
    }
  }
);

// Admin / Placement Officer Routes
app.patch('/api/admin/jobs/:id/approval', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const jobId = Number(req.params.id);
    const schema = z.object({ approvalStatus: z.enum(['approved', 'rejected', 'pending']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !Number.isInteger(jobId)) {
      return res.status(400).json({ error: 'Invalid approval request.' });
    }

    const updated = await db
      .update(jobs)
      .set({ approvalStatus: parsed.data.approvalStatus })
      .where(eq(jobs.id, jobId))
      .returning();

    res.json({ job: updated[0] });
  } catch (err) {
    console.error('Job approval update error:', err);
    res.status(500).json({ error: 'Failed to update job approval.' });
  }
});

app.post('/api/admin/drives', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const schema = z.object({
      title: z.string().min(3).max(120),
      companyName: z.string().min(2).max(120),
      role: z.string().min(2).max(120),
      packageLpa: z.number().min(1).max(200),
      minCgpa: z.number().min(0).max(10),
      departments: z.array(z.string()).min(1),
      driveDate: z.string().min(4).max(40),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid placement drive fields.' });

    const profiles = await db.select().from(candidateProfiles);
    const eligibleCount = profiles.filter(
      (p) =>
        calculateEligibility(
          { cgpa: p.cgpa ?? 0, department: p.department ?? '' },
          { minCgpa: parsed.data.minCgpa, eligibleDepartments: parsed.data.departments }
        ).eligible
    ).length;

    const inserted = await db
      .insert(placementDrives)
      .values({
        ...parsed.data,
        status: 'Upcoming',
        shortlistedCount: eligibleCount,
      })
      .returning();

    res.status(201).json({ drive: inserted[0] });
  } catch (err) {
    console.error('Create placement drive error:', err);
    res.status(500).json({ error: 'Failed to create placement drive.' });
  }
});

app.get('/api/admin/reports/export', requireAuth, requireRole('admin'), async (_req, res) => {
  try {
    const [profiles, allApps, allJobs] = await Promise.all([
      db.select().from(candidateProfiles),
      db.select().from(applications),
      db.select().from(jobs),
    ]);

    const headers = ['Candidate Name', 'Email', 'Department', 'CGPA', 'Target Role', 'Applications', 'Latest Status', 'Top Matched Job'];
    const lines = [csvEscapeRow(headers)];

    for (const p of profiles) {
      const candApps = allApps.filter((a) => a.candidateId === p.userId);
      const topApp = candApps.sort((a, b) => b.matchScore - a.matchScore)[0];
      const topJob = topApp ? allJobs.find((j) => j.id === topApp.jobId) : null;
      lines.push(
        csvEscapeRow([
          p.fullName,
          p.email,
          p.department,
          p.cgpa,
          p.targetRole,
          candApps.length,
          topApp?.status || 'No applications',
          topJob ? `${topJob.companyName} - ${topJob.title}` : '-',
        ])
      );
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="placeiq-placement-report.csv"');
    res.send(lines.join('\n'));
  } catch (err) {
    console.error('CSV export error:', err);
    res.status(500).json({ error: 'Failed to export placement report.' });
  }
});

// Ensure unmatched /api/* routes and Multer/upload errors always return valid JSON
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

app.use('/api', (err: any, _req: Request, res: Response, _next: NextFunction) => {
  if (err?.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({
      error: 'File exceeds the 5 MB limit. Please compress your resume and try again.',
    });
  }
  console.error('API middleware error:', err);
  res.status(err?.status || 500).json({
    error: err?.message || 'Unexpected server error while processing API request.',
  });
});

export default app;
