import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatMediaFileSize,
  parseExternalMediaUrl,
  summarizeNoteMedia,
  validateLocalMediaFile,
} from './noteMediaStorage';

test('parseExternalMediaUrl converts YouTube watch, short, and shorts links cleanly', () => {
  const watch = parseExternalMediaUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.ok(!('error' in watch));
  assert.equal(watch.kind, 'video');
  assert.equal(watch.source, 'youtube');
  assert.equal(watch.url, 'https://www.youtube.com/embed/dQw4w9WgXcQ');

  const shortLink = parseExternalMediaUrl('https://youtu.be/dQw4w9WgXcQ');
  assert.ok(!('error' in shortLink));
  assert.equal(shortLink.url, 'https://www.youtube.com/embed/dQw4w9WgXcQ');

  const shorts = parseExternalMediaUrl('https://youtube.com/shorts/dQw4w9WgXcQ');
  assert.ok(!('error' in shorts));
  assert.equal(shorts.url, 'https://www.youtube.com/embed/dQw4w9WgXcQ');
});

test('parseExternalMediaUrl rejects unsafe protocols and detects direct image/video links', () => {
  assert.ok('error' in parseExternalMediaUrl('javascript:alert(1)'));
  assert.ok('error' in parseExternalMediaUrl('data:text/html,hi'));
  assert.ok('error' in parseExternalMediaUrl('not-a-url'));

  const img = parseExternalMediaUrl('https://example.com/materi/diagram.png');
  assert.ok(!('error' in img));
  assert.equal(img.kind, 'image');
  assert.equal(img.source, 'url');
  assert.equal(img.defaultName, 'diagram.png');

  const vid = parseExternalMediaUrl('https://example.com/materi/praktikum.mp4');
  assert.ok(!('error' in vid));
  assert.equal(vid.kind, 'video');
  assert.equal(vid.source, 'url');
  assert.equal(vid.defaultName, 'praktikum.mp4');
});

test('validateLocalMediaFile enforces type and size limits accurately', () => {
  const okImg = validateLocalMediaFile({ name: 'foto.jpg', type: 'image/jpeg', size: 1024 * 500 });
  assert.equal(okImg.kind, 'image');

  const badImg = validateLocalMediaFile(
    { name: 'doc.pdf', type: 'application/pdf', size: 1024 },
    'image'
  );
  assert.ok(badImg.error);

  const hugeVideo = validateLocalMediaFile(
    { name: 'rekaman.mp4', type: 'video/mp4', size: 80 * 1024 * 1024 },
    'video'
  );
  assert.ok(hugeVideo.error);

  assert.equal(formatMediaFileSize(512 * 1024), '512 KB');
  assert.equal(formatMediaFileSize(2.5 * 1024 * 1024), '2.5 MB');
  assert.equal(
    summarizeNoteMedia([
      { id: '1', kind: 'image', source: 'local', name: 'a.png', createdAt: '' },
      { id: '2', kind: 'video', source: 'youtube', name: 'yt', createdAt: '' },
    ]),
    '1 gambar, 1 video'
  );
});
