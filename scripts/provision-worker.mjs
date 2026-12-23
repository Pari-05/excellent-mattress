#!/usr/bin/env node
/**
 * Private locally-executed Firebase Admin SDK worker provisioning script.
 *
 * Usage (requires a local service account JSON path in GOOGLE_APPLICATION_CREDENTIALS):
 *   set GOOGLE_APPLICATION_CREDENTIALS=C:\path\to\serviceAccountKey.json
 *   set WORKER_TEMP_PASSWORD=YourTemporaryPassword
 *   node scripts/provision-worker.mjs --name "Pari Chudasama" --email "chudasamapari1109@gmail.com" --dept "dept-cutting"
 *
 * Never commit serviceAccountKey.json or passwords into version control.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

function parseArgs(argv) {
  const out = {};
  for (let i = 2; i < argv.length; i += 2) {
    const key = argv[i]?.replace(/^--/, '');
    const val = argv[i + 1];
    if (key && val) out[key] = val;
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv);
  const fullName = args.name;
  const email = args.email;
  const departmentId = args.dept || 'dept-cutting';
  const tempPassword = process.env.WORKER_TEMP_PASSWORD;
  const credPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;

  if (!fullName || !email) {
    console.error('Missing --name or --email.');
    process.exit(1);
  }
  if (!tempPassword || tempPassword.length < 8) {
    console.error('Set WORKER_TEMP_PASSWORD (>= 8 chars) in your environment.');
    process.exit(1);
  }
  if (!credPath || !fs.existsSync(credPath)) {
    console.error(
      'Missing GOOGLE_APPLICATION_CREDENTIALS pointing to your local Firebase serviceAccountKey.json.'
    );
    process.exit(1);
  }

  let admin;
  try {
    admin = require('firebase-admin');
  } catch {
    console.error('Install firebase-admin locally or run from a directory with firebase-admin.');
    process.exit(1);
  }

  const serviceAccount = JSON.parse(fs.readFileSync(credPath, 'utf8'));
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
  });

  const db = admin.firestore();
  const auth = admin.auth();

  let userRecord;
  try {
    userRecord = await auth.getUserByEmail(email);
    console.log(`Found existing Auth user: ${userRecord.uid}`);
  } catch {
    userRecord = await auth.createUser({
      email,
      displayName: fullName,
      password: tempPassword,
      disabled: false,
    });
    console.log(`Created Auth user: ${userRecord.uid}`);
  }

  await auth.setCustomUserClaims(userRecord.uid, { role: 'worker' });

  const deptSnap = await db.collection('departments').doc(departmentId).get();
  const departmentName = deptSnap.exists ? deptSnap.data().name : 'Cutting';
  const now = new Date().toISOString();

  await db.collection('users').doc(userRecord.uid).set(
    {
      uid: userRecord.uid,
      email,
      displayName: fullName,
      role: 'worker',
      departmentId,
      departmentName,
      permissions: [
        'view_assigned_orders',
        'update_production_status',
        'print_packing_slips',
        'view_work_history',
      ],
      active: true,
      isDemo: false,
      mustChangePassword: true,
      joinedAt: now,
      createdAt: now,
      updatedAt: now,
    },
    { merge: true }
  );

  console.log(
    `Provisioned worker ${fullName} (${email}) in department ${departmentName} (UID: ${userRecord.uid}).`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
