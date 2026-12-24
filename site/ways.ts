import { enNumber, zhNumber } from '../src/content/say';
import { presetById, type RuleSet, type RuleSpec } from '../src/engine/rules';
import { L, lang } from '../src/i18n';
import { t } from './site';

/** The sets of rules, from Guanzhong outwards. */
export const WAYS = ['qifang', 'wufang', 'qiafang', 'shiwufang', 'weifang', 'yanan', 'ningxia', 'xinjiang', 'liuzhou', 'wuhu', 'dabian'].map((id) => presetById(id)!);
export type WayId = keyof ReturnType<typeof t>['rules']['where'];

/** What a set is called and how it is described, with the apostrophes that belong there. */
export function told(p: RuleSet) {
  const [name, tag, brief] = [p[lang.value].name, p[lang.value].tag, p[lang.value].brief].map((s) => s.replace(/'/g, '’'));
  return { name, tag, brief };
}

const fill = (text: string, a: number, b = 0) => text.replace(/\{([ab])\}/g, (_, k) => ((n) => L(zhNumber(n), enNumber(n)))(k === 'a' ? a : b)).replace(/^[a-z]/, (c) => c.toUpperCase());

type Question = keyof ReturnType<typeof t>['rules']['key']['questions'];
/** What tells two ways of playing apart, and what a set answers: a number, by which the answers are sorted, and the words for it. */
export const QUESTIONS: Record<Question, (r: RuleSpec) => [rank: number, words: string]> = {
  lines: ({ cols, rows }) => {
    const { same, other } = t().rules.key.questions.lines;
    return [cols * 10 + rows, fill(cols === rows ? same : other, cols, rows)];
  },
  placed: ({ placeMode }) => [[3, 1, 0, 2][placeMode], t().rules.key.questions.placed.answers[placeMode]],
  line: ({ lineEdge, lineInner }) => {
    const { none, all, split } = t().rules.key.questions.line;
    return [lineInner * 10 + (lineEdge === lineInner ? 0 : 5), !lineInner ? none : fill(lineEdge === lineInner ? all : split, lineEdge, lineInner)];
  },
  slant: ({ diag }) => ((n) => [n, t().rules.key.questions.slant.answers[n]])(+diag.some((gain) => gain > 0)),
  step: ({ slide }) => [-slide, t().rules.key.questions.step.answers[slide]],
  stuck: ({ stuck }) => [stuck, t().rules.key.questions.stuck.answers[stuck]],
};
export const questions = Object.keys(QUESTIONS) as Question[];

/** The answers to one question, each with the sets that give it. */
export function sorted(q: Question) {
  const by = new Map<string, { rank: number; ways: RuleSet[] }>();
  for (const p of WAYS) {
    const [rank, words] = QUESTIONS[q](p.engine);
    by.set(words, { rank, ways: [...(by.get(words)?.ways ?? []), p] });
  }
  return [...by].sort(([, a], [, b]) => a.rank - b.rank).map(([words, { ways }]) => ({ words, ways }));
}
