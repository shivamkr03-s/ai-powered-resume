import { count } from 'drizzle-orm';
import { db } from './index.ts';
import {
  applications,
  candidateProfiles,
  companies,
  interviews,
  jobs,
  mockInterviewSessions,
  notifications,
  placementDrives,
  resumeAnalyses,
  resumes,
  users,
} from './schema.ts';

export async function ensureSeedData() {
  const existing = await db.select({ value: count() }).from(users);
  if ((existing[0]?.value ?? 0) > 0) {
    return;
  }

  console.log('Seeding PlaceIQ PostgreSQL database with demo candidates, recruiters, jobs, and drives...');

  const insertedUsers = await db
    .insert(users)
    .values([
      {
        uid: 'demo-cand-aarav',
        email: 'aarav.mehta@campus.edu',
        name: 'Aarav Mehta',
        role: 'candidate',
        avatarUrl: '/src/assets/images/avatar_candidate_aarav_1796712010180.jpg',
        isApproved: true,
      },
      {
        uid: 'demo-cand-priya',
        email: 'priya.nair@campus.edu',
        name: 'Priya Nair',
        role: 'candidate',
        avatarUrl: '/src/assets/images/avatar_candidate_priya_1796712008736.jpg',
        isApproved: true,
      },
      {
        uid: 'demo-cand-rohan',
        email: 'rohan.kapoor@campus.edu',
        name: 'Rohan Kapoor',
        role: 'candidate',
        avatarUrl: null,
        isApproved: true,
      },
      {
        uid: 'demo-rec-elena',
        email: 'elena.rostova@veridiancloud.io',
        name: 'Elena Rostova',
        role: 'recruiter',
        avatarUrl: '/src/assets/images/avatar_recruiter_elena_1796712010247.jpg',
        isApproved: true,
      },
      {
        uid: 'demo-rec-marcus',
        email: 'marcus.vance@finscale.ai',
        name: 'Marcus Vance',
        role: 'recruiter',
        avatarUrl: null,
        isApproved: true,
      },
      {
        uid: 'demo-admin-officer',
        email: 'placement.cell@campus.edu',
        name: 'Dr. Kavita Iyer',
        role: 'admin',
        avatarUrl: null,
        isApproved: true,
      },
    ])
    .returning();

  const [aarav, priya, rohan, elena, marcus] = insertedUsers;

  const insertedCompanies = await db
    .insert(companies)
    .values([
      {
        name: 'Veridian Cloud',
        industry: 'Cloud Infrastructure',
        website: 'https://veridiancloud.io',
        location: 'Bengaluru',
        description: 'High-throughput distributed storage and observability control planes.',
        recruiterUid: elena.uid,
        verified: true,
      },
      {
        name: 'FinScale AI',
        industry: 'Fintech & ML',
        website: 'https://finscale.ai',
        location: 'Hyderabad',
        description: 'Real-time credit underwriting and fraud telemetry engines.',
        recruiterUid: marcus.uid,
        verified: true,
      },
      {
        name: 'SiliconCore Micro',
        industry: 'Semiconductors & Embedded',
        website: 'https://siliconcore.example',
        location: 'Pune',
        description: 'Low-power RISC-V edge inference accelerators and firmware tooling.',
        recruiterUid: elena.uid,
        verified: true,
      },
    ])
    .returning();

  await db.insert(candidateProfiles).values([
    {
      userId: aarav.id,
      fullName: 'Aarav Mehta',
      email: aarav.email,
      phone: '+91 98450 22190',
      location: 'Bengaluru, India',
      department: 'Computer Science',
      graduationYear: 2026,
      cgpa: 8.9,
      targetRole: 'Software Engineer',
      headline: 'Full-Stack & Distributed Systems Undergraduate · TypeScript, Go, PostgreSQL',
      bio: 'Final-year CSE student building resilient web applications, API gateways, and developer tooling.',
      skills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'Docker', 'Go', 'REST API', 'Git'],
      education: [
        {
          institution: 'National Institute of Technology',
          degree: 'B.Tech in Computer Science & Engineering',
          year: '2022 – 2026',
          gpa: '8.9 / 10',
        },
      ],
      experience: [
        {
          company: 'KitePay Systems',
          role: 'Software Engineering Intern',
          duration: 'May 2025 – Jul 2025',
          highlights: [
            'Reduced webhook delivery p95 latency by 34% by introducing Redis-backed worker queues.',
            'Built automated integration test harness covering 42 payment reconciliation endpoints.',
          ],
        },
      ],
      projects: [
        {
          name: 'PulseDB Query Profiler',
          techStack: ['TypeScript', 'PostgreSQL', 'React'],
          summary: 'Visualizes slow Postgres execution plans and suggests composite indexes.',
        },
      ],
      certifications: ['AWS Certified Cloud Practitioner'],
      linkedinUrl: 'https://linkedin.com/in/aarav-mehta',
      githubUrl: 'https://github.com/aarav-mehta',
    },
    {
      userId: priya.id,
      fullName: 'Priya Nair',
      email: priya.email,
      phone: '+91 98201 77412',
      location: 'Hyderabad, India',
      department: 'Data Science',
      graduationYear: 2026,
      cgpa: 9.2,
      targetRole: 'Data Analyst',
      headline: 'Data Science & Analytics · SQL, Python, dbt, Experimentation',
      bio: 'Turning noisy product telemetry into clear executive metrics and predictive churn models.',
      skills: ['Python', 'SQL', 'Pandas', 'Tableau', 'Power BI', 'A/B Testing', 'PostgreSQL', 'Scikit-Learn'],
      education: [
        {
          institution: 'National Institute of Technology',
          degree: 'B.Tech in Data Science & AI',
          year: '2022 – 2026',
          gpa: '9.2 / 10',
        },
      ],
      experience: [
        {
          company: 'CartGrid Retail',
          role: 'Data Analytics Intern',
          duration: 'Jun 2025 – Aug 2025',
          highlights: [
            'Designed cohort retention dashboards in Tableau tracking 180K weekly active shoppers.',
            'Automated SQL ETL pipelines cutting weekly reporting prep from 6 hours to 15 minutes.',
          ],
        },
      ],
      projects: [
        {
          name: 'CohortIQ Experimentation Engine',
          techStack: ['Python', 'SQL', 'FastAPI'],
          summary: 'Bayesian A/B test calculator with sample-ratio mismatch detection.',
        },
      ],
      certifications: ['Google Data Analytics Professional Certificate'],
      linkedinUrl: 'https://linkedin.com/in/priya-nair',
      githubUrl: 'https://github.com/priya-nair',
    },
    {
      userId: rohan.id,
      fullName: 'Rohan Kapoor',
      email: rohan.email,
      phone: '+91 97654 11890',
      location: 'Pune, India',
      department: 'Electronics & Communication',
      graduationYear: 2026,
      cgpa: 8.1,
      targetRole: 'Core/ECE',
      headline: 'Embedded Firmware & VLSI Design · Embedded C, Verilog, RTOS',
      bio: 'Passionate about low-level firmware bring-up, ARM Cortex-M microcontrollers, and RTL verification.',
      skills: ['Embedded C', 'Verilog', 'RTOS', 'ARM Cortex', 'PCB Design', 'MATLAB', 'Python', 'Git'],
      education: [
        {
          institution: 'National Institute of Technology',
          degree: 'B.Tech in Electronics & Communication',
          year: '2022 – 2026',
          gpa: '8.1 / 10',
        },
      ],
      experience: [
        {
          company: 'AutoSense Labs',
          role: 'Embedded Firmware Intern',
          duration: 'May 2025 – Jul 2025',
          highlights: [
            'Implemented CAN-bus diagnostic telemetry over FreeRTOS on STM32 controllers.',
          ],
        },
      ],
      projects: [
        {
          name: 'RISC-V 5-Stage Pipelined Core',
          techStack: ['Verilog', 'SystemVerilog', 'FPGA'],
          summary: 'Synthesized hazard-forwarding RV32I core verified on Artix-7 FPGA.',
        },
      ],
      certifications: ['ARM Accredited Engineer'],
      linkedinUrl: 'https://linkedin.com/in/rohan-kapoor',
      githubUrl: 'https://github.com/rohan-kapoor',
    },
  ]);

  const insertedJobs = await db
    .insert(jobs)
    .values([
      {
        companyId: insertedCompanies[0].id,
        recruiterId: elena.id,
        title: 'Software Development Engineer I',
        companyName: 'Veridian Cloud',
        location: 'Bengaluru',
        jobType: 'Full-time',
        ctcMin: 18,
        ctcMax: 24,
        minCgpa: 7.5,
        eligibleDepartments: ['Computer Science', 'Information Technology', 'Data Science'],
        requiredSkills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'Docker', 'System Design'],
        description:
          'Build control-plane APIs and developer observability dashboards in TypeScript, Node.js, and PostgreSQL. Own latency budgets, schema migrations, and CI/CD telemetry.',
        deadline: '2027-01-18',
        approvalStatus: 'approved',
      },
      {
        companyId: insertedCompanies[1].id,
        recruiterId: marcus.id,
        title: 'Product Data Analyst',
        companyName: 'FinScale AI',
        location: 'Hyderabad',
        jobType: 'Full-time',
        ctcMin: 14,
        ctcMax: 18,
        minCgpa: 7.5,
        eligibleDepartments: ['Data Science', 'Computer Science', 'Mathematics'],
        requiredSkills: ['SQL', 'Python', 'Pandas', 'Tableau', 'A/B Testing', 'Statistics'],
        description:
          'Analyze credit risk funnels, run experimentation analyses, and partner with ML engineers to track model drift across live underwriting flows.',
        deadline: '2027-01-24',
        approvalStatus: 'approved',
      },
      {
        companyId: insertedCompanies[0].id,
        recruiterId: elena.id,
        title: 'Platform Infrastructure Engineer',
        companyName: 'Veridian Cloud',
        location: 'Bengaluru',
        jobType: 'Full-time',
        ctcMin: 20,
        ctcMax: 26,
        minCgpa: 8.0,
        eligibleDepartments: ['Computer Science', 'Information Technology'],
        requiredSkills: ['Go', 'Docker', 'Kubernetes', 'PostgreSQL', 'CI/CD', 'Linux'],
        description:
          'Design zero-downtime deployment orchestration and high-throughput telemetry ingestion services.',
        deadline: '2027-02-02',
        approvalStatus: 'approved',
      },
      {
        companyId: insertedCompanies[2].id,
        recruiterId: elena.id,
        title: 'Embedded Firmware Engineer',
        companyName: 'SiliconCore Micro',
        location: 'Pune',
        jobType: 'Full-time',
        ctcMin: 15,
        ctcMax: 19,
        minCgpa: 7.0,
        eligibleDepartments: ['Electronics & Communication', 'Electrical Engineering', 'Computer Science'],
        requiredSkills: ['Embedded C', 'RTOS', 'ARM Cortex', 'Verilog', 'Python'],
        description:
          'Develop bare-metal and FreeRTOS board support packages for edge AI inference accelerators.',
        deadline: '2027-01-29',
        approvalStatus: 'approved',
      },
      {
        companyId: insertedCompanies[1].id,
        recruiterId: marcus.id,
        title: 'Growth & Product Marketing Analyst',
        companyName: 'FinScale AI',
        location: 'Remote',
        jobType: 'Internship + PPO',
        ctcMin: 10,
        ctcMax: 13,
        minCgpa: 6.5,
        eligibleDepartments: ['All'],
        requiredSkills: ['Google Analytics', 'SQL', 'Content Strategy', 'A/B Testing', 'CRM'],
        description:
          'Own B2B funnel analytics, product launch positioning, and conversion experiments across enterprise fintech accounts.',
        deadline: '2027-02-10',
        approvalStatus: 'pending',
      },
    ])
    .returning();

  const insertedResumes = await db
    .insert(resumes)
    .values([
      {
        userId: aarav.id,
        fileName: 'Aarav_Mehta_SDE_v1.pdf',
        fileType: 'pdf',
        fileSize: 184320,
        extractedText:
          'Aarav Mehta | aarav.mehta@campus.edu | B.Tech CSE 8.9 CGPA. Intern at KitePay Systems: worked on payment APIs and Redis queues. Skills: TypeScript, React, Node.js, PostgreSQL, Docker.',
        targetRole: 'Software Engineer',
        version: 1,
      },
      {
        userId: aarav.id,
        fileName: 'Aarav_Mehta_SDE_v2.pdf',
        fileType: 'pdf',
        fileSize: 212480,
        extractedText:
          'Aarav Mehta | aarav.mehta@campus.edu | +91 98450 22190 | B.Tech CSE 8.9 CGPA. Software Engineering Intern at KitePay Systems: Reduced webhook delivery p95 latency by 34% via Redis worker queues; built 42 automated endpoint tests. PulseDB Query Profiler in TypeScript, PostgreSQL, React. Skills: TypeScript, React, Node.js, PostgreSQL, Docker, Go, REST API, Git.',
        targetRole: 'Software Engineer',
        version: 2,
      },
      {
        userId: priya.id,
        fileName: 'Priya_Nair_DataAnalyst_v1.pdf',
        fileType: 'pdf',
        fileSize: 196608,
        extractedText:
          'Priya Nair | priya.nair@campus.edu | B.Tech Data Science 9.2 CGPA. Data Analytics Intern at CartGrid Retail: Designed Tableau dashboards for 180K WAU; automated SQL ETL pipelines cutting prep from 6 hours to 15 minutes. Skills: Python, SQL, Pandas, Tableau, Power BI, A/B Testing.',
        targetRole: 'Data Analyst',
        version: 1,
      },
    ])
    .returning();

  await db.insert(resumeAnalyses).values([
    {
      resumeId: insertedResumes[0].id,
      userId: aarav.id,
      overallScore: 71,
      atsScore: 76,
      contentScore: 68,
      formattingScore: 78,
      keywordScore: 72,
      impactScore: 54,
      grammarScore: 80,
      targetRole: 'Software Engineer',
      extractedProfile: {
        name: 'Aarav Mehta',
        contact: 'aarav.mehta@campus.edu',
        education: [{ institution: 'NIT', degree: 'B.Tech CSE', year: '2026', gpa: '8.9' }],
        skills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'Docker'],
        projects: [],
        experience: [{ company: 'KitePay Systems', role: 'SWE Intern', duration: 'Summer 2025', highlights: ['Worked on payment APIs'] }],
        certifications: [],
      },
      strengths: ['Clean core web stack coverage'],
      weaknesses: ['Missing measurable latency or scale numbers'],
      sectionSuggestions: [{ section: 'Experience', priority: 'High', suggestion: 'Add p95 latency or throughput metrics.' }],
      bulletRewrites: [
        {
          before: 'Worked on payment APIs and Redis queues.',
          after: 'Reduced webhook delivery p95 latency by 34% by introducing Redis-backed worker queues.',
          rationale: 'Quantifies performance gain and ownership.',
        },
      ],
      missingSkills: ['System Design', 'CI/CD', 'Unit Testing'],
      jdMatchScore: null,
      jdMissingKeywords: [],
      jdChecklist: [],
    },
    {
      resumeId: insertedResumes[1].id,
      userId: aarav.id,
      overallScore: 86,
      atsScore: 91,
      contentScore: 85,
      formattingScore: 88,
      keywordScore: 84,
      impactScore: 82,
      grammarScore: 87,
      targetRole: 'Software Engineer',
      extractedProfile: {
        name: 'Aarav Mehta',
        contact: 'aarav.mehta@campus.edu · +91 98450 22190',
        education: [{ institution: 'National Institute of Technology', degree: 'B.Tech CSE', year: '2026', gpa: '8.9' }],
        skills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'Docker', 'Go', 'REST API', 'Git'],
        projects: [{ name: 'PulseDB Query Profiler', techStack: ['TypeScript', 'PostgreSQL', 'React'], summary: 'Visualizes slow execution plans.' }],
        experience: [{ company: 'KitePay Systems', role: 'Software Engineering Intern', duration: 'May 2025 – Jul 2025', highlights: ['Reduced webhook delivery p95 latency by 34%'] }],
        certifications: ['AWS Certified Cloud Practitioner'],
      },
      strengths: [
        'Strong quantified internship impact (34% p95 latency reduction, 42 endpoint tests).',
        'High ATS parseability with clean single-column contact and skills structure.',
      ],
      weaknesses: [
        'Missing explicit System Design and CI/CD pipeline keywords for SDE-I loops.',
      ],
      sectionSuggestions: [
        { section: 'Projects', priority: 'Medium', suggestion: 'Add query speedup benchmark for PulseDB Query Profiler.' },
        { section: 'Skills', priority: 'Low', suggestion: 'Surface CI/CD and Kubernetes/Testing frameworks.' },
      ],
      bulletRewrites: [
        {
          before: 'Built automated integration test harness covering 42 payment reconciliation endpoints.',
          after: 'Engineered an automated TypeScript integration harness across 42 payment endpoints, catching 9 regressions prior to release.',
          rationale: 'Connects test coverage directly to defect prevention.',
        },
      ],
      missingSkills: ['System Design', 'CI/CD', 'Kubernetes'],
      jdMatchScore: 88,
      jdMissingKeywords: ['System Design', 'CI/CD'],
      jdChecklist: [
        'Add System Design or distributed caching notes to PulseDB project.',
        'Mention GitHub Actions or CI/CD automation in internship summary.',
      ],
    },
    {
      resumeId: insertedResumes[2].id,
      userId: priya.id,
      overallScore: 89,
      atsScore: 92,
      contentScore: 88,
      formattingScore: 90,
      keywordScore: 91,
      impactScore: 86,
      grammarScore: 89,
      targetRole: 'Data Analyst',
      extractedProfile: {
        name: 'Priya Nair',
        contact: 'priya.nair@campus.edu',
        education: [{ institution: 'NIT', degree: 'B.Tech Data Science & AI', year: '2026', gpa: '9.2' }],
        skills: ['Python', 'SQL', 'Pandas', 'Tableau', 'Power BI', 'A/B Testing'],
        projects: [{ name: 'CohortIQ Experimentation Engine', techStack: ['Python', 'SQL'], summary: 'Bayesian A/B test calculator' }],
        experience: [{ company: 'CartGrid Retail', role: 'Data Analytics Intern', duration: 'Jun 2025 – Aug 2025', highlights: ['Tracked 180K WAU', 'Cut reporting prep from 6h to 15m'] }],
        certifications: ['Google Data Analytics Professional Certificate'],
      },
      strengths: ['Exceptional time-saved quantification (6 hours to 15 minutes).', 'Strong experimentation & BI tool coverage.'],
      weaknesses: ['Include dbt or warehouse modeling terminology if targeting modern analytics teams.'],
      sectionSuggestions: [{ section: 'Skills', priority: 'Low', suggestion: 'Add dbt or BigQuery/Snowflake experience.' }],
      bulletRewrites: [],
      missingSkills: ['dbt', 'Snowflake'],
      jdMatchScore: 91,
      jdMissingKeywords: ['Statistics'],
      jdChecklist: ['Highlight statistical significance methodology in CohortIQ.'],
    },
  ]);

  const insertedApps = await db
    .insert(applications)
    .values([
      {
        jobId: insertedJobs[0].id,
        candidateId: aarav.id,
        resumeId: insertedResumes[1].id,
        status: 'Interview',
        matchScore: 88,
        aiSummary: 'Strong TypeScript/PostgreSQL systems fit with proven internship latency optimization (34% p95 reduction).',
        whyMatches: 'Matches 5/6 core skills (TypeScript, React, Node.js, PostgreSQL, Docker) and exceeds 7.5 CGPA bar (8.9).',
        coverLetter: 'Dear Veridian Cloud team, I am excited to apply for SDE-I...',
      },
      {
        jobId: insertedJobs[2].id,
        candidateId: aarav.id,
        resumeId: insertedResumes[1].id,
        status: 'Shortlisted',
        matchScore: 82,
        aiSummary: 'Solid Go and Docker fundamentals with database profiling project.',
        whyMatches: 'Matches Go, Docker, and PostgreSQL requirements; CGPA 8.9 exceeds 8.0 cutoff.',
      },
      {
        jobId: insertedJobs[1].id,
        candidateId: priya.id,
        resumeId: insertedResumes[2].id,
        status: 'Offer',
        matchScore: 94,
        aiSummary: 'Top-tier analytics candidate with 9.2 CGPA, experimentation engine project, and Tableau scale.',
        whyMatches: 'Matches 100% of SQL, Python, Tableau, and A/B Testing requirements.',
      },
      {
        jobId: insertedJobs[3].id,
        candidateId: rohan.id,
        resumeId: null,
        status: 'Applied',
        matchScore: 85,
        aiSummary: 'Hands-on STM32 FreeRTOS CAN-bus internship and RISC-V Verilog pipeline project.',
        whyMatches: 'Matches Embedded C, RTOS, ARM Cortex, and Verilog requirements.',
      },
    ])
    .returning();

  await db.insert(interviews).values([
    {
      applicationId: insertedApps[0].id,
      jobId: insertedJobs[0].id,
      candidateId: aarav.id,
      recruiterId: elena.id,
      scheduledAt: '2027-01-12 11:00 AM',
      mode: 'Video',
      meetingLink: 'https://meet.placeiq.app/veridian-sde1-aarav',
      notes: 'System Design & PostgreSQL Indexing Deep Dive',
      status: 'Scheduled',
    },
  ]);

  await db.insert(mockInterviewSessions).values([
    {
      userId: aarav.id,
      targetRole: 'Software Engineer',
      question: 'How would you diagnose and fix a sudden spike in p95 API latency backed by PostgreSQL?',
      answer:
        'First I check p95 query timings via pg_stat_statements, inspect EXPLAIN ANALYZE for sequential scans, add covering indexes or composite indexes where selective, and add connection pooling plus Redis caching for hot read paths.',
      score: 86,
      feedback:
        'Strong systematic triage covering observability, query plan inspection, and caching layers. Mentioning lock contention and connection pool saturation would make it complete.',
      improvements: [
        'Check for table/row lock contention and long-running transactions.',
        'Discuss cache invalidation strategy and stampede protection.',
      ],
    },
  ]);

  await db.insert(placementDrives).values([
    {
      title: 'Spring Campus Hiring Drive — Cloud Systems',
      companyName: 'Veridian Cloud',
      role: 'Software Development Engineer I',
      packageLpa: 21.0,
      minCgpa: 7.5,
      departments: ['Computer Science', 'Information Technology', 'Data Science'],
      driveDate: '2027-01-20',
      status: 'Active',
      shortlistedCount: 14,
    },
    {
      title: 'Analytics & Underwriting Cohort',
      companyName: 'FinScale AI',
      role: 'Product Data Analyst',
      packageLpa: 16.5,
      minCgpa: 7.5,
      departments: ['Data Science', 'Computer Science'],
      driveDate: '2027-01-26',
      status: 'Upcoming',
      shortlistedCount: 9,
    },
    {
      title: 'Core VLSI & Embedded Systems Drive',
      companyName: 'SiliconCore Micro',
      role: 'Embedded Firmware Engineer',
      packageLpa: 17.0,
      minCgpa: 7.0,
      departments: ['Electronics & Communication', 'Electrical Engineering'],
      driveDate: '2027-02-04',
      status: 'Upcoming',
      shortlistedCount: 6,
    },
  ]);

  await db.insert(notifications).values([
    {
      userId: aarav.id,
      title: 'Interview Scheduled',
      message: 'Veridian Cloud scheduled your SDE-I technical round for Jan 12 at 11:00 AM.',
      isRead: false,
    },
    {
      userId: priya.id,
      title: 'Offer Extended',
      message: 'FinScale AI extended a full-time Product Data Analyst offer (₹18 LPA).',
      isRead: false,
    },
  ]);

  console.log('PlaceIQ seed complete.');
}

// Allow direct CLI execution via: npx tsx src/db/seed.ts
if (process.argv[1]?.endsWith('seed.ts')) {
  ensureSeedData()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
