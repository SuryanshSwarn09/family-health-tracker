import fs from 'node:fs';
import path from 'node:path';

const sqlitePath = path.resolve('apps/api/prisma/schema.prisma');
const pgPath = path.resolve('apps/api/prisma/schema.postgres.prisma');

const sqlite = fs.readFileSync(sqlitePath, 'utf8').replace(/\r\n/g, '\n');
const pg = fs.readFileSync(pgPath, 'utf8').replace(/\r\n/g, '\n');

const normalizedSqlite = sqlite.replace('provider = "sqlite"', 'provider = "__DB__"');
const normalizedPg = pg.replace('provider = "postgresql"', 'provider = "__DB__"');

if (normalizedSqlite !== normalizedPg) {
  console.error('Schema parity check FAILED: schema.prisma and schema.postgres.prisma differ beyond datasource provider.');
  process.exit(1);
}

console.log('Schema parity check PASSED: SQLite and PostgreSQL Prisma schemas match identically.');
