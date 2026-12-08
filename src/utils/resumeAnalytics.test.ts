import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateEligibility,
  computeKeywordMatch,
  csvEscapeRow,
  filterCandidates,
  formatCtcRange,
  MAX_RESUME_SIZE_BYTES,
  normalizeAnalysisResult,
  validateFileMetadata,
} from './resumeAnalytics.ts';

test('validateFileMetadata accepts PDF and DOCX under 5 MB', () => {
  const pdfOk = validateFileMetadata('resume.pdf', 'application/pdf', 1024 * 400);
  assert.equal(pdfOk.valid, true);
  if (pdfOk.valid) assert.equal(pdfOk.extension, 'pdf');

  const docxOk = validateFileMetadata(
    'cv.docx',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    1024 * 500
  );
  assert.equal(docxOk.valid, true);
  if (docxOk.valid) assert.equal(docxOk.extension, 'docx');
});

test('validateFileMetadata rejects oversized and unsupported files', () => {
  const tooBig = validateFileMetadata('huge.pdf', 'application/pdf', MAX_RESUME_SIZE_BYTES + 1);
  assert.equal(tooBig.valid, false);

  const badExt = validateFileMetadata('malware.exe', 'application/octet-stream', 1000);
  assert.equal(badExt.valid, false);

  const empty = validateFileMetadata('empty.pdf', 'application/pdf', 0);
  assert.equal(empty.valid, false);
});

test('computeKeywordMatch identifies matched and missing JD keywords', () => {
  const resume = 'Built TypeScript React Node.js microservices with PostgreSQL and Docker.';
  const jd = 'Seeking Software Engineer skilled in TypeScript, React, PostgreSQL, Kubernetes, GraphQL.';
  const match = computeKeywordMatch(resume, jd);

  assert.ok(match.matchScore >= 30 && match.matchScore <= 98);
  assert.ok(match.matchedKeywords.includes('typescript'));
  assert.ok(match.missingKeywords.includes('kubernetes'));
});

test('normalizeAnalysisResult falls back deterministically when AI output is malformed', () => {
  const fallback = normalizeAnalysisResult(
    { invalid: true },
    'Aarav Mehta\naarav@campus.edu\nBuilt TypeScript and PostgreSQL services reducing latency by 30%.',
    'Software Engineer',
    'Looking for TypeScript, PostgreSQL, Docker'
  );

  assert.ok(fallback.overallScore >= 40 && fallback.overallScore <= 100);
  assert.equal(fallback.targetRole, 'Software Engineer');
  assert.ok(fallback.extractedProfile.skills.length > 0);
  assert.ok(fallback.jdMatchScore != null);
});

test('calculateEligibility checks CGPA and eligible departments accurately', () => {
  const pass = calculateEligibility(
    { cgpa: 8.4, department: 'Computer Science' },
    { minCgpa: 7.5, eligibleDepartments: ['Computer Science', 'Data Science'] }
  );
  assert.equal(pass.eligible, true);
  assert.equal(pass.reasons.length, 0);

  const failCgpa = calculateEligibility(
    { cgpa: 6.8, department: 'Computer Science' },
    { minCgpa: 7.5, eligibleDepartments: ['All'] }
  );
  assert.equal(failCgpa.eligible, false);
  assert.equal(failCgpa.reasons.length, 1);

  const failDept = calculateEligibility(
    { cgpa: 8.5, department: 'Mechanical' },
    { minCgpa: 7.0, eligibleDepartments: ['Computer Science'] }
  );
  assert.equal(failDept.eligible, false);
});

test('filterCandidates filters by skill, minCgpa, location, and query', () => {
  const list = [
    { fullName: 'Aarav', skills: ['TypeScript', 'React'], cgpa: 8.9, location: 'Bengaluru', matchScore: 88 },
    { fullName: 'Priya', skills: ['Python', 'SQL'], cgpa: 9.2, location: 'Hyderabad', matchScore: 94 },
    { fullName: 'Rohan', skills: ['Embedded C', 'RTOS'], cgpa: 8.1, location: 'Pune', matchScore: 76 },
  ];

  const bySkill = filterCandidates(list, { skill: 'python' });
  assert.equal(bySkill.length, 1);
  assert.equal(bySkill[0].fullName, 'Priya');

  const byCgpa = filterCandidates(list, { minCgpa: 8.5 });
  assert.equal(byCgpa.length, 2);

  const byLocation = filterCandidates(list, { location: 'Pune' });
  assert.equal(byLocation.length, 1);
  assert.equal(byLocation[0].fullName, 'Rohan');
});

test('formatCtcRange and csvEscapeRow format output safely', () => {
  assert.equal(formatCtcRange(18, 24), '₹18–24 LPA');
  assert.equal(formatCtcRange(15, 15), '₹15 LPA');
  assert.equal(csvEscapeRow(['Mehta, Aarav', '8.9', 'He said "hi"']), '"Mehta, Aarav",8.9,"He said ""hi"""');
});
