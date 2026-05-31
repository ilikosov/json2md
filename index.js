/**
 * md-schema — Markdown ↔ JSON Schema serialization library
 *
 * Supported field types:
 *   string        → **Key**: value
 *   date          → **Key**: YYYY-MM-DD
 *   array<string> → **Key**: #val1 #val2   (prefix configurable)
 *   text          → plain paragraph block
 *   checklist     → - [ ] / - [x] list
 *   array<object> → GFM table
 *   section       → ## Heading (document-level grouping)
 */

// ─── Helpers ────────────────────────────────────────────────────────────────

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function resolveTemplate(template, data) {
  return template.replace(/\{(\w+)\}/g, (_, key) => data[key] ?? '');
}

function parseTemplate(template, value) {
  const keys = [];
  const regexStr = escapeRegex(template).replace(/\\\{(\w+)\\\}/g, (_, key) => {
    keys.push(key);
    return '(.+?)';
  });
  const match = value.match(new RegExp('^' + regexStr + '$'));
  if (!match) return null;
  const result = {};
  keys.forEach((key, i) => { result[key] = match[i + 1].trim(); });
  return result;
}

function capitalize(str) {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function defaultForType(type) {
  if (type === 'array<string>' || type === 'array<object>' || type === 'checklist') return [];
  return '';
}

// ─── Type serializers ────────────────────────────────────────────────────────

const serializers = {
  string: (value) => String(value ?? ''),

  date: (value) => value ?? '',

  'array<string>': (value, fieldSchema) => {
    if (!Array.isArray(value) || value.length === 0) return '';
    const prefix = fieldSchema.prefix ?? '';
    return value.map(v => prefix + v).join(' ');
  },

  text: (value) => String(value ?? ''),

  checklist: (value) => {
    if (!Array.isArray(value) || value.length === 0) return '';
    return value.map(item => '- [' + (item.done ? 'x' : ' ') + '] ' + item.text).join('\n');
  },

  'array<object>': (value, fieldSchema) => {
    if (!Array.isArray(value) || value.length === 0) return '';
    const cols = fieldSchema.columns;
    const header  = '| ' + cols.join(' | ') + ' |';
    const divider = '| ' + cols.map(() => '---').join(' | ') + ' |';
    const rows = value.map(row =>
      '| ' + cols.map(col => row[col] ?? '').join(' | ') + ' |'
    );
    return [header, divider, ...rows].join('\n');
  },
};

// ─── Type deserializers ──────────────────────────────────────────────────────

const deserializers = {
  string: (raw) => raw.trim(),

  date: (raw) => raw.trim(),

  'array<string>': (raw, fieldSchema) => {
    if (!raw.trim()) return [];
    const prefix = fieldSchema.prefix ?? '';
    return raw.trim().split(/\s+/)
      .filter(Boolean)
      .map(v => prefix ? v.replace(new RegExp('^' + escapeRegex(prefix)), '') : v);
  },

  text: (raw) => raw.trim(),

  checklist: (raw) => {
    return raw.split('\n')
      .map(line => line.match(/^- \[(x| )\] (.+)$/))
      .filter(Boolean)
      .map(match => ({ done: match[1] === 'x', text: match[2].trim() }));
  },

  'array<object>': (raw, fieldSchema) => {
    const lines = raw.trim().split('\n').filter(line => line.trim());
    if (lines.length < 3) return [];
    const cols = fieldSchema.columns;
    return lines.slice(2).map(line => {
      const cells = line.split('|').map(c => c.trim()).filter(Boolean);
      const obj = {};
      cols.forEach((col, i) => { obj[col] = cells[i] ?? ''; });
      return obj;
    });
  },
};

// ─── Serialize ───────────────────────────────────────────────────────────────

function serialize(data, schema) {
  if (schema.type === 'document') return serializeDocument(data, schema);
  return serializeObject(data, schema);
}

function serializeObject(data, schema) {
  const lines = [];
  const props = schema.properties;

  // Heading
  if (schema.heading) {
    const prefix = '#'.repeat(schema.heading.level);
    lines.push(prefix + ' ' + resolveTemplate(schema.heading.template, data));
  }

  // Meta fields
  for (const [key, fieldSchema] of Object.entries(props)) {
    if (!fieldSchema.meta || fieldSchema.readonly) continue;
    const value = data[key];
    if (fieldSchema.optional) {
      if (value === undefined || value === null) continue;
      if (Array.isArray(value) && value.length === 0) continue;
      if (value === '') continue;
    }
    const label      = fieldSchema.label ?? capitalize(key);
    const serialized = (serializers[fieldSchema.type] ?? serializers.string)(value, fieldSchema);
    if (serialized === '') continue;
    lines.push('**' + label + '**: ' + serialized);
  }

  // Body fields
  for (const [key, fieldSchema] of Object.entries(props)) {
    if (fieldSchema.meta || fieldSchema.readonly || key === 'title' || key === 'id') continue;
    const value = data[key];
    if (fieldSchema.optional) {
      if (value === undefined || value === null) continue;
      if (Array.isArray(value) && value.length === 0) continue;
      if (value === '') continue;
    }
    const serialized = (serializers[fieldSchema.type] ?? serializers.string)(value, fieldSchema);
    if (serialized === '' && fieldSchema.optional) continue;

    lines.push('');
    if (fieldSchema.heading) lines.push('**' + fieldSchema.heading + '**:');
    lines.push(serialized);
  }

  lines.push('');
  lines.push('---');
  return lines.join('\n');
}

function serializeDocument(data, schema) {
  const sections = ['# ' + (schema.title ?? 'Config'), ''];

  for (const [key, fieldSchema] of Object.entries(schema.properties)) {
    const value        = data[key];
    const sectionTitle = fieldSchema.section ?? capitalize(key);
    sections.push('## ' + sectionTitle);
    sections.push('');
    sections.push((serializers[fieldSchema.type] ?? serializers.string)(value, fieldSchema));
    sections.push('');
  }

  return sections.join('\n');
}

// ─── Deserialize ─────────────────────────────────────────────────────────────

function deserialize(markdown, schema) {
  if (schema.type === 'document') return deserializeDocument(markdown, schema);
  return deserializeObject(markdown, schema);
}

function deserializeObject(markdown, schema) {
  const result = {};
  const props  = schema.properties;
  const lines  = markdown.split('\n');

  // Parse heading → extract readonly fields (id, title)
  if (schema.heading) {
    const level       = schema.heading.level;
    const headingLine = lines.find(l => l.startsWith('#'.repeat(level) + ' '));
    if (headingLine) {
      const headingText = headingLine.replace(/^#+\s+/, '');
      const parsed = parseTemplate(schema.heading.template, headingText);
      if (parsed) Object.assign(result, parsed);
    }
  }

  // Parse meta fields
  for (const [key, fieldSchema] of Object.entries(props)) {
    if (!fieldSchema.meta || fieldSchema.readonly) continue;
    const label     = fieldSchema.label ?? capitalize(key);
    const metaRegex = new RegExp('^\\*\\*' + escapeRegex(label) + '\\*\\*:\\s*(.*)$', 'm');
    const match     = markdown.match(metaRegex);
    if (match) {
      result[key] = (deserializers[fieldSchema.type] ?? deserializers.string)(match[1], fieldSchema);
    } else {
      // Field absent: use type-appropriate default
      result[key] = defaultForType(fieldSchema.type);
    }
  }

  // Parse body fields
  for (const [key, fieldSchema] of Object.entries(props)) {
    if (fieldSchema.meta || fieldSchema.readonly || key === 'title' || key === 'id') continue;

    if (fieldSchema.type === 'checklist') {
      const block = extractChecklistBlock(markdown);
      result[key] = block ? deserializers.checklist(block) : [];
      continue;
    }

    if (fieldSchema.type === 'text') {
      if (fieldSchema.heading) {
        const blockRegex = new RegExp(
          '\\*\\*' + escapeRegex(fieldSchema.heading) + '\\*\\*:[\\s\\S]*?\\n([\\s\\S]*?)(?=\\n\\*\\*[^*]|\\n---|$)'
        );
        const match = markdown.match(blockRegex);
        result[key] = match ? match[1].trim() : '';
      } else {
        result[key] = extractDescriptionBlock(markdown);
      }
    }
  }

  return result;
}

function extractDescriptionBlock(markdown) {
  const lines      = markdown.split('\n');
  const collecting = [];
  let pastMeta     = false;

  for (const line of lines) {
    if (/^#{1,6} /.test(line)) continue;

    if (!pastMeta) {
      if (/^\*\*[^*]+\*\*:/.test(line)) continue;
      if (line.trim() === '') continue;
      pastMeta = true;
    }

    if (/^- \[[ x]\]/.test(line)) break;
    if (/^\*\*[^*]+\*\*:/.test(line)) break;
    if (/^---/.test(line)) break;

    collecting.push(line);
  }

  while (collecting.length > 0 && collecting[collecting.length - 1].trim() === '') {
    collecting.pop();
  }

  return collecting.join('\n').trim();
}

function extractChecklistBlock(markdown) {
  const lines  = markdown.split('\n');
  const result = [];
  let started  = false;

  for (const line of lines) {
    if (/^- \[[ x]\]/.test(line)) {
      started = true;
      result.push(line);
    } else if (started && line.trim() !== '') {
      break;
    }
  }

  return result.length > 0 ? result.join('\n') : null;
}

function deserializeDocument(markdown, schema) {
  const result = {};

  for (const [key, fieldSchema] of Object.entries(schema.properties)) {
    const sectionTitle   = fieldSchema.section ?? capitalize(key);
    const sectionContent = extractSection(markdown, sectionTitle);
    if (sectionContent !== null) {
      result[key] = (deserializers[fieldSchema.type] ?? deserializers.string)(sectionContent, fieldSchema);
    } else {
      result[key] = defaultForType(fieldSchema.type);
    }
  }

  return result;
}

// ─── Validate ─────────────────────────────────────────────────────────────

function validate(markdown, schema) {
  const errors = [];
  const props  = schema.properties ?? {};

  for (const [key, fieldSchema] of Object.entries(props)) {
    if (fieldSchema.optional) continue;
    if (fieldSchema.meta && !fieldSchema.readonly) {
      const label     = fieldSchema.label ?? capitalize(key);
      const metaRegex = new RegExp('^\\*\\*' + escapeRegex(label) + '\\*\\*:', 'm');
      if (!metaRegex.test(markdown)) {
        errors.push('Missing required field: ' + label);
      }
    }
  }

  if (schema.heading) {
    const level        = schema.heading.level;
    const headingRegex = new RegExp('^' + '#'.repeat(level) + ' ', 'm');
    if (!headingRegex.test(markdown)) {
      errors.push('Missing heading level ' + level);
    }
  }

  return { valid: errors.length === 0, errors };
}

// ─── Utils ───────────────────────────────────────────────────────────────────

function extractSection(markdown, sectionTitle) {
  const escaped = escapeRegex(sectionTitle);
  const regex   = new RegExp('## ' + escaped + '\\s*\\n([\\s\\S]*?)(?=\\n## |\\s*$)');
  const match   = markdown.match(regex);
  return match ? match[1].trim() : null;
}

// ─── Exports ─────────────────────────────────────────────────────────────────

export { serialize, deserialize, validate };
