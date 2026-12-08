import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { z } from 'zod';
import {
  buildDeterministicFallbackAnalysis,
  computeKeywordMatch,
  normalizeAnalysisResult,
  NormalizedResumeAnalysis,
  sanitizeTextInput,
} from '../utils/resumeAnalytics.ts';

let _aiClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI | null {
  if (!process.env.GEMINI_API_KEY) {
    return null;
  }
  if (!_aiClient) {
    _aiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return _aiClient;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function withRetries<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      lastError = err;
      const msg = String(err?.message || '');
      const status = err?.status || err?.code;
      if (/timed out/i.test(msg) || status === 401 || status === 403 || status === 400) {
        break;
      }
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 400 * attempt));
      }
    }
  }
  throw lastError;
}

export async function analyzeResumeWithAI(
  resumeText: string,
  targetRole: string,
  jobDescription?: string
): Promise<{ analysis: NormalizedResumeAnalysis; engine: 'gemini' | 'fallback' }> {
  const cleanResume = sanitizeTextInput(resumeText, 18000);
  const cleanJd = jobDescription ? sanitizeTextInput(jobDescription, 6000) : '';
  const ai = getAiClient();

  if (!ai) {
    return {
      analysis: buildDeterministicFallbackAnalysis(cleanResume, targetRole, cleanJd),
      engine: 'fallback',
    };
  }

  try {
    const prompt = [
      `Target Role: ${targetRole}`,
      cleanJd ? `Job Description to Match Against:\n${cleanJd}` : 'Job Description: None provided.',
      `Resume Text:\n${cleanResume}`,
    ].join('\n\n');

    const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
    const timeoutMs = isServerless ? 8000 : 12000;
    const attempts = isServerless ? 1 : 2;

    const response = await withRetries(
      () =>
        withTimeout(
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: prompt,
        config: {
          systemInstruction:
            'You are PlaceIQ Resume Evaluator, an expert technical recruiter and ATS analyst. Return strictly valid JSON matching the schema. Score realistically between 0 and 100 across ATS compatibility, content quality, formatting, keyword strength, impact/quantification, and grammar. Rewrite weak bullets with strong action verbs and realistic metric placeholders where numbers are missing.',
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          seed: 42,
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              overallScore: { type: Type.INTEGER },
              atsScore: { type: Type.INTEGER },
              contentScore: { type: Type.INTEGER },
              formattingScore: { type: Type.INTEGER },
              keywordScore: { type: Type.INTEGER },
              impactScore: { type: Type.INTEGER },
              grammarScore: { type: Type.INTEGER },
              extractedProfile: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  contact: { type: Type.STRING },
                  education: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        institution: { type: Type.STRING },
                        degree: { type: Type.STRING },
                        year: { type: Type.STRING },
                        gpa: { type: Type.STRING },
                      },
                      required: ['institution', 'degree', 'year'],
                    },
                  },
                  skills: { type: Type.ARRAY, items: { type: Type.STRING } },
                  projects: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        name: { type: Type.STRING },
                        techStack: { type: Type.ARRAY, items: { type: Type.STRING } },
                        summary: { type: Type.STRING },
                      },
                      required: ['name', 'techStack', 'summary'],
                    },
                  },
                  experience: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        company: { type: Type.STRING },
                        role: { type: Type.STRING },
                        duration: { type: Type.STRING },
                        highlights: { type: Type.ARRAY, items: { type: Type.STRING } },
                      },
                      required: ['company', 'role', 'duration', 'highlights'],
                    },
                  },
                  certifications: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['name', 'contact', 'education', 'skills', 'projects', 'experience', 'certifications'],
              },
              strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
              weaknesses: { type: Type.ARRAY, items: { type: Type.STRING } },
              sectionSuggestions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    section: { type: Type.STRING },
                    priority: { type: Type.STRING },
                    suggestion: { type: Type.STRING },
                  },
                  required: ['section', 'priority', 'suggestion'],
                },
              },
              bulletRewrites: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    before: { type: Type.STRING },
                    after: { type: Type.STRING },
                    rationale: { type: Type.STRING },
                  },
                  required: ['before', 'after', 'rationale'],
                },
              },
              missingSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
              jdMatchScore: { type: Type.INTEGER, nullable: true },
              jdMissingKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
              jdChecklist: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: [
              'overallScore',
              'atsScore',
              'contentScore',
              'formattingScore',
              'keywordScore',
              'impactScore',
              'grammarScore',
              'extractedProfile',
              'strengths',
              'weaknesses',
              'sectionSuggestions',
              'bulletRewrites',
              'missingSkills',
            ],
          },
        },
          }),
          timeoutMs,
          'analyzeResumeWithAI'
        ),
      attempts
    );

    const rawJson = JSON.parse((response.text ?? '{}').trim());
    const normalized = normalizeAnalysisResult(rawJson, cleanResume, targetRole, cleanJd);
    if (cleanJd && normalized.jdMatchScore == null) {
      const jdMatch = computeKeywordMatch(cleanResume, cleanJd);
      normalized.jdMatchScore = jdMatch.matchScore;
      normalized.jdMissingKeywords = jdMatch.missingKeywords;
    }
    return { analysis: normalized, engine: 'gemini' };
  } catch (err) {
    console.error('Gemini resume analysis error (falling back to deterministic analyzer):', err);
    return {
      analysis: buildDeterministicFallbackAnalysis(cleanResume, targetRole, cleanJd),
      engine: 'fallback',
    };
  }
}

