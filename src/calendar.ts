// Months, weekdays, and what stands before the last thing of a list, for the languages that Chromium has no data for: it
// writes “M09 14” in Uzbek and Kazakh, and English in Kyrgyz and Mongolian. Safari and Firefox know them all. What stands
// here is what Unicode has collected (CLDR 48), and a test compares the two.
import type { Lang } from './languages';

interface Own {
  /** from January on, long and short, as they stand beside a day */
  months: string;
  short: string;
  /** from Sunday on, long and short */
  week: string;
  brief: string;
  /** how a day, a month and a year stand together, each by its first letter: a day of a month, with its year, a month of a year, a month alone */
  form: [day: string, dayOfYear: string, monthOfYear: string, month: string];
  /** before the last thing of a list */
  and: string;
  or: string;
}

const OWN: Partial<Record<Lang, Own>> = {
  uz: {
    months: 'yanvar|fevral|mart|aprel|may|iyun|iyul|avgust|sentabr|oktabr|noyabr|dekabr',
    short: 'yan|fev|mar|apr|may|iyn|iyl|avg|sen|okt|noy|dek',
    week: 'yakshanba|dushanba|seshanba|chorshanba|payshanba|juma|shanba',
    brief: 'Yak|Dush|Sesh|Chor|Pay|Jum|Shan',
    form: ['d-m', 'd-m, y', 'm, y', 'm'],
    and: ' va ',
    or: ' yoki ',
  },
  kk: {
    months: 'қаңтар|ақпан|наурыз|сәуір|мамыр|маусым|шілде|тамыз|қыркүйек|қазан|қараша|желтоқсан',
    short: 'қаң.|ақп.|нау.|сәу.|мам.|мау.|шіл.|там.|қыр.|қаз.|қар.|жел.',
    week: 'жексенбі|дүйсенбі|сейсенбі|сәрсенбі|бейсенбі|жұма|сенбі',
    brief: 'жс|дс|сс|ср|бс|жм|сб',
    form: ['d m', 'y ж. d m', 'y ж. m', 'm'],
    and: ' және ',
    or: ' не ',
  },
  ky: {
    months: 'январь|февраль|март|апрель|май|июнь|июль|август|сентябрь|октябрь|ноябрь|декабрь',
    short: 'янв.|фев.|мар.|апр.|май|июн.|июл.|авг.|сен.|окт.|ноя.|дек.',
    week: 'жекшемби|дүйшөмбү|шейшемби|шаршемби|бейшемби|жума|ишемби',
    brief: 'жек.|дүй.|шейш.|шарш.|бейш.|жума|ишм.',
    form: ['d-m', 'y-ж., d-m', 'y-ж. m', 'm'],
    and: ' жана ',
    or: ' же ',
  },
  mn: {
    months: 'нэгдүгээр|хоёрдугаар|гуравдугаар|дөрөвдүгээр|тавдугаар|зургаадугаар|долоодугаар|наймдугаар|есдүгээр|аравдугаар|арван нэгдүгээр|арван хоёрдугаар',
    short: '1-р|2-р|3-р|4-р|5-р|6-р|7-р|8-р|9-р|10-р|11-р|12-р',
    week: 'Ням|Даваа|Мягмар|Лхагва|Пүрэв|Баасан|Бямба',
    brief: 'Ня|Да|Мя|Лх|Пү|Ба|Бя',
    form: ['m сарын d', 'y оны m сарын d', 'y оны m сар', 'm сар'],
    and: ', ',
    or: ' эсвэл ',
  },
};

/** A date in one of these languages, for the same options that `Intl` takes, or null for all others. */
export function byHand(l: Lang, d: Date, { weekday, day, month, year, timeZone }: Intl.DateTimeFormatOptions): string | null {
  const own = OWN[l];
  if (!own) return null;
  const utc = timeZone === 'UTC';
  if (weekday) return own[weekday === 'long' ? 'week' : 'brief'].split('|')[utc ? d.getUTCDay() : d.getDay()];
  const [y, m, n] = utc ? [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()] : [d.getFullYear(), d.getMonth(), d.getDate()];
  const parts: Record<string, string | number> = { d: n, m: own[month === 'long' ? 'months' : 'short'].split('|')[m], y };
  const text = own.form[day ? (year ? 1 : 0) : year ? 2 : 3].replace(/[dmy]/g, (x) => String(parts[x]));
  // A month that stands alone is a heading.
  return day || year ? text : text.charAt(0).toUpperCase() + text.slice(1);
}

export const beforeLast = (l: Lang, how: 'and' | 'or'): string | undefined => OWN[l]?.[how];
