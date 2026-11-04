require('dotenv').config({ path: '.env.imagekit' });

const ImageKit = require('imagekit');
const fs = require('fs');
const path = require('path');

const imagekit = new ImageKit({
  publicKey: process.env.IMAGEKIT_PUBLIC_KEY,
  privateKey: process.env.IMAGEKIT_PRIVATE_KEY,
  urlEndpoint: process.env.IMAGEKIT_URL_ENDPOINT,
});

const IMAGE_FOLDER = path.join(
  __dirname,
  'assets',
  'exercise-catalogue',
  'catalogue',
  'media',
  'still'
);

const LOG_FILE = path.join(__dirname, 'imagekit-uploaded.txt');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  if (
    !process.env.IMAGEKIT_PUBLIC_KEY ||
    !process.env.IMAGEKIT_PRIVATE_KEY ||
    !process.env.IMAGEKIT_URL_ENDPOINT
  ) {
    throw new Error('Missing ImageKit credentials in .env.imagekit');
  }

  if (!fs.existsSync(IMAGE_FOLDER)) {
    throw new Error(`Image folder not found: ${IMAGE_FOLDER}`);
  }

  const files = fs
    .readdirSync(IMAGE_FOLDER)
    .filter((name) => /\.webp$/i.test(name));

  const completed = new Set(
    fs.existsSync(LOG_FILE)
      ? fs.readFileSync(LOG_FILE, 'utf8').split(/\r?\n/).filter(Boolean)
      : []
  );

  console.log(`Found ${files.length} WebP images.`);
  console.log(`${completed.size} images already recorded as uploaded.`);

  for (let i = 0; i < files.length; i++) {
    const filename = files[i];

    if (completed.has(filename)) continue;

    const filePath = path.join(IMAGE_FOLDER, filename);

    try {
      const result = await imagekit.upload({
        file: fs.readFileSync(filePath),
        fileName: filename,
        folder: '/fittrack-exercises/still',
        useUniqueFileName: false,
        overwriteFile: true,
      });

      fs.appendFileSync(LOG_FILE, `${filename}\n`);
      completed.add(filename);

      console.log(`[${i + 1}/${files.length}] Uploaded: ${filename}`);
      console.log(`  ${result.url}`);

      // Small pause between uploads to reduce request bursts.
      await sleep(200);
    } catch (error) {
      console.error(`FAILED: ${filename}`);
      console.error(error.message || error);
      await sleep(1000);
    }
  }

  console.log('\nImage upload pass finished.');
  console.log(`Successfully recorded: ${completed.size}`);
  console.log(`Upload log: ${LOG_FILE}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});