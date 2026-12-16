import { detectOrderSource, type OrderSource } from './packingLogic.ts';

export const SHEET_TABS = {
  DATA_PACKING: 'Data Packing',
  DATA_PICKUP: 'Data Pickup',
  DATA_RETUR: 'Data Retur',
  DAFTAR_PACKER: 'Daftar Packer',
  DAFTAR_PERANGKAT: 'Daftar Perangkat',
  POLA_NOMOR: 'Pola Nomor',
  STATUS_PANDUAN: 'Status Panduan',
} as const;

export const ALL_SYNCED_SHEET_TABS = [
  SHEET_TABS.DATA_PACKING,
  SHEET_TABS.DATA_PICKUP,
  SHEET_TABS.DATA_RETUR,
  SHEET_TABS.DAFTAR_PACKER,
  SHEET_TABS.DAFTAR_PERANGKAT,
  SHEET_TABS.POLA_NOMOR,
  SHEET_TABS.STATUS_PANDUAN,
] as const;

export const SHEET_HEADERS: Record<string, string[]> = {
  [SHEET_TABS.DATA_PACKING]: [
    'Nomor Order',
    'Nomor Resi',
    'Nama Packer',
    'Tanggal Packing',
    'Jam Packing',
    'Link Video',
    'Perangkat',
  ],
  [SHEET_TABS.DATA_PICKUP]: [
    'Nomor Order',
    'Nomor Resi',
    'Jenis Pickup',
    'Waktu Pickup',
    'Tanggal Pickup',
    'Jam Pickup',
    'Nama Petugas',
    'Perangkat',
    'Link Bukti Pickup',
  ],
  [SHEET_TABS.DATA_RETUR]: [
    'Nomor Order',
    'Nomor Resi',
    'Kondisi',
    'Catatan',
    'Jumlah Foto',
    'Link Foto',
    'Link Video',
    'Nama Petugas',
    'Tanggal Retur',
    'Jam Retur',
    'Perangkat',
  ],
  [SHEET_TABS.DAFTAR_PACKER]: [
    'Nama Packer',
    'PIN',
    'Peran',
    'Status',
    'Tanggal Ditambahkan',
    'Gagal Berturut',
    'Terkunci Sampai',
    'Foto Profil',
  ],
  [SHEET_TABS.DAFTAR_PERANGKAT]: [
    'Nama Perangkat',
    'Aktif',
    'Tanggal Ditambahkan',
  ],
  [SHEET_TABS.POLA_NOMOR]: [
    'Jenis',
    'Nama Pola',
    'Awalan',
    'Panjang',
    'Format',
    'Aktif',
  ],
  [SHEET_TABS.STATUS_PANDUAN]: ['Nama Packer', 'Selesai'],
};

export interface SheetPackingRow {
  nomorOrder: string;
  nomorResi: string;
  namaPacker: string;
  tanggalPacking: string;
  jamPacking: string;
  linkVideo: string;
  perangkat: string;
  sumber?: OrderSource;
}

export interface SheetPickupRow {
  id: string;
  nomorResi: string;
  nomorOrder: string;
  waktuPickup: string;
  tanggalPickup: string;
  jamPickup: string;
  timestampMs: number;
  namaPetugas: string;
  perangkat: string;
  jenisPickup: 'Reguler' | 'Instant';
  sumber?: OrderSource;
  fileName?: string;
  videoUrl?: string;
  durasiDetik?: number;
  durasiFormatted?: string;
}

export interface SheetReturRow {
  id: string;
  nomorOrder: string;
  nomorResi: string;
  scannedCode: string;
  sumber: OrderSource;
  kondisi: string;
  catatan: string;
  photos: Array<{
    id: string;
    fileName: string;
    url: string;
    capturedAt: string;
  }>;
  videoUrl: string;
  videoFileName: string;
  videoDurationSeconds: number;
  namaPetugas: string;
  perangkat: string;
  tanggalRetur: string;
  jamRetur: string;
  timestampMs: number;
  uploadStatus: 'synced' | 'pending' | 'failed';
}

