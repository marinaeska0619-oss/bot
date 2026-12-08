/**
 * Английский язык: неправильные глаголы, степени сравнения, артикли,
 * предлоги, местоимения, числа, Present Simple / Present Continuous,
 * множественное число, перевод базовых слов.
 */

/* неправильные глаголы: V1 -> [V2, V3] */
export const IRREGULAR = {
  be: ['was/were', 'been'], become: ['became', 'become'], begin: ['began', 'begun'],
  break: ['broke', 'broken'], bring: ['brought', 'brought'], build: ['built', 'built'],
  buy: ['bought', 'bought'], catch: ['caught', 'caught'], choose: ['chose', 'chosen'],
  come: ['came', 'come'], cost: ['cost', 'cost'], cut: ['cut', 'cut'], do: ['did', 'done'],
  draw: ['drew', 'drawn'], drink: ['drank', 'drunk'], drive: ['drove', 'driven'],
  eat: ['ate', 'eaten'], fall: ['fell', 'fallen'], feel: ['felt', 'felt'],
  fight: ['fought', 'fought'], find: ['found', 'found'], fly: ['flew', 'flown'],
  forget: ['forgot', 'forgotten'], get: ['got', 'got'], give: ['gave', 'given'],
  go: ['went', 'gone'], grow: ['grew', 'grown'], have: ['had', 'had'],
  hear: ['heard', 'heard'], hide: ['hid', 'hidden'], hit: ['hit', 'hit'],
  hold: ['held', 'held'], keep: ['kept', 'kept'], know: ['knew', 'known'],
  leave: ['left', 'left'], lend: ['lent', 'lent'], let: ['let', 'let'],
  lose: ['lost', 'lost'], make: ['made', 'made'], mean: ['meant', 'meant'],
  meet: ['met', 'met'], pay: ['paid', 'paid'], put: ['put', 'put'], read: ['read', 'read'],
  ride: ['rode', 'ridden'], ring: ['rang', 'rung'], rise: ['rose', 'risen'],
  run: ['ran', 'run'], say: ['said', 'said'], see: ['saw', 'seen'],
  sell: ['sold', 'sold'], send: ['sent', 'sent'], sing: ['sang', 'sung'],
  sit: ['sat', 'sat'], sleep: ['slept', 'slept'], speak: ['spoke', 'spoken'],
  spend: ['spent', 'spent'], stand: ['stood', 'stood'], swim: ['swam', 'swum'],
  take: ['took', 'taken'], teach: ['taught', 'taught'], tell: ['told', 'told'],
  think: ['thought', 'thought'], throw: ['threw', 'thrown'], understand: ['understood', 'understood'],
  wake: ['woke', 'woken'], wear: ['wore', 'worn'], win: ['won', 'won'],
  write: ['wrote', 'written'], sit2: ['sat', 'sat'],
};

/* степени сравнения (односложные + частые) */
export const COMPARATIVES = {
  big: ['bigger', 'the biggest'],
  small: ['smaller', 'the smallest'],
  happy: ['happier', 'the happiest'],
  easy: ['easier', 'the easiest'],
  hot: ['hotter', 'the hottest'],
  cold: ['colder', 'the coldest'],
  long: ['longer', 'the longest'],
  short: ['shorter', 'the shortest'],
  tall: ['taller', 'the tallest'],
  fast: ['faster', 'the fastest'],
  slow: ['slower', 'the slowest'],
  good: ['better', 'the best'],
  bad: ['worse', 'the worst'],
  many: ['more', 'the most'],
  much: ['more', 'the most'],
  little: ['less', 'the least'],
  beautiful: ['more beautiful', 'the most beautiful'],
  interesting: ['more interesting', 'the most interesting'],
  difficult: ['more difficult', 'the most difficult'],
  expensive: ['more expensive', 'the most expensive'],
  old: ['older', 'the oldest'],
  young: ['younger', 'the youngest'],
  new: ['newer', 'the newest'],
  strong: ['stronger', 'the strongest'],
  clean: ['cleaner', 'the cleanest'],
  noisy: ['noisier', 'the noisiest'],
};

