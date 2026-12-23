import type { Node } from 'prosemirror-model';
import { schema } from '../schema';

export interface DocumentLimits {
  /** Levels of nodes, counting the root as 1. */
  readonly maxDepth: number;
  /** Nodes in the whole document, counting the root and text nodes. */
  readonly maxNodes: number;
  /** Length of all text together, in UTF-16 units (`string.length`). */
  readonly maxTextLength: number;
}

/** Well above real documents; they stop input made to exhaust the server. */
export const DEFAULT_LIMITS: DocumentLimits = {
  maxDepth: 64,
  maxNodes: 200_000,
  maxTextLength: 5_000_000,
};

export type ValidationErrorCode =
  | 'malformed'
  | 'unknown_type'
  | 'unknown_attribute'
  | 'invalid_content'
  | 'too_deep'
  | 'too_many_nodes'
  | 'too_much_text';

/** Safe to log: it never holds anything taken from the document. */
export interface ValidationError {
  readonly code: ValidationErrorCode;
  readonly message: string;
}

export type ValidationResult =
  | { readonly ok: true; readonly doc: Node }
  | { readonly ok: false; readonly error: ValidationError };

const messages: Record<ValidationErrorCode, string> = {
  malformed: 'The document is not in the expected format.',
  unknown_type: 'The document has a node or mark this version does not know.',
  unknown_attribute: 'The document has an attribute this version does not know.',
  invalid_content: 'The document has content in a place where it is not allowed.',
  too_deep: 'The document is nested too deeply.',
  too_many_nodes: 'The document has too many blocks.',
  too_much_text: 'The document has too much text.',
};

const nodeKeys = new Set(['type', 'attrs', 'content', 'marks']);
const textKeys = new Set(['type', 'attrs', 'text', 'marks']);
const markKeys = new Set(['type', 'attrs']);

/**
 * Checks untrusted JSON against the limits and the schema, and returns the
 * ProseMirror document. The version must be current: see `migrateDocument`.
 */
export function validateDocument(
  input: unknown,
  limits: DocumentLimits = DEFAULT_LIMITS,
): ValidationResult {
  const problem = checkStructure(input, limits);
  if (problem) return failure(problem);

  try {
    const doc = schema.nodeFromJSON(input);
    doc.check();
    return { ok: true, doc };
  } catch {
    // ProseMirror's messages quote the document's text, so they are dropped.
    return failure('invalid_content');
  }
}

function failure(code: ValidationErrorCode): ValidationResult {
  return { ok: false, error: { code, message: messages[code] } };
}

/**
 * Runs before ProseMirror reads the input, for two reasons: ProseMirror recurses,
 * so deep input could overflow the stack, and it silently drops attributes and
 * fields it doesn't know, which would lose data.
 */
function checkStructure(input: unknown, limits: DocumentLimits): ValidationErrorCode | null {
  if (!isRecord(input) || input['type'] !== schema.topNodeType.name) return 'malformed';

  const pending: { value: unknown; depth: number }[] = [{ value: input, depth: 1 }];
  let nodes = 1;
  let textLength = 0;

  for (let next = pending.pop(); next; next = pending.pop()) {
    const { value, depth } = next;
    if (depth > limits.maxDepth) return 'too_deep';
    if (!isRecord(value) || typeof value['type'] !== 'string') return 'malformed';

    const type = schema.nodes[value['type']];
    if (!type) return 'unknown_type';
    if (!hasOnlyKeys(value, type.isText ? textKeys : nodeKeys)) return 'malformed';

    const attrsProblem = checkAttrs(value['attrs'], type.spec.attrs);
    if (attrsProblem) return attrsProblem;
    const marksProblem = checkMarks(value['marks']);
    if (marksProblem) return marksProblem;

    if (type.isText) {
      const text = value['text'];
      if (typeof text !== 'string' || text === '') return 'malformed';
      textLength += text.length;
      if (textLength > limits.maxTextLength) return 'too_much_text';
    }

    const content = value['content'];
    if (content === undefined) continue;
    if (!Array.isArray(content)) return 'malformed';
    // Counted before the children are queued, so a huge list is never copied.
    nodes += content.length;
    if (nodes > limits.maxNodes) return 'too_many_nodes';
    for (const child of content) pending.push({ value: child, depth: depth + 1 });
  }
  return null;
}

function checkMarks(marks: unknown): ValidationErrorCode | null {
  if (marks === undefined) return null;
  if (!Array.isArray(marks)) return 'malformed';
  for (const mark of marks) {
    if (!isRecord(mark) || typeof mark['type'] !== 'string') return 'malformed';
    const type = schema.marks[mark['type']];
    if (!type) return 'unknown_type';
    if (!hasOnlyKeys(mark, markKeys)) return 'malformed';
    const problem = checkAttrs(mark['attrs'], type.spec.attrs);
    if (problem) return problem;
  }
  return null;
}

function checkAttrs(attrs: unknown, known: object = {}): ValidationErrorCode | null {
  if (attrs === undefined) return null;
  if (!isRecord(attrs)) return 'malformed';
  return Object.keys(attrs).every((name) => Object.hasOwn(known, name))
    ? null
    : 'unknown_attribute';
}

function hasOnlyKeys(value: Record<string, unknown>, keys: ReadonlySet<string>): boolean {
  return Object.keys(value).every((key) => keys.has(key));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
