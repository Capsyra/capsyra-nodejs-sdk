import {FileTag} from '../types/file';

/**
 * The backend has no dedicated "simple label" tag variant — every tag is a
 * `{key, value, color?}` object. These helpers provide the two shorthands the
 * SDK exposes on top of that: a bare label (`Tags.label('draft')` → key
 * `"draft"`, empty value) and a key:value pair (`Tags.pair('env', 'prod')`).
 */
export const Tags = {
  label(name: string, color?: string): FileTag {
    return {key: name, value: '', color};
  },

  pair(key: string, value: string, color?: string): FileTag {
    return {key, value, color};
  },

  /**
   * Parses the `"label"` / `"label:value"` shorthand used throughout the SDK's
   * convenience methods. A `FileTag` object is passed through unchanged.
   */
  parse(input: FileTag | string): FileTag {
    if (typeof input !== 'string') return input;
    const separatorIndex = input.indexOf(':');
    if (separatorIndex === -1) return Tags.label(input);
    return Tags.pair(
      input.slice(0, separatorIndex),
      input.slice(separatorIndex + 1),
    );
  },

  parseList(inputs: Array<FileTag | string>): FileTag[] {
    return inputs.map(Tags.parse);
  },

  /** Two tags are considered the same tag if key and value both match. */
  equals(a: FileTag, b: FileTag): boolean {
    return a.key === b.key && a.value === b.value;
  },
};
