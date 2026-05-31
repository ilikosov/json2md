/**
 * @ilikosov/json2md — test suite
 * Run: node --input-type=module < tests.js
 */

import { serialize, deserialize, validate } from './index.js';

// ─── Test runner ─────────────────────────────────────────────────────────────

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  ✅ ${name}`);
    passed++;
  } catch (err) {
    console.log(`  ❌ ${name}`);
    console.log(`     ${err.message}`);
    failed++;
  }
}

function assertEqual(actual, expected, message) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) throw new Error(
    (message ? message + '\n     ' : '') + `actual: ${a}\n     expected: ${b}`
  );
}

function assertContains(str, substring) {
  if (!str.includes(substring))
    throw new Error(`Expected string to contain: "${substring}"\nGot: "${str}"`);
}

function assertTrue(value, message) {
  if (!value) throw new Error(message ?? `Expected true, got ${value}`);
}

// ─── Schemas ─────────────────────────────────────────────────────────────────

const taskSchema = {
  type: 'object',
  heading: { level: 3, template: '{id} | {title}' },
  properties: {
    id:          { type: 'string',        meta: false, readonly: true },
    title:       { type: 'string',        meta: false, readonly: true },
    status:      { type: 'string',        meta: true  },
    priority:    { type: 'string',        meta: true  },
    created:     { type: 'date',          meta: true  },
    started:     { type: 'date',          meta: true,  optional: true },
    finished:    { type: 'date',          meta: true,  optional: true },
    tags:        { type: 'array<string>', meta: true,  prefix: '#', label: 'Tags' },
    description: { type: 'text',          meta: false, optional: true },
    subtasks:    { type: 'checklist',     meta: false, optional: true },
    notes:       { type: 'text',          meta: false, optional: true, heading: 'Notes' },
  },
};

const configSchema = {
  type: 'document',
  title: 'Task Manager Config',
  properties: {
    statuses:   { type: 'array<object>', section: 'Statuses',   columns: ['id', 'label', 'emoji'] },
    priorities: { type: 'array<object>', section: 'Priorities', columns: ['id', 'label', 'emoji'] },
    tags:       { type: 'array<object>', section: 'Tags',       columns: ['id', 'description']    },
  },
};

const defaultConfig = {
  statuses: [
    { id: 'backlog',     label: 'Backlog',     emoji: '📝' },
    { id: 'in-progress', label: 'In Progress', emoji: '🚀' },
    { id: 'review',      label: 'Review',      emoji: '👀' },
    { id: 'done',        label: 'Done',        emoji: '✅' },
  ],
  priorities: [
    { id: 'critical', label: 'Critical', emoji: '🔴' },
    { id: 'high',     label: 'High',     emoji: '🟠' },
    { id: 'medium',   label: 'Medium',   emoji: '🟡' },
    { id: 'low',      label: 'Low',      emoji: '🟢' },
  ],
  tags: [
    { id: 'backend',  description: 'Серверная логика и API'         },
    { id: 'frontend', description: 'UI и клиентский код'            },
    { id: 'database', description: 'Схема, миграции, запросы'       },
    { id: 'devops',   description: 'CI/CD, деплой, инфраструктура'  },
    { id: 'security', description: 'Аутентификация, авторизация'    },
    { id: 'bug',      description: 'Исправление ошибок'             },
    { id: 'refactor', description: 'Улучшение кода без новой логики'},
    { id: 'docs',     description: 'Документация'                   },
  ],
};

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const taskData = {
  id: 'TASK-007',
  title: 'Реализовать JWT-аутентификацию',
  status: 'in-progress',
  priority: 'high',
  created: '2026-06-01',
  started: '2026-06-01',
  tags: ['backend', 'security'],
  description: 'Добавить JWT-токены для API. Refresh-токен хранить в httpOnly cookie.',
  subtasks: [
    { done: true,  text: 'Настроить библиотеку jose' },
    { done: false, text: 'POST /auth/login' },
    { done: false, text: 'Middleware верификации' },
    { done: false, text: 'Тесты' },
  ],
  notes: 'Решено использовать jose вместо jsonwebtoken.',
};

const taskMarkdown = `### TASK-007 | Реализовать JWT-аутентификацию
**Status**: in-progress
**Priority**: high
**Created**: 2026-06-01
**Started**: 2026-06-01
**Tags**: #backend #security

