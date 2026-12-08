import { sanitizeTextInput } from './resumeAnalytics.ts';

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

function extractTextOperators(content: string): string {
  const chunks: string[] = [];
  const tjRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g;
  let match: RegExpExecArray | null;
  while ((match = tjRegex.exec(content)) !== null) {
    chunks.push(decodePdfLiteralString(match[1]));
  }

  const tjArrayRegex = /\[((?:[^\[\]]|\([^)]*\))*)\]\s*TJ/g;
  while ((match = tjArrayRegex.exec(content)) !== null) {
    const inner = match[1];
    const partRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
    let pMatch: RegExpExecArray | null;
    const parts: string[] = [];
    while ((pMatch = partRegex.exec(inner)) !== null) {
      parts.push(decodePdfLiteralString(pMatch[1]));
    }
    if (parts.length > 0) chunks.push(parts.join(''));
  }

  return chunks.join(' ');
}

function bytesToLatin1(bytes: Uint8Array): string {
  let out = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    out += String.fromCharCode(...sub);
  }
  return out;
}

async function inflateDeflateBytes(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  try {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const ds = new DecompressionStream('deflate');
    const readablePromise = new Response(ds.readable).arrayBuffer();
    const writer = ds.writable.getWriter();
    await writer.write(copy);
    await writer.close();
    const inflatedBuf = await readablePromise;
    return new Uint8Array(inflatedBuf);
  } catch {
    return null;
  }
}

/**
 * Pure-JS browser PDF text extraction fallback using Web DecompressionStream.
 */
export async function extractPdfTextPureJsBrowser(bytes: Uint8Array): Promise<string> {
  const latin = bytesToLatin1(bytes);
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\n?endstream/g;
  const collected: string[] = [];
  let m: RegExpExecArray | null;

  while ((m = streamRegex.exec(latin)) !== null) {
    const rawStr = m[1];
    const rawBytes = new Uint8Array(rawStr.length);
    for (let i = 0; i < rawStr.length; i++) {
      rawBytes[i] = rawStr.charCodeAt(i) & 0xff;
    }

    const inflated = await inflateDeflateBytes(rawBytes);
    const decoded = inflated ? bytesToLatin1(inflated) : rawStr;
    const text = extractTextOperators(decoded);
    if (text.trim()) collected.push(text);
  }

  if (collected.length === 0) {
    const direct = extractTextOperators(latin);
    if (direct.trim()) collected.push(direct);
  }

  return sanitizeTextInput(collected.join('\n').replace(/\s+/g, ' ').trim());
}

/**
 * Extracts selectable resume text directly in the browser from PDF, DOCX, or TXT files.
 * Returns an empty string if the PDF appears scanned/image-only so callers can fall back to server OCR.
 */
export async function extractResumeTextInBrowser(file: File): Promise<string> {
  const lowerName = file.name.toLowerCase();

  try {
    if (lowerName.endsWith('.txt') || file.type === 'text/plain') {
      return sanitizeTextInput(await file.text());
    }

    const arrayBuffer = await file.arrayBuffer();

    if (lowerName.endsWith('.docx')) {
      const mammothMod = await import('mammoth');
      const mammoth = (mammothMod as any).default || mammothMod;
      const result = await mammoth.extractRawText({ arrayBuffer });
      return sanitizeTextInput(result?.value || '');
    }

    if (lowerName.endsWith('.pdf') || file.type === 'application/pdf') {
      const bytes = new Uint8Array(arrayBuffer);

      try {
        const pdfjs = await import('pdfjs-dist');
        const workerMod = await import('pdfjs-dist/build/pdf.worker.mjs');
        (globalThis as Record<string, any>).pdfjsWorker = workerMod;

        const loadingTask = pdfjs.getDocument({
          data: bytes.slice(),
          verbosity: 0,
        });
        const doc = await loadingTask.promise;
        try {
          const pages: string[] = [];
          const maxPages = Math.min(doc.numPages, 25);
          for (let pageNum = 1; pageNum <= maxPages; pageNum++) {
            const page = await doc.getPage(pageNum);
            const content = await page.getTextContent();
            const pageLines: string[] = [];
            for (const item of content.items as any[]) {
              if (item && typeof item.str === 'string') {
                pageLines.push(item.str);
                if (item.hasEOL) pageLines.push('\n');
              }
            }
            pages.push(pageLines.join(' '));
            page.cleanup();
          }
          const cleaned = sanitizeTextInput(pages.join('\n'));
          if (cleaned.length >= 40) {
            return cleaned;
          }
        } finally {
          await doc.destroy().catch(() => {});
        }
      } catch (err) {
        console.warn('Browser PDF.js extraction fallback triggered:', err);
      }

      const pureJsText = await extractPdfTextPureJsBrowser(bytes);
      if (pureJsText.length >= 40) {
        return pureJsText;
      }
    }
  } catch (err) {
    console.warn('Browser resume extraction error:', err);
  }

  return '';
}