/* частотные слова для перевода (школьная программа) */
export const DICTIONARY = {
  cat: 'кошка', dog: 'собака', house: 'дом', home: 'дом', book: 'книга', pen: 'ручка',
  pencil: 'карандаш', table: 'стол', chair: 'стул', window: 'окно', door: 'дверь',
  school: 'школа', teacher: 'учитель', pupil: 'ученик', student: 'студент', friend: 'друг',
  family: 'семья', mother: 'мама', father: 'папа', sister: 'сестра', brother: 'брат',
  water: 'вода', milk: 'молоко', bread: 'хлеб', apple: 'яблоко', tree: 'дерево',
  flower: 'цветок', sun: 'солнце', moon: 'луна', sky: 'небо', star: 'звезда',
  red: 'красный', blue: 'синий', green: 'зелёный', yellow: 'жёлтый', black: 'чёрный',
  white: 'белый', big: 'большой', small: 'маленький', good: 'хороший', bad: 'плохой',
  run: 'бегать', jump: 'прыгать', swim: 'плавать', read: 'читать', write: 'писать',
  speak: 'говорить', sing: 'петь', dance: 'танцевать', play: 'играть', work: 'работать',
  eat: 'есть', drink: 'пить', sleep: 'спать', go: 'идти', come: 'приходить',
  see: 'видеть', hear: 'слышать', know: 'знать', think: 'думать', love: 'любить',
  like: 'нравиться', want: 'хотеть', help: 'помогать', give: 'давать', take: 'брать',
  morning: 'утро', evening: 'вечер', night: 'ночь', day: 'день', week: 'неделя',
  month: 'месяц', year: 'год', today: 'сегодня', tomorrow: 'завтра', yesterday: 'вчера',
  city: 'город', country: 'страна', street: 'улица', car: 'машина', bus: 'автобус',
  train: 'поезд', plane: 'самолёт', bird: 'птица', fish: 'рыба', horse: 'лошадь',
};

const RU_TO_EN = Object.fromEntries(Object.entries(DICTIONARY).map(([en, ru]) => [ru, en]));

/* ------------------------------------------------------------------ */

const isEnglishTask = (t) => /[a-z]{2,}/i.test(t);

/** Найти английские слова в задании */
function englishWords(t) {
  return [...String(t).matchAll(/[a-z]{2,}/gi)].map((m) => m[0].toLowerCase());
}

function pluralize(word) {
  const w = word.toLowerCase();
  if (/(s|x|z|ch|sh)$/.test(w)) return w + 'es';
  if (/[^aeiou]y$/.test(w)) return w.slice(0, -1) + 'ies';
  if (/^man$/.test(w)) return 'men';
  if (/^woman$/.test(w)) return 'women';
  if (/^child$/.test(w)) return 'children';
  if (/^foot$/.test(w)) return 'feet';
  if (/^tooth$/.test(w)) return 'teeth';
  if (/^mouse$/.test(w)) return 'mice';
  if (/^fish$/.test(w) || /^sheep$/.test(w)) return w;
  return w + 's';
}

const EN_VOWELS = 'aeiou';

/** Правило образования -ing / -ed с удвоением и выпадением e */
const DOUBLING = new Set([
  'run', 'sit', 'stop', 'swim', 'get', 'put', 'cut', 'hit', 'begin', 'plan', 'shop',
  'drop', 'dig', 'win', 'let', 'set', 'chat', 'jog', 'hug', 'nod', 'rub', 'slip', 'travel',
]);

function addIng(word) {
  const w = word.toLowerCase();
  if (/ie$/.test(w)) return w.slice(0, -2) + 'ying';
  if (/e$/.test(w) && !/ee$/.test(w)) return w.slice(0, -1) + 'ing';
  if (DOUBLING.has(w)) return w + w.slice(-1) + 'ing';
  return w + 'ing';
}

function addEd(word) {
  const w = word.toLowerCase();
  if (/e$/.test(w)) return w + 'd';
  if (/[^aeiou]y$/.test(w)) return w.slice(0, -1) + 'ied';
  if (DOUBLING.has(w)) return w + w.slice(-1) + 'ed';
  return w + 'ed';
}

