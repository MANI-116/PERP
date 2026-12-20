/**
 * Seed real accounts for the load test: sign up N users, sign each in, credit test USDC, and write their
 * session tokens to scripts/load/users.json (gitignored) for k6. Local use only.
 *   bun scripts/load/seed-users.ts [count=100] [credit=25000]     (API = $LOAD_API or http://localhost:3001)
 * Safe to re-run: existing loaduser-NNNN accounts are signed in again and topped up, not duplicated.
 */
const API = process.env.LOAD_API ?? 'http://localhost:3001';
if (!/localhost|127\.0\.0\.1/.test(API) && process.env.LOAD_ALLOW_REMOTE !== '1') {
  console.error(`Refusing to seed ${API}: not local. Set LOAD_ALLOW_REMOTE=1 if you really mean it.`);
  process.exit(1);
}
const COUNT = Number(process.argv[2] ?? 100);
const CREDIT = process.argv[3] ?? '25000';
const PASSWORD = 'loadtest-pass-1';

async function seedOne(i: number) {
  const username = `loaduser-${String(i).padStart(4, '0')}`;
  await fetch(`${API}/signup`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: `Load ${i}`, username, password: PASSWORD }),
  }); // 401 "username taken" on a re-run is fine
  const res = await fetch(`${API}/signin`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password: PASSWORD }),
  });
  if (!res.ok) throw new Error(`${username}: sign-in ${res.status}`);
  const cookie = (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
  const token = cookie.replace(/^Authorization=/, '');
  const ramp = await fetch(`${API}/onramp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ credit: CREDIT }),
  });
  if (!ramp.ok) throw new Error(`${username}: onramp ${ramp.status}`);
  return { username, token };
}

// Password hashing is CPU heavy, so a few at a time.
const users: { username: string; token: string }[] = [];
const WIDTH = 5;
for (let i = 1; i <= COUNT; i += WIDTH) {
  const batch = Array.from({ length: Math.min(WIDTH, COUNT - i + 1) }, (_, k) => seedOne(i + k));
  users.push(...(await Promise.all(batch)));
  if (i % 25 === 1) console.log(`seeded ${users.length}/${COUNT}`);
}
await Bun.write(`${import.meta.dir}/users.json`, JSON.stringify(users));
console.log(`done: ${users.length} users, ${CREDIT} USDC each, tokens in scripts/load/users.json (valid 1 day)`);
