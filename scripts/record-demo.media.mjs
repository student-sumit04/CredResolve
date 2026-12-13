import assert from 'node:assert/strict';

// Keep the application dependency-free. This recorder helper uses Chrome's
// H.264 encoder only when an optional Playwright recording is requested.
export async function exportDemoMp4(browser, webmPath, output) {
  const context = await browser.newContext({ acceptDownloads: true });
  try {
    const page = await context.newPage();
    await page.setContent('<input type="file"><video muted playsinline></video>');
    await page.locator('input').setInputFiles(webmPath);
    const downloadPromise = page.waitForEvent('download', { timeout: 180_000 });
    const input = await page.evaluate(async () => {
      const media = document.querySelector('video');
      media.src = URL.createObjectURL(document.querySelector('input').files[0]);
      await new Promise((resolve, reject) => {
        media.onloadedmetadata = resolve;
        media.onerror = () => reject(new Error('Could not decode the browser capture.'));
      });
      const mimeType = 'video/mp4;codecs=avc1.420033';
      if (!MediaRecorder.isTypeSupported(mimeType)) throw new Error('H.264 recording is unavailable in Chromium.');
      const canvas = document.createElement('canvas');
      canvas.width = media.videoWidth;
      canvas.height = media.videoHeight;
      const painter = canvas.getContext('2d', { alpha: false });
      const stream = canvas.captureStream(25);
      const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3_200_000 });
      const chunks = [];
      recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data); };
      const finalized = new Promise((resolve, reject) => {
        recorder.onstop = resolve;
        recorder.onerror = ({ error }) => reject(error);
      });
      const ended = new Promise((resolve, reject) => {
        media.onended = resolve;
        media.onerror = () => reject(new Error('Playback failed during conversion.'));
      });
      function draw() {
        painter.drawImage(media, 0, 0);
        if (!media.ended) media.requestVideoFrameCallback(draw);
      }
      recorder.start();
      media.requestVideoFrameCallback(draw);
      await media.play();
      await ended;
      recorder.stop();
      await finalized;
      stream.getTracks().forEach(track => track.stop());
      const blob = new Blob(chunks, { type: 'video/mp4' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'credresolve-demo.mp4';
      link.click();
      return { duration: media.duration, width: media.videoWidth, height: media.videoHeight };
    });
    const download = await downloadPromise;
    await download.saveAs(output);

    await page.locator('input').setInputFiles(output);
    const verified = await page.evaluate(async () => {
      const media = document.querySelector('video');
      const ready = new Promise((resolve, reject) => {
        media.onloadeddata = resolve;
        media.onerror = () => reject(new Error('MP4 playback verification failed.'));
      });
      media.src = URL.createObjectURL(document.querySelector('input').files[0]);
      await ready;
      return { duration: media.duration, width: media.videoWidth, height: media.videoHeight };
    });
    assert.equal(verified.width, input.width);
    assert.equal(verified.height, input.height);
    assert.ok(Math.abs(verified.duration - input.duration) < 1.5, 'MP4 duration changed unexpectedly');
    return verified;
  } finally {
    await context.close();
  }
}
