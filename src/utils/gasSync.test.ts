import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAlignedByteRanges,
  buildScanStartedPayload,
  DRIVE_RESUMABLE_CHUNK_GRANULARITY,
  isExternalGasUrl,
  parseGasResponseJson,
  resolveEffectiveGasScriptUrl,
  sanitizeVideoMimeType,
  selectRetryableRecordings,
  upsertOrderRowRealtime,
} from './gasSync';
import type { OrderRow, RecordingRecord } from './packingLogic';

test('resolveEffectiveGasScriptUrl falls back to runtime env when client sends /api/gas-webapp', () => {
  const realGas = 'https://script.google.com/macros/s/AKfycb123456/exec';
  assert.equal(isExternalGasUrl('/api/gas-webapp'), false);
  assert.equal(isExternalGasUrl('http://localhost:3000/api/gas-webapp'), false);
  assert.equal(isExternalGasUrl(realGas), true);

  assert.equal(
    resolveEffectiveGasScriptUrl('/api/gas-webapp', [undefined, realGas]),
    realGas
  );
  assert.equal(
    resolveEffectiveGasScriptUrl('', [realGas]),
    realGas
  );
  assert.equal(
    resolveEffectiveGasScriptUrl(realGas, ['https://script.google.com/macros/s/OTHER/exec']),
    realGas
  );
  assert.equal(
    resolveEffectiveGasScriptUrl('/api/gas-webapp', ['', undefined]),
    ''
  );
});

test('parseGasResponseJson rejects HTML login/error pages instead of faking success', () => {
  const htmlLogin = '<!DOCTYPE html><html><body><a href="https://accounts.google.com/ServiceLogin">Sign in</a></body></html>';
  const resHtml = parseGasResponseJson(htmlLogin, true, 200);
  assert.equal(resHtml.ok, false);
  assert.match(resHtml.errorMessage || '', /HTML|Anyone/i);

  const okJson = parseGasResponseJson(
    JSON.stringify({ status: 'ok', fileId: 'abc123', fileUrl: 'https://drive.google.com/file/d/abc123/view' }),
    true,
    200
  );
  assert.equal(okJson.ok, true);
  assert.equal(okJson.data?.fileId, 'abc123');

  const errJson = parseGasResponseJson(
    JSON.stringify({ status: 'error', message: 'Folder Drive tidak ditemukan' }),
    true,
    200
  );
  assert.equal(errJson.ok, false);
  assert.equal(errJson.errorMessage, 'Folder Drive tidak ditemukan');
});

test('buildScanStartedPayload handles resi-only, order-only, and ignores empty codes', () => {
  assert.equal(buildScanStartedPayload({ nomorOrder: '-', nomorResi: '' }), null);

  const resiPayload = buildScanStartedPayload({
    nomorOrder: '',
    nomorResi: 'SPXID06191307710B',
    namaPacker: 'Andi',
    tanggalPacking: '14/12/2026',
    jamPacking: '10:05',
    perangkat: 'HP-Gudang-01',
  });
  assert.ok(resiPayload);
  assert.equal(resiPayload.nomorOrder, '');
  assert.equal(resiPayload.nomorResi, 'SPXID06191307710B');
  assert.equal(resiPayload.scannedCode, 'SPXID06191307710B');
});

test('upsertOrderRowRealtime inserts immediately on scan and updates linkVideo on upload without duplicates', () => {
  const initial: OrderRow[] = [];

  const afterScan = upsertOrderRowRealtime(initial, {
    nomorResi: 'SPXID99001122334Z',
    namaPacker: 'Andi',
    tanggalPacking: '14/12/2026',
    jamPacking: '10:15',
    linkVideo: '',
    perangkat: 'HP-Gudang-01',
  });
  assert.equal(afterScan.length, 1);
  assert.equal(afterScan[0].nomorResi, 'SPXID99001122334Z');
  assert.equal(afterScan[0].linkVideo, '');

  const afterUpload = upsertOrderRowRealtime(afterScan, {
    nomorResi: 'SPXID99001122334Z',
    namaPacker: 'Andi',
    tanggalPacking: '14/12/2026',
    jamPacking: '10:15',
    linkVideo: 'https://drive.google.com/file/d/REAL_ID/view',
    perangkat: 'HP-Gudang-01',
  });
  assert.equal(afterUpload.length, 1);
  assert.equal(
    afterUpload[0].linkVideo,
    'https://drive.google.com/file/d/REAL_ID/view'
  );
});

test('selectRetryableRecordings includes pending and failed items respecting retry limit and forceRetry', () => {
  const mk = (id: string, uploadStatus: RecordingRecord['uploadStatus'], retryCount: number): RecordingRecord => ({
    id,
    tanggal: '2026-12-14',
    jamMulai: '10:00:00',
    jamSelesai: '10:00:10',
    durasiDetik: 10,
    durasiFormatted: '00:10',
    namaPacker: 'Andi',
    nomorOrder: '',
    nomorResi: `SPX${id}`,
    scannedCode: `SPX${id}`,
    uploadStatus,
    driveFileUrl: '',
    driveFolderPath: '',
    fileName: `${id}.mp4`,
    perangkat: 'HP-01',
    version: 1,
    isManualInput: false,
    retryCount,
  });

  const list = [
    mk('1', 'pending', 0),
    mk('2', 'failed', 2),
    mk('3', 'failed', 5),
    mk('4', 'uploaded', 0),
  ];

  assert.deepEqual(
    selectRetryableRecordings(list, 5, false).map((r) => r.id),
    ['1', '2']
  );
  assert.deepEqual(
    selectRetryableRecordings(list, 5, true).map((r) => r.id),
    ['1', '2', '3']
  );
});

test('sanitizeVideoMimeType strips iOS/Android codec parameters cleanly', () => {
  assert.equal(
    sanitizeVideoMimeType('video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'clip.mp4'),
    'video/mp4'
  );
  assert.equal(
    sanitizeVideoMimeType('video/webm;codecs=vp8,opus', 'clip.webm'),
    'video/webm'
  );
  assert.equal(sanitizeVideoMimeType('', 'packing_123.mp4'), 'video/mp4');
  assert.equal(sanitizeVideoMimeType('', 'packing_123.webm'), 'video/webm');
});

test('buildAlignedByteRanges guarantees every non-final chunk is a multiple of 256 KiB', () => {
  // 5.2 MB video with unaligned requested chunk size (1,500,000)
  const totalBytes = 5_200_000;
  const ranges = buildAlignedByteRanges(totalBytes, 1_500_000);
  assert.ok(ranges.length >= 2);
  assert.equal(ranges[0].start, 0);
  assert.equal(ranges[ranges.length - 1].end, totalBytes - 1);

  for (let i = 0; i < ranges.length; i++) {
    const r = ranges[i];
    const len = r.end - r.start + 1;
    if (i > 0) {
      assert.equal(r.start, ranges[i - 1].end + 1);
    }
    if (i < ranges.length - 1) {
      assert.equal(len % DRIVE_RESUMABLE_CHUNK_GRANULARITY, 0);
    } else {
      assert.ok(len > 0);
    }
  }
});
