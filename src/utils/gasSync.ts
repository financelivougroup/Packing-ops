import type { OrderRow, OrderSource, RecordingRecord } from './packingLogic';

export interface GasJsonParseResult {
  ok: boolean;
  data: Record<string, unknown> | null;
  errorMessage?: string;
}

export interface ScanStartedPayload {
  nomorOrder: string;
  nomorResi: string;
  scannedCode: string;
  namaPacker: string;
  tanggalPacking: string;
  jamPacking: string;
  perangkat: string;
  isManualInput: boolean;
}

/**
 * Menentukan apakah sebuah URL adalah endpoint HTTP(S) eksternal (Google Apps Script Web App),
 * bukan fallback lokal `/api/gas-webapp` atau localhost.
 */
export function isExternalGasUrl(rawUrl: unknown): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!/^https?:\/\//i.test(trimmed)) return false;
  if (trimmed.includes('localhost:3000/api/gas-webapp')) return false;
  if (trimmed.includes('127.0.0.1:3000/api/gas-webapp')) return false;
  return true;
}

/**
 * Mengambil URL Google Apps Script efektif dengan prioritas:
 * 1. URL eksternal yang dikirim eksplisit (jika valid)
 * 2. Environment variable server saat runtime (VITE_GOOGLE_SCRIPT_URL / GOOGLE_SCRIPT_URL / GAS_WEBAPP_URL)
 * Mengembalikan string kosong jika belum ada URL eksternal yang aktif.
 */
export function resolveEffectiveGasScriptUrl(
  requestedUrl: unknown,
  envCandidates: Array<string | undefined | null> = []
): string {
  if (isExternalGasUrl(requestedUrl)) {
    return String(requestedUrl).trim();
  }
  for (const candidate of envCandidates) {
    if (isExternalGasUrl(candidate)) {
      return String(candidate).trim();
    }
  }
  return '';
}

/**
 * Mem-parsing respons dari Google Apps Script secara ketat.
 * Mencegah halaman error/login HTML (HTTP 200) dianggap berhasil (`status: 'ok'`).
 */
export function parseGasResponseJson(
  rawText: string,
  httpOk: boolean,
  httpStatus = 200
): GasJsonParseResult {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) {
    return {
      ok: false,
      data: null,
      errorMessage: `Respons kosong dari Google Apps Script (HTTP ${httpStatus}).`,
    };
  }

  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const record = parsed as Record<string, unknown>;
      if (record.status === 'error' || record.status === 'forbidden') {
        return {
          ok: false,
          data: record,
          errorMessage:
            typeof record.message === 'string' && record.message.trim()
              ? record.message.trim()
              : 'Google Apps Script menolak permintaan.',
        };
      }
      return { ok: true, data: record };
    }
  } catch {
    // Non-JSON (kemungkinan halaman login Google / error script HTML)
  }

  const looksLikeHtml =
    /^<!doctype\s+html/i.test(trimmed) ||
    /^<html/i.test(trimmed) ||
    trimmed.includes('accounts.google.com') ||
    trimmed.includes('ServiceLogin');

  if (looksLikeHtml) {
    return {
      ok: false,
      data: null,
      errorMessage:
        'Google Apps Script mengembalikan halaman HTML/login. Pastikan Web App di-deploy dengan akses "Anyone" (Siapa saja) dan URL berakhiran /exec.',
    };
  }

  return {
    ok: false,
    data: null,
    errorMessage: httpOk
      ? 'Respons Google Apps Script bukan format JSON yang valid.'
      : `Gagal menghubungi Google Apps Script (HTTP ${httpStatus}).`,
  };
}

/**
 * Membuat payload metadata scan awal agar baris segera muncul di Spreadsheet saat scan dimulai.
 */