/** Третье лицо единственного числа */
function thirdPerson(word) {
  const w = word.toLowerCase();
  if (/(s|sh|ch|x|z|o)$/.test(w)) return w + 'es';
  if (/[^aeiou]y$/.test(w)) return w.slice(0, -1) + 'ies';
  return w + 's';
}

const isBe = (w) => ['am', 'is', 'are', 'was', 'were', 'be', 'been'].includes(w);

/* ================================================================== */

export function registerEnglish(rule) {
  /* 1. Неправильные глаголы / вторая и третья форма */
  rule(
    'en_irregular',
    (t) => /[a-z]/.test(t) && /(втор(ая|ую|ой|ая)\s+форм|трет(ья|ью|ьей)\s+форм|v2|v3|неправильн|past\s+(simple|form|tense))/.test(t),
    (t) => {
      const words = englishWords(t);
      const base = words.find((w) => IRREGULAR[w]);
      if (!base) return null;
      const [v2, v3] = IRREGULAR[base];
      const wantThird = /(трет|v3|3-?я|participle)/.test(t);
      const answer = wantThird ? v3 : v2;
      return {
        answer,
        alt: [base, v2, v3].filter(Boolean),
        kind: 'en_irregular',
        confidence: 0.9,
        explain: `${base} — ${v2} — ${v3}`,
      };
    },
  );

  /* 2. Степени сравнения */
  rule(
    'en_comparative',
    (t) => /[a-z]/.test(t) && /(сравнительн|превосходн|comparative|superlative|степен)/.test(t),
    (t) => {
      const words = englishWords(t);
      const base = words.find((w) => COMPARATIVES[w]);
      if (!base) return null;
      const [cmp, sup] = COMPARATIVES[base];
      const wantSuper = /(превосходн|superlative)/.test(t);
      return {
        answer: wantSuper ? sup : cmp,
        alt: [cmp, sup],
        kind: 'en_comparative',
        confidence: 0.88,
        explain: `${base} — ${cmp} — ${sup}`,
      };
    },
  );

  /* 3. Артикль a/an */
  rule(
    'en_article',
    (t) => /(a|an|артикл|article)/.test(t) && /[a-z]{2,}/.test(t) && /(вставь|выбери|нужен|поставь|a\s+или\s+an)/.test(t),
    (t) => {
      const words = englishWords(t).filter((w) => !/^(a|an|the|article|choose|insert|word|слова)$/.test(w));
      if (!words.length) return null;
      const w = words[0];
      // исключения: hour, honest, honour — «an»
      const anException = /^(hour|honest|honour|honor)/.test(w);
      const vowelStart = EN_VOWELS.includes(w[0]) || /^(uni|use|usu|uti|eu)/.test(w) === false && EN_VOWELS.includes(w[0]);
      const needAn = anException || (vowelStart && !/^(uni|use|usu|uti|eu|one)/.test(w));
      return {
        answer: `${needAn ? 'an' : 'a'} ${w}`,
        alt: [needAn ? 'an' : 'a'],
        kind: 'en_article',
        confidence: 0.8,
        explain: w,
      };
    },
  );

  /* 4. Present Simple vs Continuous, 3-е лицо */
  rule(
    'en_verb_form',
    (t) => /[a-z]/.test(t) && /(раскрой\s+скобк|поставь\s+глагол|present\s+(simple|continuous)|третье\s+лицо|3-?е\s+лицо|he|she|it)/.test(t),
    (t) => {
      const words = englishWords(t);
      const verb = words.find((w) => DICTIONARY[w] && /(ть|ться|ти|чь)$/.test(DICTIONARY[w]) && w !== 'be');
      if (!verb) return null;

      const isContinuous = /continuous|сейчас|now|в\s+данный\s+момент/.test(t);
      const thirdPersonHint = /(третье\s+лицо|3-?е\s+лицо|\bhe\b|\bshe\b|\bit\b)/.test(t);

      let answer;
      if (isContinuous) {
        const be = thirdPersonHint ? 'is' : 'are';
        answer = `${be} ${addIng(verb)}`;
      } else if (thirdPersonHint) {
        answer = thirdPerson(verb);
      } else {
        answer = verb;
      }
      return {
        answer,
        alt: [verb, addIng(verb), thirdPerson(verb)],
        kind: 'en_verb_form',
        confidence: 0.72,
        explain: isContinuous ? 'Present Continuous' : 'Present Simple',
      };
    },
  );

  /* 5. Множественное число */
  rule(
    'en_plural',
    (t) => /[a-z]/.test(t) && /(множествен|plural)/.test(t),
    (t) => {
      const words = englishWords(t).filter((w) => !/^(plural|the|of|form|word|noun|write)$/.test(w));
      if (!words.length) return null;
      const w = words[0];
      return { answer: pluralize(w), alt: [pluralize(w)], kind: 'en_plural', confidence: 0.85, explain: w };
    },
  );

  /* 6. Перевод слова (рус <-> англ) */
  rule(
    'en_translate',
    (t) => /(перевед|translate|как\s+по-английски|по-английски|на\s+английский|на\s+русский)/.test(t),
    (t) => {
      // русское слово -> английский
      const ru = [...t.matchAll(/[а-яё]{3,}/g)]
        .map((m) => m[0])
        .filter((w) => RU_TO_EN[w] && !/^(переведи|переведите|английский|русский|слово|как)$/.test(w));
      if (ru.length) {
        return { answer: RU_TO_EN[ru[0]], kind: 'en_translate', confidence: 0.75, explain: ru[0] };
      }
      // английское -> русский
      const en = englishWords(t).filter((w) => DICTIONARY[w]);
      if (en.length) {
        return { answer: DICTIONARY[en[0]], kind: 'en_translate', confidence: 0.75, explain: en[0] };
      }
      return null;
    },
  );

  /* 7. Порядковые числительные и числа словами */
  rule(
    'en_numbers',
    (t) => (/(напиши|запиши|write)\s+(числ|цифр|number)/.test(t) || /(порядков|ordinal)/.test(t)) && /\d/.test(t),
    (t) => {
      const n = Number((t.match(/\d+/) || [])[0]);
      if (!Number.isFinite(n) || n > 1000) return null;
      const cardinal = numberToWords(n);
      const ordinal = cardinal.replace(/y$/, 'ie').replace(/e$/, '') + (('' + cardinal).match(/y$/) ? 'th' : 'th');
      const isOrdinal = /(порядков|ordinal)/.test(t);
      return {
        answer: isOrdinal ? ordinalNumber(n) : cardinal,
        alt: [cardinal, ordinalNumber(n)],
        kind: 'en_numbers',
        confidence: 0.8,
      };
    },
  );
}

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const ORDINALS = ['zeroth', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth',
  'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth'];
