// Run only in a fresh, disposable PostgreSQL container. No application credentials or HTTP calls.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { PrismaClient } from '@prisma/client';
import { CoursesService } from '../dist/courses/courses.service.js';
import { CourseListCache } from '../dist/common/cache/course-list-cache.service.js';

const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
const password = randomUUID();
const container = docker('run', '-d', '--rm', '-p', '127.0.0.1::5432',
  '-e', 'POSTGRES_PASSWORD=' + password, 'postgres:16-alpine');
let db;
try {
  const port = docker('port', container, '5432/tcp').match(/^127\.0\.0\.1:(\d+)$/)[1];
  const url = 'postgresql://postgres:' + password + '@127.0.0.1:' + port + '/postgres';
  for (let i = 0; ; i++) {
    try {
      docker('exec', container, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres');
      break;
    } catch (e) {
      if (i >= 60) throw e;
      await sleep(500);
    }
  }
  execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'db', 'push', '--skip-generate'],
    { env: { ...process.env, DATABASE_URL: url } });
  db = new PrismaClient({ datasourceUrl: url });
  const cache = new CourseListCache();
  const service = new CoursesService(db, cache);
  await db.$executeRaw`INSERT INTO "User" (id, email, nickname, "passwordHash", "updatedAt")
    SELECT 'u'||n, n||'@example.invalid', 'tester', 'unused', now() FROM generate_series(1,1000) n`;
  await db.$executeRaw`INSERT INTO "Course" (id, title, area, theme, distance, "creatorId", "updatedAt")
    SELECT 'c'||n, 'test', 'area', 'theme', '1km', CASE WHEN n%2=0 THEN 'u1' END, now()
    FROM generate_series(1,100) n`;
  await db.$executeRaw`INSERT INTO "CourseSpot" (id, "courseId", name, "order")
    SELECT id||'-'||n, id, 'spot', n FROM "Course" CROSS JOIN generate_series(1,3) n`;

  for (const viewers of [10, 100, 1000]) {
    // Include a legacy creator view and seed courses with no owner.
    await db.$executeRaw`INSERT INTO "CourseView" ("courseId","userId")
      SELECT id, 'u'||n FROM "Course" CROSS JOIN generate_series(1,${viewers}::int) n
      ON CONFLICT DO NOTHING`;
    await db.$executeRaw`ANALYZE "CourseView"`;
    const samples = [];
    for (let i = -3; i < 20; i++) {
      cache.invalidate();
      const start = performance.now();
      const courses = await service.findAll();
      const elapsed = performance.now() - start;
      assert.equal(courses.length, 100);
      for (const course of courses) {
        const owned = Number(course.id.slice(1)) % 2 === 0;
        assert.equal(course.viewerCount, viewers - Number(owned));
      }
      assert.equal(courses[0].viewerCount, viewers);
      if (i >= 0) samples.push(elapsed);
    }
    samples.sort((a, b) => a - b);
    console.log('courses=100 views=%d n=20 p50=%sms p95=%sms',
      viewers * 100, samples[9].toFixed(2), samples[18].toFixed(2));
  }
} finally {
  try { await db?.$disconnect(); } finally { docker('stop', '-t', '2', container); }
}