export interface SheetPackerRow {
  nama: string;
  pin: string;
  peran: string;
  status: 'Aktif' | 'Nonaktif';
  tanggalDitambahkan: string;
  gagalBerturut: number;
  terkunciSampai: string;
  fotoProfilId: string;
  fotoProfilDataUrl: string;
  lockedUntilMs: number;
}

export interface SheetDeviceRow {
  namaPerangkat: string;
  aktif: 'Ya' | 'Tidak';
  tanggalDitambahkan: string;
}

export interface SheetPolaRow {
  jenis: 'Order' | 'Resi';
  namaPola: string;
  awalan: string;
  panjang: string;
  format: string;
  aktif: 'Ya' | 'Tidak';
}

export interface GoogleSheetConnectionInfo {
  connected: boolean;
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  connectedByEmail: string;
  lastSyncedAt: string | null;
  lastSyncDirection: 'push' | 'pull' | 'both' | null;
  syncError: string | null;
  tokenExpired: boolean;
  hasActiveToken: boolean;
  realtimeActive: boolean;
  syncedTabs: string[];
}

const SPREADSHEET_ID_REGEX = /^[a-zA-Z0-9-_]{20,80}$/;

/**
 * Ekstrak dan validasi Spreadsheet ID dari URL Google Sheets atau ID mentah.
 * Menolak host asing dan karakter berbahaya untuk mencegah SSRF/path traversal.
 */
export function extractSpreadsheetId(input: string): string | null {
  const trimmed = String(input || '').trim();
  if (!trimmed) return null;

  // ID mentah (tanpa slash/protokol)
  if (SPREADSHEET_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  // URL Google Sheets resmi
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol !== 'https:' ||
      parsed.hostname !== 'docs.google.com'
    ) {
      return null;
    }
    const match = parsed.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]{20,80})/);
    if (match && match[1] && SPREADSHEET_ID_REGEX.test(match[1])) {
      return match[1];
    }
    return null;
  } catch {
    return null;
  }
}

