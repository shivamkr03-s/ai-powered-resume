import mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';
import { sanitizeTextInput } from '../utils/resumeAnalytics.ts';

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
      const result = await mammoth.extractRawText({ buffer });
      const text = sanitizeTextInput(result.value || '');
      if (text.length < 40) {
        throw new Error('Could not extract readable text from DOCX file. Please check the document.');
      }
      return text;
    } catch (err) {
      console.error('DOCX parse error:', err);
      throw new Error('Failed to read DOCX resume. Ensure it is a valid .docx document.');
    }
  }

  // PDF parsing via pdf-parse v2 PDFParse class
  let parser: PDFParse | null = null;
  try {
    parser = new PDFParse({ data: new Uint8Array(buffer) });
    const data = await parser.getText();
    const cleaned = (data?.text || '').replace(/\s*--\s*\d+\s+of\s+\d+\s*--\s*/g, '\n');
    const text = sanitizeTextInput(cleaned);
    if (text.length < 40) {
      throw new Error(
        'No selectable text found in PDF (it may be a scanned image). Please upload a text-based PDF or paste your resume text.'
      );
    }
    return text;
  } catch (err: any) {
    console.error('PDF parse error:', err);
    if (err?.message?.includes('No selectable text')) {
      throw err;
    }
    throw new Error('Invalid or corrupted PDF file. Please try re-exporting your resume as PDF or DOCX.');
  } finally {
    if (parser) {
      await parser.destroy().catch(() => {});
    }
  }
}
