import zlib from 'node:zlib';
import { sanitizeTextInput } from '../utils/resumeAnalytics.ts';

function ensurePdfBrowserPolyfills(): void {
  const g = globalThis as Record<string, any>;
  if (typeof g.DOMMatrix === 'undefined') {
    g.DOMMatrix = class DOMMatrix {
      a = 1;
      b = 0;
      c = 0;
      d = 1;
      e = 0;
      f = 0;
      m11 = 1;
      m12 = 0;
      m21 = 0;
      m22 = 1;
      m41 = 0;
      m42 = 0;
      constructor(init?: number[] | string) {
        if (Array.isArray(init) && init.length >= 6) {
          [this.a, this.b, this.c, this.d, this.e, this.f] = init;
          [this.m11, this.m12, this.m21, this.m22, this.m41, this.m42] = init;
        }
      }
      multiplySelf() {
        return this;
      }
      preMultiplySelf() {
        return this;
      }
      invertSelf() {
        return this;
      }
      translate() {
        return this;
      }
      scale() {
        return this;
      }
    };
  }
  if (typeof g.ImageData === 'undefined') {
    g.ImageData = class ImageData {
      width: number;
      height: number;
      data: Uint8ClampedArray;
      constructor(width = 0, height = 0) {
        this.width = width;
        this.height = height;
        this.data = new Uint8ClampedArray(Math.max(0, width * height * 4));
      }
    };
  }
  if (typeof g.Path2D === 'undefined') {
    g.Path2D = class Path2D {
      addPath() {}
    };
  }
}

function decodePdfLiteralString(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\')
    .replace(/\\([0-7]{1,3})/g, (_m, oct) => String.fromCharCode(parseInt(oct, 8)));
}

function extractTextOperatorsFromStream(content: string): string {
  const chunks: string[] = [];
  // Extract Tj literal strings: (...) Tj
  const tjRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g;
  let match: RegExpExecArray | null;
  while ((match = tjRegex.exec(content)) !== null) {
    chunks.push(decodePdfLiteralString(match[1]));
  }
  // Extract TJ arrays: [(...) -20 (...)] TJ
  const tjArrayRegex = /\[((?:[^\[\]]|\([^)]*\))*)\]\s*TJ/g;
  while ((match = tjArrayRegex.exec(content)) !== null) {
    const inner = match[1];
    const partRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
    let pMatch: RegExpExecArray | null;
    const lineParts: string[] = [];
    while ((pMatch = partRegex.exec(inner)) !== null) {
      lineParts.push(decodePdfLiteralString(pMatch[1]));
    }
    if (lineParts.length > 0) chunks.push(lineParts.join(''));
  }
  return chunks.join(' ');
}

/**
 * Pure-JS fallback PDF text extractor using Node zlib over PDF content streams.
 * Works with zero native binaries or worker files in restricted serverless Lambdas.
 */
export function extractPdfTextPureJs(buffer: Buffer): string {
  const latin = buffer.toString('latin1');
  const streamRegex = /stream\r?\n([\s\S]*?)endstream/g;
  const collected: string[] = [];
  let m: RegExpExecArray | null;

  while ((m = streamRegex.exec(latin)) !== null) {
    const rawStream = Buffer.from(m[1], 'latin1');
    let textContent = '';
    try {
      const inflated = zlib.inflateSync(rawStream);
      textContent = inflated.toString('latin1');
    } catch {
      textContent = rawStream.toString('latin1');
    }
    const extracted = extractTextOperatorsFromStream(textContent);
    if (extracted.trim()) {
      collected.push(extracted);
    }
  }

  // Also check top-level uncompressed operators if no stream matched
  if (collected.length === 0) {
    const direct = extractTextOperatorsFromStream(latin);
    if (direct.trim()) collected.push(direct);
  }

  return sanitizeTextInput(collected.join('\n').replace(/\s+/g, ' ').trim());
}

