import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractSpreadsheetId,
  serializePackingRowsToSheetValues,
  parsePackingRowsFromSheetValues,
  serializePickupRowsToSheetValues,
  parsePickupRowsFromSheetValues,
  serializePackersToSheetValues,
  parsePackersFromSheetValues,
  serializeDevicesToSheetValues,
  parseDevicesFromSheetValues,
  serializeOnboardingToSheetValues,
  parseOnboardingFromSheetValues,
  mergePackingRowsInitial,
  computeSyncFingerprint,
} from './googleSheetsSync';

test('extractSpreadsheetId accepts valid Google Sheets URLs and raw IDs and blocks untrusted hosts/paths', () => {
  const validId = '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms';
  assert.equal(
    extractSpreadsheetId(
      `https://docs.google.com/spreadsheets/d/${validId}/edit#gid=0`
    ),
    validId
  );
  assert.equal(
    extractSpreadsheetId(
      `https://docs.google.com/spreadsheets/d/${validId}/edit?usp=sharing`
    ),
    validId
  );
  assert.equal(extractSpreadsheetId(validId), validId);

  // Reject invalid / SSRF / path traversal inputs
  assert.equal(extractSpreadsheetId(''), null);
  assert.equal(extractSpreadsheetId('short123'), null);
  assert.equal(
    extractSpreadsheetId(`https://evil.example.com/spreadsheets/d/${validId}/edit`),
    null
  );
  assert.equal(
    extractSpreadsheetId(`http://docs.google.com/spreadsheets/d/${validId}/edit`),
    null
  );
  assert.equal(extractSpreadsheetId('../../../etc/passwd'), null);
  assert.equal(extractSpreadsheetId('javascript:alert(1)'), null);
});

test('packing rows round-trip preserves leading zeros, empty cells, and blocks unsafe video URLs', () => {
  const rows = [
    {
      nomorOrder: '001234567890123',
      nomorResi: 'SPXID049281726',
      namaPacker: 'Budi',
      tanggalPacking: '12/08/2025',
      jamPacking: '09:15',
      linkVideo: 'https://drive.google.com/file/d/abc123/view',
      perangkat: 'HP-Gudang-01',
    },
    {
      nomorOrder: '261126AN0XTT7G',
      nomorResi: '',
      namaPacker: 'Andi',
      tanggalPacking: '14/08/2025',
      jamPacking: '14:05',
      linkVideo: 'javascript:alert(1)',
      perangkat: 'HP-Gudang-01',
    },
  ];
  const values = serializePackingRowsToSheetValues(rows);
  assert.equal(values.length, 3);
  const parsed = parsePackingRowsFromSheetValues(values);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].nomorOrder, '001234567890123');
  assert.equal(parsed[0].linkVideo, 'https://drive.google.com/file/d/abc123/view');
  assert.equal(parsed[1].nomorResi, '');
  assert.equal(parsed[1].linkVideo, ''); // unsafe javascript: URL stripped
});

test('packers round-trip preserves 6-digit PINs with leading zero and status', () => {
  const packers = [
    {
      nama: 'Budi',
      pin: '012345',
      peran: 'Packer',
      status: 'Aktif' as const,
      tanggalDitambahkan: '01/08/2025 08:00',
      gagalBerturut: 0,
      terkunciSampai: '',
      fotoProfilId: '',
      fotoProfilDataUrl: 'data:image/jpeg;base64,abc',
      lockedUntilMs: 0,
    },
  ];
  const values = serializePackersToSheetValues(packers);
  const parsed = parsePackersFromSheetValues(values, packers);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].pin, '012345');
  assert.equal(parsed[0].fotoProfilDataUrl, 'data:image/jpeg;base64,abc');
});

test('pickup, devices, and onboarding status round-trip cleanly', () => {
  const pickups = [
    {
      id: 'p1',
      nomorOrder: '261126AN0XTT7G',
      nomorResi: '',
      jenisPickup: 'Instant' as const,
      waktuPickup: '01/12/2026 10:15',
      tanggalPickup: '01/12/2026',
      jamPickup: '10:15',
      timestampMs: 1700000000000,
      namaPetugas: 'Andi',
      perangkat: 'HP-Gudang-01',
      videoUrl: '/api/pickup/video/sample.webm',
    },
  ];
  const parsedPickups = parsePickupRowsFromSheetValues(
    serializePickupRowsToSheetValues(pickups)
  );
  assert.equal(parsedPickups.length, 1);
  assert.equal(parsedPickups[0].jenisPickup, 'Instant');
  assert.equal(parsedPickups[0].videoUrl, '/api/pickup/video/sample.webm');

  const devices = [
    {
      namaPerangkat: 'HP-Gudang-01',
      aktif: 'Ya' as const,
      tanggalDitambahkan: '01/08/2025',
    },
  ];
  const parsedDevices = parseDevicesFromSheetValues(
    serializeDevicesToSheetValues(devices)
  );
  assert.deepEqual(parsedDevices, devices);

  const onboarding = { andi: true, budi: true, fajar: false };
  const parsedOnboarding = parseOnboardingFromSheetValues(
    serializeOnboardingToSheetValues(onboarding)
  );
  assert.deepEqual(parsedOnboarding, { andi: true, budi: true });
});

test('mergePackingRowsInitial preserves existing Sheet rows and appends non-duplicate app rows', () => {
  const sheetRows = [
    {
      nomorOrder: 'ORD-SHEET-1',
      nomorResi: 'SPX111',
      namaPacker: 'Siti',
      tanggalPacking: '01/12/2026',
      jamPacking: '09:00',
      linkVideo: '',
      perangkat: 'HP-Gudang-01',
    },
  ];
  const appRows = [
    {
      nomorOrder: 'ORD-SHEET-1',
      nomorResi: 'SPX111',
      namaPacker: 'Budi',
      tanggalPacking: '01/12/2026',
      jamPacking: '08:00',
      linkVideo: '',
      perangkat: 'HP-Gudang-01',
    },
    {
      nomorOrder: 'ORD-APP-2',
      nomorResi: 'SPX222',
      namaPacker: 'Andi',
      tanggalPacking: '01/12/2026',
      jamPacking: '10:00',
      linkVideo: '',
      perangkat: 'HP-Gudang-01',
    },
  ];
  const merged = mergePackingRowsInitial(sheetRows, appRows);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].namaPacker, 'Siti'); // Sheet row wins on conflict
  assert.equal(merged[1].nomorOrder, 'ORD-APP-2');
});

test('computeSyncFingerprint changes when data changes and stays stable otherwise', () => {
  const base = {
    orders: [],
    pickups: [],
    packers: [],
    devices: [],
    patterns: [],
    onboarding: { andi: true },
  };
  const fp1 = computeSyncFingerprint(base);
  const fp2 = computeSyncFingerprint({ ...base, onboarding: { andi: true } });
  const fp3 = computeSyncFingerprint({
    ...base,
    onboarding: { andi: true, fajar: true },
  });
  assert.equal(fp1, fp2);
  assert.notEqual(fp1, fp3);
});