const MockInterviewEvalSchema = z.object({
  score: z.number().min(0).max(100),
  feedback: z.string(),
  improvements: z.array(z.string()),
});

export async function evaluateMockInterviewWithAI(
  targetRole: string,
  question: string,
  answer: string
): Promise<{ score: number; feedback: string; improvements: string[] }> {
  const cleanAnswer = sanitizeTextInput(answer, 4000);
  const ai = getAiClient();

  if (!ai) {
    const wordCount = cleanAnswer.split(/\s+/).filter(Boolean).length;
    const score = Math.min(92, Math.max(48, 45 + Math.round(wordCount * 0.7)));
    return {
      score,
      feedback:
        wordCount >= 40
          ? 'Solid structured response covering key technical principles. Adding concrete latency or scale trade-offs will strengthen executive impact.'
          : 'Your answer touches the main point, though it is brief. Expand with a specific project example using the STAR structure.',
      improvements: [
        'Anchor your explanation with a concrete production or project example.',
        'Include measurable outcomes (e.g. throughput, p95 latency, or error rate).',
        'Mention edge cases or failure-mode trade-offs explicitly.',
      ],
    };
  }

  try {
    const response = await withRetries(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Target Role: ${targetRole}\nInterview Question: ${question}\nCandidate Answer: ${cleanAnswer}`,
        config: {
          systemInstruction:
            'You are a senior technical interviewer. Grade the answer from 0-100, give concise constructive feedback (2-3 sentences), and list 3 actionable improvements. Return JSON only.',
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          seed: 42,
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              score: { type: Type.INTEGER },
              feedback: { type: Type.STRING },
              improvements: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ['score', 'feedback', 'improvements'],
          },
        },
      })
    );
    const parsed = MockInterviewEvalSchema.safeParse(JSON.parse((response.text ?? '{}').trim()));
    if (parsed.success) {
      return {
        score: Math.max(0, Math.min(100, Math.round(parsed.data.score))),
        feedback: parsed.data.feedback,
        improvements: parsed.data.improvements.slice(0, 4),
      };
    }
  } catch (err) {
    console.error('Mock interview AI eval failed:', err);
  }

  return {
    score: 74,
    feedback: 'Clear foundational explanation. Deepen your answer with specific system constraints and measurable impact.',
    improvements: [
      'Quantify the outcome of your approach.',
      'Discuss time/space or operational trade-offs.',
    ],
  };
}

export async function generateCoverLetterWithAI(params: {
  candidateName: string;
  skills: string[];
  headline: string;
  jobTitle: string;
  companyName: string;
  jobDescription: string;
}): Promise<string> {
  const ai = getAiClient();
  const fallback = `Dear Hiring Team at ${params.companyName},\n\nI am writing to express my strong interest in the ${params.jobTitle} position at ${params.companyName}. With hands-on experience across ${params.skills.slice(0, 5).join(', ')}, I have built production-ready projects focused on reliability, clean architecture, and measurable user outcomes.\n\nIn my recent engineering work (${params.headline || 'full-stack and systems development'}), I collaborated across technical teams to ship features quickly while maintaining high code quality and test coverage. I am excited by ${params.companyName}'s engineering culture and would welcome the opportunity to contribute from day one.\n\nThank you for your time and consideration.\n\nSincerely,\n${params.candidateName}`;

  if (!ai) return fallback;

  try {
    const response = await withRetries(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Candidate: ${params.candidateName}\nHeadline: ${params.headline}\nSkills: ${params.skills.join(', ')}\nJob Title: ${params.jobTitle}\nCompany: ${params.companyName}\nJob Description: ${sanitizeTextInput(params.jobDescription, 2500)}`,
        config: {
          systemInstruction:
            'Write a crisp, tailored 3-paragraph cover letter in plain professional prose (no placeholders like [Date], no markdown formatting). Focus on concrete alignment between candidate skills and the job description.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      })
    );
    return (response.text ?? fallback).trim();
  } catch (err) {
    console.error('Cover letter generation failed:', err);
    return fallback;
  }
}

export async function rankBulkResumesWithAI(
  items: { fileName: string; text: string }[],
  jobDescription: string
): Promise<{ fileName: string; matchScore: number; matchedKeywords: string[]; summary: string }[]> {
  const cleanJd = sanitizeTextInput(jobDescription, 4000);
  const results = items.map((item) => {
    const match = computeKeywordMatch(item.text, cleanJd);
    return {
      fileName: item.fileName,
      matchScore: match.matchScore,
      matchedKeywords: match.matchedKeywords.slice(0, 6),
      summary:
        match.matchedKeywords.length > 0
          ? `Matches ${match.matchedKeywords.slice(0, 4).join(', ')}; missing ${match.missingKeywords.slice(0, 3).join(', ') || 'none'}.`
          : 'Limited direct keyword overlap with the job description.',
    };
  });

  return results.sort((a, b) => b.matchScore - a.matchScore);
}
