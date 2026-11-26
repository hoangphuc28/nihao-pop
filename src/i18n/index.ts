import type { Lang } from '../data/types';
import vi from './vi.json';
import en from './en.json';

type TranslationTree = {
  [key: string]: string | TranslationTree;
};

const dictionaries: Record<Lang, TranslationTree> = {
  vi,
  en,
};

function lookup(tree: TranslationTree, key: string): string | undefined {
  const parts = key.split('.');
  let current: string | TranslationTree | undefined = tree;
  for (const part of parts) {
    if (current === undefined || typeof current === 'string') {
      return undefined;
    }
    if (!Object.prototype.hasOwnProperty.call(current, part)) {
      return undefined;
    }
    current = current[part];
  }
  return typeof current === 'string' ? current : undefined;
}

export function t(
  lang: Lang,
  key: string,
  vars?: Record<string, string | number>,
): string {
  const template =
    lookup(dictionaries[lang] ?? dictionaries.en, key) ??
    lookup(dictionaries.en, key) ??
    key;

  if (!vars) {
    return template;
  }

  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match,
  );
}