async function extractPdfTextViaGemini(buffer: Buffer): Promise<string> {
  if (!process.env.GEMINI_API_KEY) return '';
  try {
    const { GoogleGenAI, ThinkingLevel } = await import('@google/genai');
    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    const timeoutMs = process.env.VERCEL ? 7500 : 18000;
    const response = await Promise.race([
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          {
            inlineData: {
              mimeType: 'application/pdf',
              data: buffer.toString('base64'),
            },
          },
          {
            text: 'Extract all readable text from this resume PDF verbatim in clean plain text. Preserve headings, contact details, bullet points, dates, and metrics. Return only the extracted text.',
          },
        ],
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      }),
      new Promise<never>((_resolve, reject) =>
        setTimeout(() => reject(new Error('Gemini PDF extraction timed out')), timeoutMs)
      ),
    ]);
    return sanitizeTextInput(response.text || '');
  } catch (err) {
    console.error('Gemini PDF extraction fallback error:', err);
    return '';
  }
}

export async function extractResumeText(
  buffer: Buffer,
  extension: 'pdf' | 'docx' | 'txt'
): Promise<string> {
  if (extension === 'txt') {
    const raw = sanitizeTextInput(buffer.toString('utf8'));
    if (raw.length < 40) {
      throw new Error('Text resume is too short. Please provide at least 40 characters.');
    }
    return raw;
  }

  if (extension === 'docx') {
    try {
      const mammothMod = await import('mammoth');
      const mammoth = (mammothMod as any).default || mammothMod;
      const result = await mammoth.extractRawText({ buffer });
      const text = sanitizeTextInput(result.value || '');
      if (text.length < 40) {
        throw new Error('Could not extract readable text from DOCX file. Please check the document.');
      }
      return text;
    } catch (err: any) {
      console.error('DOCX parse error:', err);
      if (err?.message?.includes('Could not extract')) throw err;
      throw new Error('Failed to read DOCX resume. Ensure it is a valid .docx document.');
    }
  }

  const headerSnippet = buffer.subarray(0, 1024).toString('latin1');
  if (!headerSnippet.includes('%PDF-')) {
    throw new Error('Invalid or corrupted PDF file. Please upload a valid PDF or DOCX document.');
  }

  // On Vercel Lambda, skip heavyweight pdf-parse/@napi-rs/canvas to prevent Lambda crashes and bundle bloat;
  // use pure-JS zlib extraction + Gemini multimodal PDF extraction (and browser pre-extraction).
  if (!process.env.VERCEL) {
    let parser: any = null;
    try {
      ensurePdfBrowserPolyfills();
      const pdfParsePkg = ['pdf', 'parse'].join('-');
      const workerPkg = [pdfParsePkg, 'worker'].join('/');
      const { PDFParse } = await import(/* @vite-ignore */ pdfParsePkg);
      try {
        const workerMod = await import(/* @vite-ignore */ workerPkg);
        if (typeof workerMod.getData === 'function' && typeof PDFParse.setWorker === 'function') {
          PDFParse.setWorker(workerMod.getData());
        }
      } catch {
        // Ignore worker setup failure and proceed with default worker resolution
      }

      parser = new PDFParse({ data: new Uint8Array(buffer) });
      const data = await parser.getText();
      const cleaned = (data?.text || '').replace(/\s*--\s*\d+\s+of\s+\d+\s*--\s*/g, '\n');
      const text = sanitizeTextInput(cleaned);
      if (text.length >= 40) {
        return text;
      }
    } catch (err) {
      console.error('pdf-parse extraction error (attempting pure-JS / AI fallback):', err);
    } finally {
      if (parser && typeof parser.destroy === 'function') {
        await parser.destroy().catch(() => {});
      }
    }
  }

  // Fallback 1: Pure-JS PDF stream decompression & text operator extraction
  const pureJsText = extractPdfTextPureJs(buffer);
  if (pureJsText.length >= 40) {
    return pureJsText;
  }

  // Fallback 2: Gemini multimodal PDF text extraction when GEMINI_API_KEY is available
  const geminiText = await extractPdfTextViaGemini(buffer);
  if (geminiText.length >= 40) {
    return geminiText;
  }

  throw new Error(
    'No selectable text could be extracted from this PDF (it may be scanned or encrypted). Please export a text-based PDF/DOCX or paste your resume text.'
  );
}
