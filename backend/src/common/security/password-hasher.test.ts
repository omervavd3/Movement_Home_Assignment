import { createBcryptHasher } from './password-hasher';

// Low cost factor keeps the test fast; production uses BCRYPT_ROUNDS.
const hasher = createBcryptHasher(4);

describe('bcrypt password hasher', () => {
  it('produces a bcrypt hash, not the plain password', async () => {
    const hash = await hasher.hash('BookIt123!');

    expect(hash).not.toContain('BookIt123!');
    expect(hash).toMatch(/^\$2[aby]\$04\$/);
  });

  it('salts every hash, so the same password hashes differently', async () => {
    const [a, b] = await Promise.all([hasher.hash('same'), hasher.hash('same')]);

    expect(a).not.toBe(b);
  });

  it('verifies the right password and rejects a wrong one', async () => {
    const hash = await hasher.hash('BookIt123!');

    await expect(hasher.verify('BookIt123!', hash)).resolves.toBe(true);
    await expect(hasher.verify('wrong-password', hash)).resolves.toBe(false);
  });
});