Добавить JWT-токены для API. Refresh-токен хранить в httpOnly cookie.

- [x] Настроить библиотеку jose
- [ ] POST /auth/login
- [ ] Middleware верификации
- [ ] Тесты

**Notes**:
Решено использовать jose вместо jsonwebtoken.

---`;

// ─── Serialize: Task ─────────────────────────────────────────────────────────

console.log('\n📝 Serialize: Task\n');

test('heading is rendered at correct level', () => {
  const md = serialize(taskData, taskSchema);
  assertContains(md, '### TASK-007 | Реализовать JWT-аутентификацию');
});
test('meta string fields are rendered', () => {
  const md = serialize(taskData, taskSchema);
  assertContains(md, '**Status**: in-progress');
  assertContains(md, '**Priority**: high');
});
test('meta date fields are rendered', () => {
  const md = serialize(taskData, taskSchema);
  assertContains(md, '**Created**: 2026-06-01');
  assertContains(md, '**Started**: 2026-06-01');
});
test('array<string> with prefix is rendered', () => {
  assertContains(serialize(taskData, taskSchema), '**Tags**: #backend #security');
});
test('optional date absent when not provided', () => {
  const md = serialize({ ...taskData, finished: undefined }, taskSchema);
  assertTrue(!md.includes('**Finished**'), 'Finished should not appear');
});
test('description text is rendered', () => {
  assertContains(serialize(taskData, taskSchema), 'Добавить JWT-токены для API.');
});
test('checklist is rendered with correct marks', () => {
  const md = serialize(taskData, taskSchema);
  assertContains(md, '- [x] Настроить библиотеку jose');
  assertContains(md, '- [ ] POST /auth/login');
});
test('notes block is rendered with heading', () => {
  const md = serialize(taskData, taskSchema);
  assertContains(md, '**Notes**:');
  assertContains(md, 'Решено использовать jose вместо jsonwebtoken.');
});
test('task ends with --- separator', () => {
  assertTrue(serialize(taskData, taskSchema).trimEnd().endsWith('---'));
});
test('optional notes absent when not provided', () => {
  const md = serialize({ ...taskData, notes: undefined }, taskSchema);
  assertTrue(!md.includes('**Notes**:'));
});

// ─── Deserialize: Task ───────────────────────────────────────────────────────

console.log('\n🔍 Deserialize: Task\n');

test('id is extracted from heading', () => assertEqual(deserialize(taskMarkdown, taskSchema).id, 'TASK-007'));
test('title is extracted from heading', () => assertEqual(deserialize(taskMarkdown, taskSchema).title, 'Реализовать JWT-аутентификацию'));
test('string meta fields are parsed', () => {
  const obj = deserialize(taskMarkdown, taskSchema);
  assertEqual(obj.status, 'in-progress');
  assertEqual(obj.priority, 'high');
});
test('date meta fields are parsed', () => {
  const obj = deserialize(taskMarkdown, taskSchema);
  assertEqual(obj.created, '2026-06-01');
  assertEqual(obj.started, '2026-06-01');
});
test('array<string> with prefix is parsed', () => {
  assertEqual(deserialize(taskMarkdown, taskSchema).tags, ['backend', 'security']);
});
test('description is parsed', () => {
  assertContains(deserialize(taskMarkdown, taskSchema).description, 'Добавить JWT-токены для API.');
});
test('checklist is parsed with correct done flags', () => {
  const { subtasks } = deserialize(taskMarkdown, taskSchema);
  assertEqual(subtasks[0], { done: true,  text: 'Настроить библиотеку jose' });
  assertEqual(subtasks[1], { done: false, text: 'POST /auth/login' });
  assertEqual(subtasks.length, 4);
});
test('notes block is parsed', () => {
  assertContains(deserialize(taskMarkdown, taskSchema).notes, 'Решено использовать jose вместо jsonwebtoken.');
});

// ─── Round-trip: Task ────────────────────────────────────────────────────────

console.log('\n🔄 Round-trip: Task\n');

test('serialize → deserialize preserves all fields', () => {
  const obj = deserialize(serialize(taskData, taskSchema), taskSchema);
  assertEqual(obj.id,       taskData.id);
  assertEqual(obj.title,    taskData.title);
  assertEqual(obj.status,   taskData.status);
  assertEqual(obj.priority, taskData.priority);
  assertEqual(obj.created,  taskData.created);
  assertEqual(obj.tags,     taskData.tags);
  assertEqual(obj.subtasks, taskData.subtasks);
});
test('deserialize → serialize produces stable output', () => {
  const md1 = serialize(deserialize(taskMarkdown, taskSchema), taskSchema);
  const md2 = serialize(deserialize(md1, taskSchema), taskSchema);
  assertEqual(md1, md2, 'Second serialization should match first');
});

// ─── Config (document + tables) ──────────────────────────────────────────────

console.log('\n📋 Serialize + Deserialize: Config\n');

test('document title is rendered', () => assertContains(serialize(defaultConfig, configSchema), '# Task Manager Config'));
test('section headings are rendered', () => {
  const md = serialize(defaultConfig, configSchema);
  assertContains(md, '## Statuses');
  assertContains(md, '## Priorities');
  assertContains(md, '## Tags');
});
test('table rows are rendered', () => {
  const md = serialize(defaultConfig, configSchema);
  assertContains(md, '| backlog | Backlog | 📝 |');
  assertContains(md, '| critical | Critical | 🔴 |');
});
test('statuses array is parsed', () => {
  const obj = deserialize(serialize(defaultConfig, configSchema), configSchema);
  assertEqual(obj.statuses[0], { id: 'backlog', label: 'Backlog', emoji: '📝' });
  assertEqual(obj.statuses.length, 4);
});
test('priorities array is parsed', () => {
  const obj = deserialize(serialize(defaultConfig, configSchema), configSchema);
  assertEqual(obj.priorities[0], { id: 'critical', label: 'Critical', emoji: '🔴' });
});
test('tags array is parsed', () => {
  const obj = deserialize(serialize(defaultConfig, configSchema), configSchema);
  assertEqual(obj.tags[0], { id: 'backend', description: 'Серверная логика и API' });
});
test('config round-trip preserves all data', () => {
  const obj = deserialize(serialize(defaultConfig, configSchema), configSchema);
  assertEqual(obj.statuses,   defaultConfig.statuses);
  assertEqual(obj.priorities, defaultConfig.priorities);
  assertEqual(obj.tags,       defaultConfig.tags);
});

// ─── Validate ────────────────────────────────────────────────────────────────

console.log('\n✔️  Validate\n');

test('valid task markdown passes', () => {
  const { valid, errors } = validate(taskMarkdown, taskSchema);
  assertEqual(valid, true);
  assertEqual(errors, []);
});
test('missing required field fails', () => {
  const broken = taskMarkdown.replace('**Status**: in-progress\n', '');
  const { valid, errors } = validate(broken, taskSchema);
  assertEqual(valid, false);
  assertTrue(errors.some(e => e.includes('Status')));
});
test('missing heading fails', () => {
  const broken = taskMarkdown.replace('### TASK-007 | Реализовать JWT-аутентификацию\n', '');
  const { valid, errors } = validate(broken, taskSchema);
  assertEqual(valid, false);
  assertTrue(errors.some(e => e.includes('heading')));
});

// ─── Edge Cases ───────────────────────────────────────────────────────────────

console.log('\n⚠️  Edge Cases\n');

test('empty tags array round-trips correctly', () => {
  const obj = deserialize(serialize({ ...taskData, tags: [] }, taskSchema), taskSchema);
  assertEqual(obj.tags, []);
});
test('empty subtasks array round-trips correctly', () => {
  const obj = deserialize(serialize({ ...taskData, subtasks: [] }, taskSchema), taskSchema);
  assertEqual(obj.subtasks, []);
});
test('all subtasks done round-trips correctly', () => {
  const data = { ...taskData, subtasks: taskData.subtasks.map(s => ({ ...s, done: true })) };
  const obj  = deserialize(serialize(data, taskSchema), taskSchema);
  assertTrue(obj.subtasks.every(s => s.done));
});
test('title with special characters round-trips', () => {
  const data = { ...taskData, title: 'Configure CI/CD pipeline (v2.0)' };
  assertEqual(deserialize(serialize(data, taskSchema), taskSchema).title, data.title);
});

// ─── Summary ─────────────────────────────────────────────────────────────────

console.log(`\n${'─'.repeat(50)}`);
console.log(`Total: ${passed + failed}  ✅ ${passed} passed  ❌ ${failed} failed`);
console.log('─'.repeat(50));

if (failed > 0) process.exit(1);
