import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import fs from 'node:fs';

const serviceAccountPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
if (!serviceAccountPath || !fs.existsSync(serviceAccountPath)) {
  console.error('Définis GOOGLE_APPLICATION_CREDENTIALS vers ton JSON de compte de service.');
  process.exit(1);
}

const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, 'utf8'));
initializeApp({ credential: cert(serviceAccount) });

const auth = getAuth();
const applyChanges = process.argv.includes('--apply');

// Adapte cette liste avec les comptes réels (uid ou email) et leurs rôles
const FAMILY_ROLES = [
  { email: 'amadoucoumbaka@gmail.com', role: 'admin' },
];

async function migrateRoles() {
  for (const entry of FAMILY_ROLES) {
    const user = entry.uid
      ? await auth.getUser(entry.uid)
      : await auth.getUserByEmail(entry.email);

    const currentClaims = user.customClaims || {};
    const nextClaims = { ...currentClaims, role: entry.role, kaFarmMember: true };

    console.log(
      `${applyChanges ? '[APPLY]' : '[DRY-RUN]'} ${user.email} (${user.uid}) -> role=${entry.role}`
    );

    if (applyChanges) {
      await auth.setCustomUserClaims(user.uid, nextClaims);
    }
  }
}

migrateRoles().catch((err) => {
  console.error('Erreur de migration :', err);
  process.exit(1);
});
