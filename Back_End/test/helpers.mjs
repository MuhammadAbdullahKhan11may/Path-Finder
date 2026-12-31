import 'dotenv/config';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';

/** The tests create and delete accounts, so they only ever run on a database set aside for them. */
export function testDatabaseUrl({ TEST_DATABASE_URL, DATABASE_URL: real } = process.env) {
  if (!TEST_DATABASE_URL) throw new Error('Set TEST_DATABASE_URL to a separate test database. The tests never use DATABASE_URL.');
  const place = (url) => {
    const { hostname, port, pathname } = new URL(url);
    return [hostname.replace(/^(127\.0\.0\.1|\[::1\])$/, 'localhost'), port || '5432', pathname].join('|').toLowerCase();
  };
  if (real && place(TEST_DATABASE_URL) === place(real)) {
    throw new Error('TEST_DATABASE_URL is the same database as DATABASE_URL. Use a separate one.');
  }
  return TEST_DATABASE_URL;
}

const DATABASE_URL = testDatabaseUrl();
export const JWT_SECRET = 'test-secret-'.repeat(4);
export const PASSWORD = 'correct-horse-9';

export const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_URL }) });

const listen = (server) =>
  new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));

async function freePort() {
  const server = createServer();
  const port = await listen(server);
  await new Promise((resolve) => server.close(resolve));
  return port;
}

/** Stands in for Google's HTTP API, so tests run the real SDK without a key. */
export async function startFakeGemini() {
  const fake = { requests: [], replies: [] };
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    fake.requests.push({ url: req.url, key: req.headers['x-goog-api-key'], body: JSON.parse(body || '{}') });
    const { status = 200, text = '' } = fake.replies.shift() ?? { status: 500 };
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify(
        status === 200
          ? {
              id: randomUUID(),
              object: 'interaction',
              status: 'completed',
              steps: [{ type: 'model_output', content: [{ type: 'text', text }] }],
            }
          : { error: { code: status, message: 'fake failure' } },
      ),
    );
  });
  fake.url = `http://127.0.0.1:${await listen(server)}`;
  fake.close = () => {
    server.closeAllConnections();
    server.close();
  };
  return fake;
}

/** Starts the built API on a free port. Accounts it creates are removed by close(). */
export async function startApi(env = {}, { expectHealth = 200 } = {}) {
  const port = await freePort();
  const child = spawn(process.execPath, ['dist/main.js'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { ...process.env, DATABASE_URL, JWT_SECRET, PORT: String(port), GEMINI_API_KEY: '', CORS_ORIGINS: 'null', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', (d) => (log += d));
  child.stderr.on('data', (d) => (log += d));

  const base = `http://127.0.0.1:${port}/api`;
  const emails = [];

  const call = async (method, path, { token, body, headers } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: {
        ...(body !== undefined && { 'content-type': 'application/json' }),
        ...(token && { authorization: `Bearer ${token}` }),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, headers: res.headers, text, json: text ? JSON.parse(text) : null };
  };

  const deadline = Date.now() + 40_000;
  for (;;) {
    if (child.exitCode !== null) throw new Error(`API exited early:\n${log}`);
    if (Date.now() > deadline) {
      child.kill();
      throw new Error(`API did not start:\n${log}`);
    }
    try {
      if ((await call('GET', '/health')).status === expectHealth) break;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 150));
  }

  return {
    base,
    call,
    log: () => log,
    newEmail() {
      const email = `test-${randomUUID()}@example.com`;
      emails.push(email);
      return email;
    },
    async newStudent() {
      const email = this.newEmail();
      const res = await call('POST', '/auth/register', { body: { fullName: 'Test Student', email, password: PASSWORD } });
      if (res.status !== 201) throw new Error(`register failed: ${res.text}`);
      return { email, token: res.json.data.token, id: res.json.data.user.id };
    },
    /** Only stops the server; close() also removes its accounts. */
    async stop() {
      const exited = child.exitCode === null && new Promise((resolve) => child.once('exit', resolve));
      child.kill();
      await exited;
    },
    async close() {
      await this.stop();
      await db.user.deleteMany({ where: { email: { in: emails } } });
      await db.$disconnect();
    },
  };
}

export const answers = {
  academicBackground: { level: 'Intermediate', stream: 'Pre-Engineering', marks: '82%' },
  interests: ['robotics', 'programming'],
  skills: ['mathematics'],
  careerGoals: 'Build useful software in Lahore',
};

export const recommendation = {
  profileAnalysis: { summary: 'Strong in mathematics with an interest in robotics.' },
  strengths: ['Mathematical reasoning'],
  skillGaps: ['Practical programming experience'],
  careerRecommendations: ['Software Engineer', 'Robotics Engineer', 'Data Analyst'].map((career) => ({
    career,
    reason: 'Fits the interest in robotics',
    requiredSkills: ['Programming'],
  })),
  degreeOptions: [{ degree: 'BS Computer Science', reason: 'Suits Pre-Engineering' }],
  roadmap: [{ duration: 'Month 1', goal: 'Learn programming', tasks: ['Write small programs'] }],
};
