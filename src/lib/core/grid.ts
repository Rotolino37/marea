// Lettura di un file (xlsx, csv, html "travestito" da xls) in una griglia di celle.
import readXlsxFile from 'read-excel-file/universal';
import { t } from '../i18n/index.svelte';
import { parseCSV, parseHTMLTable, type Grid } from './parse';

export interface ReadResult { grid: Grid; sheet: string; kind: 'xlsx' | 'csv' | 'html' }

export class UnsupportedFileError extends Error {}

export async function readGrid(buf: ArrayBuffer, filename: string): Promise<ReadResult> {
  const head = new Uint8Array(buf.slice(0, 8));
  const isZip = head[0] === 0x50 && head[1] === 0x4b; // xlsx/ods sono zip
  const isOle = head[0] === 0xd0 && head[1] === 0xcf; // vecchio .xls binario
  if (isZip) {
    const sheets = (await readXlsxFile(buf)) as unknown as { sheet: string; data: Grid }[];
    let best = sheets[0];
    for (const s of sheets) if (s.data.length > (best?.data.length || 0)) best = s;
    return { grid: best?.data || [], sheet: best?.sheet || '', kind: 'xlsx' };
  }
  if (isOle) {
    throw new UnsupportedFileError(
      t('Questo è un file Excel 97-2003 (.xls). Aprilo in Excel o LibreOffice e salvalo come .xlsx oppure .csv, poi importalo di nuovo.'),
    );
  }
  let text: string;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch { text = new TextDecoder('windows-1252').decode(buf); }
  if (/<table[\s>]/i.test(text.slice(0, 20000))) return { grid: parseHTMLTable(text), sheet: filename, kind: 'html' };
  return { grid: parseCSV(text), sheet: filename, kind: 'csv' };
}
