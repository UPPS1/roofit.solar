import { describe, expect, it } from 'vitest';
import { messagesByLocale } from './messages';

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') out.set(path, value);
    else for (const [k, v] of flatten(value, path)) out.set(k, v);
  }
  return out;
}

/** Top-level ICU arguments ({name}, {count, plural, …}) and rich-text tags (<link>). */
function args(text: string): string[] {
  const names = new Set<string>();
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '{') {
      if (depth === 0) names.add(/^\{\s*([\w]+)/.exec(text.slice(i))?.[1] ?? '');
      depth++;
    } else if (text[i] === '}') depth--;
  }
  for (const m of text.matchAll(/<(\w+)>/g)) names.add(`<${m[1]}>`);
  return [...names].sort();
}

describe('messages', () => {
  const et = flatten(messagesByLocale.et as unknown as Tree);
  const en = flatten(messagesByLocale.en as unknown as Tree);

  it('English has exactly the Estonian keys', () => {
    expect([...en.keys()].sort()).toEqual([...et.keys()].sort());
  });

  it('every English text uses the same arguments as the Estonian one', () => {
    const mismatched = [...et].filter(
      ([key, text]) => en.has(key) && args(en.get(key)!).join() !== args(text).join(),
    );
    expect(mismatched.map(([key]) => key)).toEqual([]);
  });

  it('no text is empty', () => {
    expect([...et, ...en].filter(([, text]) => !text.trim()).map(([key]) => key)).toEqual([]);
  });
});
