import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { extractPdfTextPureJs, extractResumeText } from '../lib/fileParser.ts';
import { classifyFetchException, parseJsonResponse, resolveApiUrl } from './api.ts';
import { extractPdfTextPureJsBrowser } from './clientFileParser.ts';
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

test('parseJsonResponse safely handles Vercel plain-text 404, FUNCTION_INVOCATION_FAILED, HTML errors, and valid JSON', async () => {
  const vercel404 = new Response('The page could not be found\n\nNOT_FOUND', {
    status: 404,
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
  const res404 = await parseJsonResponse(vercel404);
  assert.equal(res404.ok, false);
  assert.equal(res404.isEndpointMissing, true);
  assert.ok(res404.error && !res404.error.includes('Unexpected token'));

  const vercel500 = new Response(
    'A server error has occurred\n\nFUNCTION_INVOCATION_FAILED\nbom1::6j586-1796716060920-111a99407bba',
    {
      status: 500,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    }
  );
  const res500 = await parseJsonResponse(vercel500);
  assert.equal(res500.ok, false);
  assert.equal(res500.status, 500);
  assert.equal(res500.isEndpointMissing, true);
  assert.ok(res500.error && !res500.error.includes('FUNCTION_INVOCATION_FAILED'));

  const html502 = new Response('<!doctype html><html><body>Bad Gateway</body></html>', {
    status: 502,
    headers: { 'content-type': 'text/html' },
  });
  const res502 = await parseJsonResponse(html502);
  assert.equal(res502.ok, false);
  assert.equal(res502.status, 502);
  assert.ok(res502.error && !res502.error.includes('<!doctype'));

  const validErr = new Response(JSON.stringify({ error: 'Invalid PDF format.' }), {
    status: 400,
    headers: { 'content-type': 'application/json' },
  });
  const res400 = await parseJsonResponse(validErr);
  assert.equal(res400.ok, false);
  assert.equal(res400.error, 'Invalid PDF format.');

  const validOk = new Response(JSON.stringify({ analysis: { overallScore: 87 } }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
  const res200 = await parseJsonResponse<{ analysis: { overallScore: number } }>(validOk);
  assert.equal(res200.ok, true);
  assert.equal(res200.data?.analysis.overallScore, 87);
});

test('extractPdfTextPureJs decodes compressed and uncompressed PDF text streams', () => {
  const pdfStreamContent =
    'BT /F1 12 Tf 72 720 Td (Rishu Raj - Software Engineer) Tj 0 -18 Td [(TypeScript, ) 10 (PostgreSQL, Docker)] TJ ET';
  const compressed = zlib.deflateSync(Buffer.from(pdfStreamContent, 'latin1'));
  const compressedPdf = Buffer.concat([
    Buffer.from('%PDF-1.4\n1 0 obj << /Length ' + compressed.length + ' /Filter /FlateDecode >>\nstream\n', 'latin1'),
    compressed,
    Buffer.from('\nendstream\nendobj\n%%EOF', 'latin1'),
  ]);

  const extracted = extractPdfTextPureJs(compressedPdf);
  assert.ok(extracted.includes('Rishu Raj - Software Engineer'));
  assert.ok(extracted.includes('TypeScript, PostgreSQL, Docker'));
});

test('extractPdfTextPureJsBrowser decodes compressed PDF streams using Web DecompressionStream', async () => {
  const pdfStreamContent =
    'BT /F1 12 Tf 72 720 Td (Shivam Kumar - Backend Developer) Tj 0 -18 Td [(Node.js, ) 10 (PostgreSQL, Redis)] TJ ET';
  const compressed = zlib.deflateSync(Buffer.from(pdfStreamContent, 'latin1'));
  const compressedPdf = Buffer.concat([
    Buffer.from('%PDF-1.4\n1 0 obj << /Length ' + compressed.length + ' /Filter /FlateDecode >>\nstream\n', 'latin1'),
    compressed,
    Buffer.from('\nendstream\nendobj\n%%EOF', 'latin1'),
  ]);

  const extracted = await extractPdfTextPureJsBrowser(new Uint8Array(compressedPdf));
  assert.ok(extracted.includes('Shivam Kumar - Backend Developer'));
  assert.ok(extracted.includes('Node.js, PostgreSQL, Redis'));
});

test('resolveApiUrl resolves relative and VITE_API_URL-configured paths cleanly', () => {
  assert.equal(resolveApiUrl('/api/public/demo-analyze', ''), '/api/public/demo-analyze');
  assert.equal(resolveApiUrl('api/public/demo-analyze', ''), '/api/public/demo-analyze');
  assert.equal(
    resolveApiUrl('/api/public/demo-analyze', 'https://api.placeiq.example.com/'),
    'https://api.placeiq.example.com/api/public/demo-analyze'
  );
});

test('classifyFetchException translates AbortError, offline, and Failed to fetch into meaningful messages', () => {
  const abortErr = Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' });
  const abortMsg = classifyFetchException(abortErr);
  assert.match(abortMsg, /timed out/i);

  const offlineMsg = classifyFetchException(new TypeError('Failed to fetch'), { isOffline: true });
  assert.match(offlineMsg, /offline/i);
  assert.ok(!/failed to fetch/i.test(offlineMsg));

  const unreachableMsg = classifyFetchException(new TypeError('Failed to fetch'), {
    isOffline: false,
    healthReachable: false,
  });
  assert.match(unreachableMsg, /backend/i);
  assert.ok(!/failed to fetch/i.test(unreachableMsg));

  const corsOrUploadMsg = classifyFetchException(new TypeError('Failed to fetch'), {
    isOffline: false,
    healthReachable: true,
  });
  assert.match(corsOrUploadMsg, /CORS|interrupted|payload/i);
  assert.ok(!/failed to fetch/i.test(corsOrUploadMsg));
});

test('extractResumeText rejects corrupted/non-PDF bytes cleanly', async () => {
  await assert.rejects(
    () => extractResumeText(Buffer.from('not actually a pdf file content'), 'pdf'),
    /Invalid or corrupted PDF/i
  );
});


