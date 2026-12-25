#!/usr/bin/env node
// scripts/decimate-spz.ts
//
// Batch-decimate all full-resolution SPZ files in the R2 bucket to 100k points.
//
// Usage:
//   R2_ACCESS_KEY_ID=xxx R2_SECRET_ACCESS_KEY=yyy \
//     node --experimental-strip-types scripts/decimate-spz.ts
//
// Options (via env):
//   R2_ACCESS_KEY_ID      - Cloudflare R2 access key (required)
//   R2_SECRET_ACCESS_KEY  - Cloudflare R2 secret key (required)
//   R2_ENDPOINT           - Custom S3 endpoint (replace ACCOUNT_ID in the default)
//   SPZ_TARGET_POINTS     - Target point count (default: 100000)
//   SPZ_BUCKET            - Bucket name (default: anify)
//   SPZ_PREFIX            - Object key prefix (default: gs/)
//   SPZ_FORCE             - Set to "1" to overwrite existing 100k files

import {
  S3Client,
  ListObjectsV2Command,
  GetObjectCommand,
  PutObjectCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";

import { decimateSpz } from "../src/tools/spz-decimator.ts";

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const R2_ENDPOINT =
  process.env.R2_ENDPOINT ??
  "https://ACCOUNT_ID.r2.cloudflarestorage.com";

const BUCKET = process.env.SPZ_BUCKET ?? "anify";
const PREFIX = process.env.SPZ_PREFIX ?? "gs/";
const TARGET_POINTS = Number(process.env.SPZ_TARGET_POINTS) || 100_000;
const FORCE = process.env.SPZ_FORCE === "1";

// ---------------------------------------------------------------------------
// R2 / S3 helpers
// ---------------------------------------------------------------------------

function createClient(): S3Client {
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;

  if (!accessKeyId || !secretAccessKey) {
    console.error(
      "Error: R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY must be set.",
    );
    process.exit(1);
  }

  return new S3Client({
    region: "auto",
    endpoint: R2_ENDPOINT,
    credentials: { accessKeyId, secretAccessKey },
  });
}

/** List all full-resolution SPZ files (exclude _500k and _100k variants). */
async function listFullResSpzFiles(client: S3Client): Promise<string[]> {
  const keys: string[] = [];
  let continuationToken: string | undefined;

  do {
    const res = await client.send(
      new ListObjectsV2Command({
        Bucket: BUCKET,
        Prefix: PREFIX,
        ContinuationToken: continuationToken,
      }),
    );

    for (const obj of res.Contents ?? []) {
      const key = obj.Key!;
      if (
        key.endsWith(".spz") &&
        !key.includes("_500k") &&
        !key.includes("_100k")
      ) {
        keys.push(key);
      }
    }

    continuationToken = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (continuationToken);

  return keys.sort();
}

async function objectExists(
  client: S3Client,
  key: string,
): Promise<boolean> {
  try {
    await client.send(new HeadObjectCommand({ Bucket: BUCKET, Key: key }));
    return true;
  } catch {
    return false;
  }
}

async function downloadFile(
  client: S3Client,
  key: string,
): Promise<Uint8Array> {
  const res = await client.send(
    new GetObjectCommand({ Bucket: BUCKET, Key: key }),
  );
  const stream = res.Body as AsyncIterable<Uint8Array>;
  const chunks: Uint8Array[] = [];
  for await (const chunk of stream) {
    chunks.push(chunk);
  }
  return new Uint8Array(Buffer.concat(chunks));
}

async function uploadFile(
  client: S3Client,
  key: string,
  data: Uint8Array,
): Promise<void> {
  await client.send(
    new PutObjectCommand({
      Bucket: BUCKET,
      Key: key,
      Body: data,
      ContentType: "application/octet-stream",
    }),
  );
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const client = createClient();

  console.log(`Bucket:  ${BUCKET}`);
  console.log(`Prefix:  ${PREFIX}`);
  console.log(`Target:  ${TARGET_POINTS.toLocaleString()} points`);
  console.log(`Force:   ${FORCE}\n`);

  console.log("Listing full-resolution SPZ files...\n");
  const files = await listFullResSpzFiles(client);
  console.log(`Found ${files.length} files\n`);

  let processed = 0;
  let skipped = 0;
  let failed = 0;

  for (let idx = 0; idx < files.length; idx++) {
    const key = files[idx];
    const outputKey = key.replace(".spz", "_100k.spz");
    const label = `[${idx + 1}/${files.length}]`;

    console.log(`${label} ${key}`);

    // Skip if already exists
    if (!FORCE && (await objectExists(client, outputKey))) {
      console.log(`  skip  Already exists: ${outputKey}\n`);
      skipped++;
      continue;
    }

    try {
      // Download
      console.log("  down  Downloading...");
      const compressed = await downloadFile(client, key);
      const sizeMB = (compressed.length / 1024 / 1024).toFixed(1);
      console.log(`        ${sizeMB} MB`);

      // Decimate
      console.log(
        `  deci  Decimating to ${TARGET_POINTS.toLocaleString()} points...`,
      );
      const result = await decimateSpz(compressed, { targetPoints: TARGET_POINTS });
      const outMB = (result.data.length / 1024 / 1024).toFixed(2);
      console.log(
        `        ${result.originalPoints.toLocaleString()} -> ${result.outputPoints.toLocaleString()} points`,
      );
      console.log(`        SH degree ${result.shDegree}`);
      console.log(`        ${outMB} MB output`);

      // Upload
      console.log(`  up    Uploading ${outputKey}...`);
      await uploadFile(client, outputKey, result.data);
      console.log("  done\n");
      processed++;
    } catch (err) {
      console.error(`  FAIL  ${err}\n`);
      failed++;
    }
  }

  console.log("=".repeat(60));
  console.log(
    `Complete: ${processed} processed, ${skipped} skipped, ${failed} failed`,
  );

  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