const ORD_TENS = ['', '', 'twentieth', 'thirtieth', 'fortieth', 'fiftieth', 'sixtieth', 'seventieth', 'eightieth', 'ninetieth'];

export function numberToWords(n) {
  const num = Number(n);
  if (!Number.isFinite(num)) return '';
  if (num < 20) return ONES[num];
  if (num < 100) {
    const t = TENS[Math.floor(num / 10)];
    const r = num % 10;
    return r ? `${t}-${ONES[r]}` : t;
  }
  if (num < 1000) {
    const h = `${ONES[Math.floor(num / 100)]} hundred`;
    const r = num % 100;
    return r ? `${h} ${numberToWords(r)}` : h;
  }
  if (num === 1000) return 'one thousand';
  return String(num);
}

export function ordinalNumber(n) {
  const num = Number(n);
  if (num < 20) return ORDINALS[num];
  if (num < 100) {
    const t = Math.floor(num / 10);
    const r = num % 10;
    if (r === 0) return ORD_TENS[t];
    return `${TENS[t]}-${ORDINALS[r]}`;
  }
  if (num % 100 === 0 && num < 1000) return `${ONES[num / 100]} hundredth`;
  return `${numberToWords(num - (num % 10))} ${ORDINALS[num % 10] || ''}`.trim();
}

export { pluralize, addIng, addEd, thirdPerson, isEnglishTask, englishWords };
