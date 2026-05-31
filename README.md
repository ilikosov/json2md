# @ilikosov/json2md

Bidirectional **JSON ↔ Markdown** serialization driven by JSON Schema — no dependencies, no build step.

Define a schema once, then use `serialize` and `deserialize` to move seamlessly between structured JSON objects and human-readable, Git-friendly Markdown files.

Designed for task-management systems where Markdown files live in the repository alongside code and are read by both humans and AI agents.

---

## Installation

```bash
npm install @ilikosov/json2md
```

Configure your `.npmrc` to point to GitHub Packages:

```
@ilikosov:registry=https://npm.pkg.github.com
```

---

## Quick Start

```js
import { serialize, deserialize, validate } from '@ilikosov/json2md';

const schema = {
  type: 'object',
  heading: { level: 3, template: '{id} | {title}' },
  properties: {
    id:       { type: 'string',        meta: false, readonly: true },
    title:    { type: 'string',        meta: false, readonly: true },
    status:   { type: 'string',        meta: true },
    priority: { type: 'string',        meta: true },
    created:  { type: 'date',          meta: true },
    tags:     { type: 'array<string>', meta: true, prefix: '#', label: 'Tags' },
    body:     { type: 'text',          meta: false },
    tasks:    { type: 'checklist',     meta: false, optional: true },
    notes:    { type: 'text',          meta: false, optional: true, heading: 'Notes' },
  },
};

const data = {
  id: 'TASK-001',
  title: 'Set up CI pipeline',
  status: 'in-progress',
  priority: 'high',
  created: '2026-06-01',
  tags: ['devops', 'infra'],
  body: 'GitHub Actions: lint → test → build → deploy.',
  tasks: [
    { done: true,  text: 'Lint and test on push' },
    { done: false, text: 'Deploy to staging on merge' },
  ],
  notes: 'Using reusable workflows to share steps across repos.',
};

// JSON → Markdown
const markdown = serialize(data, schema);

// Markdown → JSON
const parsed = deserialize(markdown, schema);

// Validate Markdown against schema
const { valid, errors } = validate(markdown, schema);
```

**Output Markdown:**

```markdown
### TASK-001 | Set up CI pipeline
**Status**: in-progress
**Priority**: high
**Created**: 2026-06-01
**Tags**: #devops #infra

GitHub Actions: lint → test → build → deploy.

- [x] Lint and test on push
- [ ] Deploy to staging on merge

**Notes**:
Using reusable workflows to share steps across repos.

---
```

---

## API

### `serialize(data, schema): string`

Converts a JSON object into a Markdown string according to the provided schema. The output is stable — serializing the same data twice always produces identical output.

### `deserialize(markdown, schema): object`

Parses a Markdown string into a JSON object. Fields absent from the Markdown are assigned type-appropriate defaults (`[]` for arrays, `''` for strings).

### `validate(markdown, schema): { valid: boolean, errors: string[] }`

Checks that a Markdown string contains all required fields defined in the schema. Returns a `valid` flag and a list of human-readable error messages.

---

## Schema Reference

### Object schema

Used for individual records (tasks, entries, etc.).

```js
{
  type: 'object',
  heading: { level: 3, template: '{id} | {title}' },  // optional
  properties: { /* field definitions */ }
}
```

### Document schema

Used for configuration files containing multiple named sections.

```js
{
  type: 'document',
  title: 'My Config',
  properties: {
    statuses: {
      type: 'array<object>',
      section: 'Statuses',
      columns: ['id', 'label', 'emoji'],
    },
  },
}
```

### Field types

| Type | Markdown representation | Example |
|---|---|---|
| `string` | `**Key**: value` | `**Status**: done` |
| `date` | `**Key**: YYYY-MM-DD` | `**Created**: 2026-06-01` |
| `array<string>` | `**Key**: #a #b` | `**Tags**: #bug #backend` |
| `text` | paragraph block | free prose |
| `checklist` | `- [ ]` / `- [x]` list | subtasks |
| `array<object>` | GFM table | config sections |

### Field options

| Option | Type | Description |
|---|---|---|
| `meta` | boolean | Render as `**Key**: value` inline block |
| `readonly` | boolean | Parsed from heading only; never written as a meta field |
| `optional` | boolean | Skip field when value is empty |
| `prefix` | string | Prefix for `array<string>` items (e.g. `'#'`) |
| `label` | string | Override display name (default: capitalized key) |
| `heading` | string | Wrap a `text` field under a named heading |

---

## Document example (config file)

```js
import { serialize, deserialize } from '@ilikosov/json2md';

const configSchema = {
  type: 'document',
  title: 'Task Manager Config',
  properties: {
    statuses: {
      type: 'array<object>',
      section: 'Statuses',
      columns: ['id', 'label', 'emoji'],
    },
    tags: {
      type: 'array<object>',
      section: 'Tags',
      columns: ['id', 'description'],
    },
  },
};

const config = {
  statuses: [
    { id: 'backlog',     label: 'Backlog',     emoji: '📝' },
    { id: 'in-progress', label: 'In Progress', emoji: '🚀' },
    { id: 'done',        label: 'Done',        emoji: '✅' },
  ],
  tags: [
    { id: 'backend',  description: 'Server logic and API' },
    { id: 'frontend', description: 'UI and client code'   },
  ],
};

const markdown = serialize(config, configSchema);
const parsed   = deserialize(markdown, configSchema);
```

---

## License

MIT