export function buildSpreadsheetUrl(spreadsheetId: string): string {
  return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/edit`;
}

function normalizeCell(val: unknown): string {
  return String(val ?? '').trim();
}

export function isSafeHttpUrl(url: string): boolean {
  const trimmed = normalizeCell(url);
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function serializePackingRowsToSheetValues(
  rows: SheetPackingRow[]
): string[][] {
  return [
    SHEET_HEADERS[SHEET_TABS.DATA_PACKING],
    ...rows.map((r) => [
      normalizeCell(r.nomorOrder),
      normalizeCell(r.nomorResi),
      normalizeCell(r.namaPacker),
      normalizeCell(r.tanggalPacking),
      normalizeCell(r.jamPacking),
      normalizeCell(r.linkVideo),
      normalizeCell(r.perangkat),
    ]),
  ];
}

export function parsePackingRowsFromSheetValues(
  values: unknown[][] | undefined
): SheetPackingRow[] {
  if (!Array.isArray(values) || values.length <= 1) return [];
  const header = (values[0] || []).map((h) => normalizeCell(h).toLowerCase());
  const idxOrder = header.findIndex((h) => h.includes('order'));
  const idxResi = header.findIndex((h) => h.includes('resi'));
  const idxPacker = header.findIndex((h) => h.includes('packer'));
  const idxTanggal = header.findIndex((h) => h.includes('tanggal'));
  const idxJam = header.findIndex((h) => h.includes('jam'));
  const idxVideo = header.findIndex(
    (h) => h.includes('video') || h.includes('bukti')
  );
  const idxPerangkat = header.findIndex((h) => h.includes('perangkat'));

  const cOrder = idxOrder >= 0 ? idxOrder : 0;
  const cResi = idxResi >= 0 ? idxResi : 1;
  const cPacker = idxPacker >= 0 ? idxPacker : 2;
  const cTanggal = idxTanggal >= 0 ? idxTanggal : 3;
  const cJam = idxJam >= 0 ? idxJam : 4;
  const cVideo = idxVideo >= 0 ? idxVideo : 5;
  const cPerangkat = idxPerangkat >= 0 ? idxPerangkat : 6;

  const out: SheetPackingRow[] = [];
  for (let i = 1; i < values.length; i++) {
    const row = Array.isArray(values[i]) ? values[i] : [];
    const nomorOrder = normalizeCell(row[cOrder]);
    const nomorResi = normalizeCell(row[cResi]);
    if (!nomorOrder && !nomorResi) continue;
    const rawLink = normalizeCell(row[cVideo]);
    out.push({
      nomorOrder,
      nomorResi,
      namaPacker: normalizeCell(row[cPacker]),
      tanggalPacking: normalizeCell(row[cTanggal]),
      jamPacking: normalizeCell(row[cJam]),
      linkVideo: rawLink && isSafeHttpUrl(rawLink) ? rawLink : '',
      perangkat: normalizeCell(row[cPerangkat]),
      sumber: detectOrderSource(nomorOrder, nomorResi),
    });
  }
  return out;
}

export function serializePickupRowsToSheetValues(
  rows: SheetPickupRow[]
): string[][] {
  return [
    SHEET_HEADERS[SHEET_TABS.DATA_PICKUP],
    ...rows.map((p) => [
      normalizeCell(p.nomorOrder),
      normalizeCell(p.nomorResi),
      p.jenisPickup === 'Instant' ? 'Instant' : 'Reguler',
      normalizeCell(p.waktuPickup),
      normalizeCell(p.tanggalPickup),
      normalizeCell(p.jamPickup),
      normalizeCell(p.namaPetugas),
      normalizeCell(p.perangkat),
      normalizeCell(p.videoUrl),
    ]),
  ];
}

export function parsePickupRowsFromSheetValues(
  values: unknown[][] | undefined
): SheetPickupRow[] {
  if (!Array.isArray(values) || values.length <= 1) return [];
  const out: SheetPickupRow[] = [];
  for (let i = 1; i < values.length; i++) {
    const row = Array.isArray(values[i]) ? values[i] : [];
    const nomorOrder = normalizeCell(row[0]);
    const nomorResi = normalizeCell(row[1]);
    if (!nomorOrder && !nomorResi) continue;
    const jenisRaw = normalizeCell(row[2]).toLowerCase();
    const jenisPickup: 'Reguler' | 'Instant' =
      jenisRaw === 'instant' ? 'Instant' : 'Reguler';
    const waktuPickup = normalizeCell(row[3]);
    const tanggalPickup = normalizeCell(row[4]);
    const jamPickup = normalizeCell(row[5]);
    const namaPetugas = normalizeCell(row[6]);
    const perangkat = normalizeCell(row[7]);
    const rawVideoUrl = normalizeCell(row[8]);
    const safeVideoUrl =
      rawVideoUrl && (isSafeHttpUrl(rawVideoUrl) || rawVideoUrl.startsWith('/api/'))
        ? rawVideoUrl
        : undefined;
    const key = `${nomorOrder.toUpperCase()}|${nomorResi.toUpperCase()}`;
    out.push({
      id: `sheet-pickup-${key}`,
      nomorOrder,
      nomorResi,
      jenisPickup,
      waktuPickup: waktuPickup || `${tanggalPickup} ${jamPickup}`.trim(),
      tanggalPickup,
      jamPickup,
      timestampMs: Date.now() - i * 1000,
      namaPetugas,
      perangkat,
      sumber: detectOrderSource(nomorOrder, nomorResi),
      videoUrl: safeVideoUrl,
    });
  }
  return out;
}

export function serializePackersToSheetValues(
  packers: SheetPackerRow[]
): string[][] {
  return [
    SHEET_HEADERS[SHEET_TABS.DAFTAR_PACKER],
    ...packers.map((p) => [
      normalizeCell(p.nama),
      normalizeCell(p.pin),
      normalizeCell(p.peran),
      p.status === 'Nonaktif' ? 'Nonaktif' : 'Aktif',
      normalizeCell(p.tanggalDitambahkan),
      String(Number(p.gagalBerturut) || 0),
      normalizeCell(p.terkunciSampai),
      normalizeCell(p.fotoProfilId),
    ]),
  ];
}

export function parsePackersFromSheetValues(
  values: unknown[][] | undefined,
  existingPackers: SheetPackerRow[] = []
): SheetPackerRow[] {
  if (!Array.isArray(values) || values.length <= 1) return [];
  const existingMap = new Map(
    existingPackers.map((p) => [p.nama.trim().toLowerCase(), p])
  );
  const out: SheetPackerRow[] = [];
  for (let i = 1; i < values.length; i++) {
    const row = Array.isArray(values[i]) ? values[i] : [];
    const nama = normalizeCell(row[0]);
    const pin = normalizeCell(row[1]);
    if (!nama || !pin) continue;
    const prev = existingMap.get(nama.toLowerCase());
    const peranRaw = normalizeCell(row[2]);
    const statusRaw = normalizeCell(row[3]).toLowerCase();
    const status: 'Aktif' | 'Nonaktif' =
      statusRaw === 'nonaktif' ? 'Nonaktif' : 'Aktif';
    const gagalBerturut = Math.max(0, Number.parseInt(normalizeCell(row[5]), 10) || 0);
    const terkunciSampai = normalizeCell(row[6]);
    const fotoProfilId = normalizeCell(row[7]);
    out.push({
      nama,
      pin,
      peran: peranRaw,
      status,
      tanggalDitambahkan: normalizeCell(row[4]) || prev?.tanggalDitambahkan || '',
      gagalBerturut,
      terkunciSampai,
      fotoProfilId: fotoProfilId || prev?.fotoProfilId || '',
      fotoProfilDataUrl: prev?.fotoProfilDataUrl || '',
      lockedUntilMs: terkunciSampai ? prev?.lockedUntilMs || 0 : 0,
    });
  }
  return out;
}

export function serializeDevicesToSheetValues(
  devices: SheetDeviceRow[]
): string[][] {
  return [
    SHEET_HEADERS[SHEET_TABS.DAFTAR_PERANGKAT],
    ...devices.map((d) => [
      normalizeCell(d.namaPerangkat),
      d.aktif === 'Tidak' ? 'Tidak' : 'Ya',
      normalizeCell(d.tanggalDitambahkan),
    ]),
  ];
}

export function parseDevicesFromSheetValues(
  values: unknown[][] | undefined
): SheetDeviceRow[] {
  if (!Array.isArray(values) || values.length <= 1) return [];
  const out: SheetDeviceRow[] = [];
  for (let i = 1; i < values.length; i++) {
    const row = Array.isArray(values[i]) ? values[i] : [];
    const namaPerangkat = normalizeCell(row[0]);
    if (!namaPerangkat) continue;
    const aktifRaw = normalizeCell(row[1]).toLowerCase();
    out.push({
      namaPerangkat,
      aktif: aktifRaw === 'tidak' ? 'Tidak' : 'Ya',
      tanggalDitambahkan: normalizeCell(row[2]),
    });
  }
  return out;
}

export function serializePolaToSheetValues(rows: SheetPolaRow[]): string[][] {
  return [
    SHEET_HEADERS[SHEET_TABS.POLA_NOMOR],
    ...rows.map((r) => [
      r.jenis === 'Order' ? 'Order' : 'Resi',
      normalizeCell(r.namaPola),
      normalizeCell(r.awalan),
      normalizeCell(r.panjang),
      normalizeCell(r.format),
      r.aktif === 'Tidak' ? 'Tidak' : 'Ya',
    ]),
  ];
}

export function parsePolaFromSheetValues(
  values: unknown[][] | undefined
): SheetPolaRow[] {
  if (!Array.isArray(values) || values.length <= 1) return [];
  const out: SheetPolaRow[] = [];
  for (let i = 1; i < values.length; i++) {
    const row = Array.isArray(values[i]) ? values[i] : [];
    const jenisRaw = normalizeCell(row[0]).toLowerCase();
    const namaPola = normalizeCell(row[1]);
    if (!namaPola) continue;
    out.push({
      jenis: jenisRaw === 'order' ? 'Order' : 'Resi',
      namaPola,
      awalan: normalizeCell(row[2]),
      panjang: normalizeCell(row[3]),
      format: normalizeCell(row[4]),
      aktif: normalizeCell(row[5]).toLowerCase() === 'tidak' ? 'Tidak' : 'Ya',
    });
  }
  return out;
}

export function serializeOnboardingToSheetValues(
  map: Record<string, boolean>
): string[][] {
  const entries = Object.entries(map)
    .filter(([, done]) => Boolean(done))
    .sort(([a], [b]) => a.localeCompare(b, 'id'));
  return [
    SHEET_HEADERS[SHEET_TABS.STATUS_PANDUAN],
    ...entries.map(([nama]) => [nama, 'Ya']),
  ];
}

export function parseOnboardingFromSheetValues(
  values: unknown[][] | undefined
): Record<string, boolean> {
  const result: Record<string, boolean> = {};
  if (!Array.isArray(values) || values.length <= 1) return result;
  for (let i = 1; i < values.length; i++) {
    const row = Array.isArray(values[i]) ? values[i] : [];
    const nama = normalizeCell(row[0]).toLowerCase();
    const status = normalizeCell(row[1]).toLowerCase();
    if (nama && (status === 'ya' || status === 'true' || status === '1' || status === 'selesai')) {
      result[nama] = true;
    }
  }
  return result;
}

function packingRowKey(r: Pick<SheetPackingRow, 'nomorOrder' | 'nomorResi'>): string {
  const order = normalizeCell(r.nomorOrder).toUpperCase();
  const resi = normalizeCell(r.nomorResi).toUpperCase();
  return order ? `O:${order}` : `R:${resi}`;
}

/**
 * Gabungkan baris dari Google Sheet (sumber utama saat initial connect) dengan data app
 * agar data di Google Sheet yang sudah ada tetap terjaga dan data baru di app tidak hilang.
 */
export function mergePackingRowsInitial(
  sheetRows: SheetPackingRow[],
  appRows: SheetPackingRow[]
): SheetPackingRow[] {
  if (sheetRows.length === 0) return [...appRows];
  const merged = [...sheetRows];
  const existingKeys = new Set<string>();
  for (const r of merged) {
    if (r.nomorOrder) existingKeys.add(`O:${r.nomorOrder.toUpperCase()}`);
    if (r.nomorResi) existingKeys.add(`R:${r.nomorResi.toUpperCase()}`);
  }
  for (const r of appRows) {
    const oKey = r.nomorOrder ? `O:${r.nomorOrder.toUpperCase()}` : '';
    const rKey = r.nomorResi ? `R:${r.nomorResi.toUpperCase()}` : '';
    if ((oKey && existingKeys.has(oKey)) || (rKey && existingKeys.has(rKey))) {
      continue;
    }
    merged.push(r);
    if (oKey) existingKeys.add(oKey);
    if (rKey) existingKeys.add(rKey);
  }
  return merged;
}

export function mergePickupRowsInitial(
  sheetRows: SheetPickupRow[],
  appRows: SheetPickupRow[]
): SheetPickupRow[] {
  if (sheetRows.length === 0) return [...appRows];
  const merged = [...sheetRows];
  const seen = new Set(
    merged.map((p) => packingRowKey(p))
  );
  for (const p of appRows) {
    const k = packingRowKey(p);
    if (!seen.has(k)) {
      merged.push(p);
      seen.add(k);
    }
  }
  return merged;
}

export function serializeReturRowsToSheetValues(
  rows: SheetReturRow[]
): string[][] {
  return [
    SHEET_HEADERS[SHEET_TABS.DATA_RETUR],
    ...rows.map((r) => [
      normalizeCell(r.nomorOrder),
      normalizeCell(r.nomorResi),
      normalizeCell(r.kondisi),
      normalizeCell(r.catatan),
      String((r.photos || []).length),
      (r.photos || [])
        .map((p) => normalizeCell(p.url))
        .filter(Boolean)
        .join('\n'),
      normalizeCell(r.videoUrl),
      normalizeCell(r.namaPetugas),
      normalizeCell(r.tanggalRetur),
      normalizeCell(r.jamRetur),
      normalizeCell(r.perangkat),
    ]),
  ];
}

export function parseReturRowsFromSheetValues(
  values: unknown[][] | undefined
): SheetReturRow[] {
  if (!Array.isArray(values) || values.length <= 1) return [];
  const out: SheetReturRow[] = [];
  for (let i = 1; i < values.length; i++) {
    const row = Array.isArray(values[i]) ? values[i] : [];
    const nomorOrder = normalizeCell(row[0]);
    const nomorResi = normalizeCell(row[1]);
    if (!nomorOrder && !nomorResi) continue;
    const kondisi = normalizeCell(row[2]);
    const catatan = normalizeCell(row[3]);
    const rawLinks = normalizeCell(row[5]);
    const photoUrls = rawLinks
      ? rawLinks
          .split(/[\n,]+/)
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    const videoUrl = normalizeCell(row[6]);
    const namaPetugas = normalizeCell(row[7]);
    const tanggalRetur = normalizeCell(row[8]);
    const jamRetur = normalizeCell(row[9]);
    const perangkat = normalizeCell(row[10]);

    out.push({
      id: `ret_sheet_${i}_${(nomorOrder || nomorResi).replace(/[^a-zA-Z0-9]/g, '').slice(0, 16)}`,
      nomorOrder,
      nomorResi,
      scannedCode: nomorOrder || nomorResi,
      sumber: detectOrderSource(nomorOrder, nomorResi),
      kondisi,
      catatan,
      photos: photoUrls.map((url, idx) => ({
        id: `ret_sh_ph_${i}_${idx + 1}`,
        fileName: `Retur_Foto_${idx + 1}.jpg`,
        url,
        capturedAt: `${tanggalRetur} ${jamRetur}`.trim(),
      })),
      videoUrl,
      videoFileName: videoUrl ? `Retur_Video_${nomorOrder || nomorResi}.mp4` : '',
      videoDurationSeconds: 0,
      namaPetugas,
      perangkat,
      tanggalRetur,
      jamRetur,
      timestampMs: Date.now() - i * 1000,
      uploadStatus: 'synced',
    });
  }
  return out;
}

export function mergeReturRowsInitial(
  sheetRows: SheetReturRow[],
  appRows: SheetReturRow[]
): SheetReturRow[] {
  if (sheetRows.length === 0) return [...appRows];
  const merged = [...sheetRows];
  const seen = new Set(merged.map((r) => packingRowKey(r)));
  for (const r of appRows) {
    const k = packingRowKey(r);
    if (!seen.has(k)) {
      merged.push(r);
      seen.add(k);
    }
  }
  return merged;
}

export function computeSyncFingerprint(data: {
  orders: SheetPackingRow[];
  pickups: SheetPickupRow[];
  returs?: SheetReturRow[];
  packers: SheetPackerRow[];
  devices: SheetDeviceRow[];
  patterns: SheetPolaRow[];
  onboarding: Record<string, boolean>;
}): string {
  return JSON.stringify({
    o: serializePackingRowsToSheetValues(data.orders),
    p: serializePickupRowsToSheetValues(data.pickups),
    rt: serializeReturRowsToSheetValues(data.returs || []),
    u: serializePackersToSheetValues(data.packers),
    d: serializeDevicesToSheetValues(data.devices),
    r: serializePolaToSheetValues(data.patterns),
    g: serializeOnboardingToSheetValues(data.onboarding),
  });
}