export function buildScanStartedPayload(params: {
  nomorOrder?: string;
  nomorResi?: string;
  scannedCode?: string;
  namaPacker?: string;
  tanggalPacking?: string;
  jamPacking?: string;
  perangkat?: string;
  isManualInput?: boolean;
}): ScanStartedPayload | null {
  const cleanOrder = String(params.nomorOrder || '').trim();
  const cleanResi = String(params.nomorResi || '').trim();
  const cleanScan = String(params.scannedCode || '').trim();
  const safeOrder = cleanOrder === '-' ? '' : cleanOrder;
  const safeResi = cleanResi === '-' ? '' : cleanResi;
  const safeScan = cleanScan === '-' ? '' : cleanScan;

  if (!safeOrder && !safeResi) {
    return null;
  }

  return {
    nomorOrder: safeOrder,
    nomorResi: safeResi,
    scannedCode: safeScan || safeOrder || safeResi,
    namaPacker: String(params.namaPacker || '').trim() || 'Packer',
    tanggalPacking: String(params.tanggalPacking || '').trim(),
    jamPacking: String(params.jamPacking || '').trim(),
    perangkat: String(params.perangkat || '').trim(),
    isManualInput: Boolean(params.isManualInput),
  };
}

/**
 * Menggabungkan (upsert) satu baris hasil scan atau hasil upload video ke daftar OrderRow
 * secara langsung tanpa menunggu polling berikutnya.
 */
export function upsertOrderRowRealtime(
  existingRows: OrderRow[],
  incoming: {
    nomorOrder?: string;
    nomorResi?: string;
    scannedCode?: string;
    namaPacker?: string;
    tanggalPacking?: string;
    jamPacking?: string;
    linkVideo?: string;
    perangkat?: string;
    sumber?: OrderSource;
  }
): OrderRow[] {
  const targetOrder = String(incoming.nomorOrder || '').trim();
  const targetResi = String(incoming.nomorResi || '').trim();
  const cleanOrder = targetOrder === '-' ? '' : targetOrder;
  const cleanResi = targetResi === '-' ? '' : targetResi;
  const cleanScan = String(incoming.scannedCode || '').trim();

  if (!cleanOrder && !cleanResi) {
    return existingRows;
  }

  const orderLower = cleanOrder.toLowerCase();
  const resiLower = cleanResi.toLowerCase();
  const scanLower = cleanScan.toLowerCase();

  let matched = false;
  const updated = existingRows.map((row) => {
    const rowOrder = String(row.nomorOrder || '').trim().toLowerCase();
    const rowResi = String(row.nomorResi || '').trim().toLowerCase();
    const isMatch =
      (orderLower && (rowOrder === orderLower || rowResi === orderLower)) ||
      (resiLower && (rowResi === resiLower || rowOrder === resiLower)) ||
      (scanLower && (rowOrder === scanLower || rowResi === scanLower));

    if (!isMatch) return row;
    matched = true;
    return {
      ...row,
      nomorOrder: row.nomorOrder || cleanOrder,
      nomorResi: row.nomorResi || cleanResi,
      namaPacker: String(incoming.namaPacker || '').trim() || row.namaPacker,
      tanggalPacking:
        String(incoming.tanggalPacking || '').trim() || row.tanggalPacking,
      jamPacking: String(incoming.jamPacking || '').trim() || row.jamPacking,
      linkVideo: String(incoming.linkVideo || '').trim() || row.linkVideo,
      perangkat:
        incoming.perangkat !== undefined && String(incoming.perangkat).trim()
          ? String(incoming.perangkat).trim()
          : row.perangkat,
      sumber: incoming.sumber || row.sumber,
    };
  });

  if (matched) return updated;

  return [
    {
      nomorOrder: cleanOrder,
      nomorResi: cleanResi,
      namaPacker: String(incoming.namaPacker || '').trim(),
      tanggalPacking: String(incoming.tanggalPacking || '').trim(),
      jamPacking: String(incoming.jamPacking || '').trim(),
      linkVideo: String(incoming.linkVideo || '').trim(),
      perangkat: String(incoming.perangkat || '').trim(),
      sumber: incoming.sumber,
    },
    ...updated,
  ];
}

/**
 * Mengambil daftar rekaman yang masih perlu diunggah (pending / gagal yang masih bisa dicoba ulang).
 */
export function selectRetryableRecordings(
  recordings: RecordingRecord[],
  maxRetries = 5,
  forceRetryFailed = false
): RecordingRecord[] {
  return recordings.filter((r) => {
    if (r.uploadStatus === 'pending') return true;
    if (r.uploadStatus === 'failed') {
      return forceRetryFailed || (r.retryCount || 0) < maxRetries;
    }
    return false;
  });
}
