require('dotenv').config({ path: '.env.imagekit' });

const ImageKit = require('imagekit');
const fs = require('fs');
const path = require('path');

const imagekit = new ImageKit({
  publicKey: process.env.IMAGEKIT_PUBLIC_KEY,
  privateKey: process.env.IMAGEKIT_PRIVATE_KEY,
  urlEndpoint: process.env.IMAGEKIT_URL_ENDPOINT,
});

const VIDEO_FOLDER = path.join(
  __dirname,
  'assets',
  'exercise-catalogue',
  'catalogue',
  'media',
  'clip'
);

const SUCCESS_LOG = path.join(
  __dirname,
  'imagekit-videos-uploaded.txt'
);

const FAILURE_LOG = path.join(
  __dirname,
  'imagekit-videos-failed.txt'
);

const sleep = (ms) =>
  new Promise((resolve) => setTimeout(resolve, ms));

async function uploadWithRetry(filename, filePath) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const result = await imagekit.upload({
        file: fs.createReadStream(filePath),
        fileName: filename,
        folder: '/fittrack-exercises/clip',
        useUniqueFileName: false,
        overwriteFile: true,
      });

      return result;
    } catch (error) {
      console.error(
        `Attempt ${attempt}/4 failed for ${filename}:`,
        error.message || error
      );

      if (attempt === 4) {
        throw error;
      }

      await sleep(attempt * 3000);
    }
  }
}

async function main() {
  if (
    !process.env.IMAGEKIT_PUBLIC_KEY ||
    !process.env.IMAGEKIT_PRIVATE_KEY ||
    !process.env.IMAGEKIT_URL_ENDPOINT
  ) {
    throw new Error(
      'Missing ImageKit credentials in .env.imagekit'
    );
  }

  if (!fs.existsSync(VIDEO_FOLDER)) {
    throw new Error(
      `Video folder not found: ${VIDEO_FOLDER}`
    );
  }

  const files = fs
    .readdirSync(VIDEO_FOLDER)
    .filter((name) => /\.mp4$/i.test(name))
    .sort();

  const completed = new Set(
    fs.existsSync(SUCCESS_LOG)
      ? fs
          .readFileSync(SUCCESS_LOG, 'utf8')
          .split(/\r?\n/)
          .filter(Boolean)
      : []
  );

  const pending = files.filter(
    (filename) => !completed.has(filename)
  );

  console.log('====================================');
  console.log('FitTrack AI — ImageKit Video Uploader');
  console.log('====================================');
  console.log(`Videos found: ${files.length}`);
  console.log(`Previously uploaded: ${completed.size}`);
  console.log(`Remaining: ${pending.length}`);
  console.log('Uploading all remaining videos...');
  console.log('');

  let uploadedThisRun = 0;
  let failedThisRun = 0;

  for (let i = 0; i < pending.length; i++) {
    const filename = pending[i];
    const filePath = path.join(VIDEO_FOLDER, filename);

    console.log(
      `[${i + 1}/${pending.length}] Uploading ${filename}`
    );

    try {
      const result = await uploadWithRetry(
        filename,
        filePath
      );

      fs.appendFileSync(SUCCESS_LOG, `${filename}\n`);

      // Remove an earlier failure entry if a retry now succeeds.
      if (fs.existsSync(FAILURE_LOG)) {
        const remainingFailures = fs
          .readFileSync(FAILURE_LOG, 'utf8')
          .split(/\r?\n/)
          .filter((line) => line && line !== filename);

        fs.writeFileSync(
          FAILURE_LOG,
          remainingFailures.length
            ? `${remainingFailures.join('\n')}\n`
            : ''
        );
      }

      uploadedThisRun++;

      console.log(`SUCCESS: ${filename}`);
      console.log(`URL: ${result.url}`);
    } catch (error) {
      failedThisRun++;

      fs.appendFileSync(FAILURE_LOG, `${filename}\n`);

      console.error(`FAILED: ${filename}`);
      console.error(error.message || error);
    }

    console.log(
      `Progress: ${i + 1}/${pending.length} processed this run`
    );
    console.log('');

    // Avoid sending a burst of upload requests.
    await sleep(500);
  }

  console.log('====================================');
  console.log('UPLOAD FINISHED');
  console.log(`Successful this run: ${uploadedThisRun}`);
  console.log(`Failed this run: ${failedThisRun}`);
  console.log(`Success log: ${SUCCESS_LOG}`);
  console.log(`Failure log: ${FAILURE_LOG}`);
  console.log('====================================');
}

main().catch((error) => {
  console.error('Uploader stopped:', error);
  process.exitCode = 1;
});