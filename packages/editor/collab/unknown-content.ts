import type { AttributeSpec, Schema } from 'prosemirror-model';
import { XmlElement, XmlFragment, XmlText, type Transaction } from 'yjs';

const isValid = ({ validate }: AttributeSpec, value: unknown): boolean => {
  if (typeof validate === 'string') {
    return validate.split('|').includes(value === null ? 'null' : typeof value);
  }
  try {
    validate?.(value);
    return true;
  } catch {
    return false;
  }
};

/** A value can be unknown too, such as a seventh level of heading. */
const hasOnly = (attributes: object | null, known: Record<string, AttributeSpec> = {}): boolean =>
  Object.entries(attributes ?? {}).every(
    ([name, value]) => Object.hasOwn(known, name) && isValid(known[name], value),
  );

const isKnownText = (text: XmlText, schema: Schema): boolean =>
  (text.toDelta() as { insert: unknown; attributes?: Record<string, object | null> }[]).every(
    ({ insert, attributes = {} }) =>
      typeof insert === 'string' &&
      Object.entries(attributes).every(([name, attrs]) => {
        // A mark that may overlap itself has a hash after its name.
        const mark = schema.marks[name.replace(/--[a-zA-Z0-9+/=]{8}$/, '')];
        return !!mark && hasOnly(attrs, mark.spec.attrs);
      }),
  );

const isKnownElement = (element: XmlElement, schema: Schema): boolean => {
  const node = schema.nodes[element.nodeName];
  return !!node && hasOnly(element.getAttributes(), node.spec.attrs);
};

const isKnown = (type: unknown, schema: Schema): boolean => {
  if (type instanceof XmlText) return isKnownText(type, schema);
  if (!(type instanceof XmlElement)) return false;
  return isKnownElement(type, schema) && isKnownFragment(type, schema);
};

/** Whether the schema has every block, format and attribute in here. */
export const isKnownFragment = (fragment: XmlFragment, schema: Schema): boolean =>
  fragment.toArray().every((child) => isKnown(child, schema));

/** The same for what one transaction changed, without reading the whole document again. */
export const changesAreKnown = (transaction: Transaction, schema: Schema): boolean =>
  [...transaction.changed.keys()].every((type) => {
    if (type._item?.deleted) return true;
    if (type instanceof XmlText) return isKnownText(type, schema);
    if (!(type instanceof XmlFragment)) return true;
    if (type instanceof XmlElement && !isKnownElement(type, schema)) return false;
    const isNew = ({ _item: item }: { _item: XmlText['_item'] }) =>
      !!item && item.id.clock >= (transaction.beforeState.get(item.id.client) ?? 0);
    return type.toArray().every((child) => !isNew(child) || isKnown(child, schema));
  });
