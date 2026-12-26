import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampFmeaScore,
  formatRecordingSeconds,
  inferAudioMimeFromFile,
  normalizeAudioMimeType,
  parseRiskAudioAnalysis,
} from './riskAudioLogic';

test('normalizeAudioMimeType strips codecs and normalizes common mobile audio types', () => {
  assert.equal(normalizeAudioMimeType('audio/webm;codecs=opus'), 'audio/webm');
  assert.equal(normalizeAudioMimeType('audio/x-m4a'), 'audio/mp4');
  assert.equal(normalizeAudioMimeType('video/mp4'), 'audio/mp4');
  assert.equal(normalizeAudioMimeType('video/3gpp'), 'audio/3gpp');
  assert.equal(normalizeAudioMimeType('audio/wave'), 'audio/wav');
  assert.equal(normalizeAudioMimeType(''), 'audio/webm');
  assert.equal(normalizeAudioMimeType('application/octet-stream'), 'audio/webm');
});

test('inferAudioMimeFromFile accepts mobile recorder files and rejects non-audio files', () => {
  assert.equal(inferAudioMimeFromFile({ name: 'Rekaman.m4a', type: 'video/mp4' }), 'audio/mp4');
  assert.equal(
    inferAudioMimeFromFile({ name: 'Catatan.3gp', type: 'application/octet-stream' }),
    'audio/3gpp'
  );
  assert.equal(inferAudioMimeFromFile({ name: 'suara.opus', type: '' }), 'audio/ogg');
  assert.equal(inferAudioMimeFromFile({ name: 'memo.amr', type: 'application/octet-stream' }), 'audio/amr');
  assert.equal(inferAudioMimeFromFile({ name: 'foto.jpg', type: 'image/jpeg' }), null);
});

test('clampFmeaScore rounds and clamps values into 1..10', () => {
  assert.equal(clampFmeaScore(0), 1);
  assert.equal(clampFmeaScore(-3), 1);
  assert.equal(clampFmeaScore(12), 10);
  assert.equal(clampFmeaScore(6.6), 7);
  assert.equal(clampFmeaScore('invalid', 5), 5);
});

test('formatRecordingSeconds formats MM:SS accurately', () => {
  assert.equal(formatRecordingSeconds(0), '00:00');
  assert.equal(formatRecordingSeconds(65), '01:05');
  assert.equal(formatRecordingSeconds(-4), '00:00');
});

test('parseRiskAudioAnalysis parses fenced JSON and clamps scores safely', () => {
  const raw = `\`\`\`json
  {
    "transcript": "Tadi di jalan banyak yang ngebut, saya capek dan hampir kepancing emosi.",
    "severity": 11,
    "occurrence": 7.4,
    "detection": 0,
    "severityReason": "Bisa mengganggu keselamatan saat berkendara.",
    "occurrenceReason": "Sering terjadi di jam pulang.",
    "detectionReason": "Sulit sadar saat kelelahan.",
    "summary": "Risiko tinggi akibat lelah dan pemicu lalu lintas.",
    "failureReasons": "lelah, orang ngebut",
    "successReasons": "menarik napas sebentar",
    "recommendation": "Berhenti sejenak saat lelah dan fokus pada lajur aman."
  }
  \`\`\``;
  const parsed = parseRiskAudioAnalysis(raw);
  assert.ok(parsed);
  assert.equal(parsed.severity, 10);
  assert.equal(parsed.occurrence, 7);
  assert.equal(parsed.detection, 1);
  assert.equal(parsed.failureReasons, 'lelah, orang ngebut');
  assert.equal(parsed.successReasons, 'menarik napas sebentar');
  assert.equal(parseRiskAudioAnalysis('not json at all'), null);
});
