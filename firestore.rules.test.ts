/**
 * Security Rule Verification Suite for VerveNote Dirty Dozen Payloads.
 * Evaluates structural invariants against firestore.rules and firebase-blueprint.json.
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';

const rules = fs.readFileSync('firestore.rules', 'utf8');
const blueprint = JSON.parse(fs.readFileSync('firebase-blueprint.json', 'utf8'));

// Verify global default-deny catch-all
assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);

// Verify all blueprint collections have explicit match blocks
for (const path of Object.keys(blueprint.firestore)) {
  const collectionName = path.split('/')[1];
  assert.ok(
    rules.includes(`match /${collectionName}/`),
    `Missing match block for collection ${collectionName}`
  );
}

// Verify Dirty Dozen protections
assert.ok(rules.includes('request.auth.token.email_verified == true'), 'Email verification gate required');
assert.ok(rules.includes('allow list: if false;'), 'Users collection must deny list');
assert.ok(rules.includes('existing().ownerId == request.auth.uid'), 'Transcript list/get must enforce ownerId');
assert.ok(rules.includes('data.keys().hasOnly('), 'Shadow field rejection required');
assert.ok(rules.includes('isValidId('), 'ID poisoning guard required');
assert.ok(rules.includes('incoming().createdAt == request.time'), 'Server timestamp integrity required on create');
assert.ok(rules.includes('incoming().updatedAt == request.time'), 'Server timestamp integrity required on update');
assert.ok(rules.includes('incoming().ownerId == existing().ownerId'), 'Owner immutability required on update');

console.log('All Dirty Dozen security rule assertions verified.');
