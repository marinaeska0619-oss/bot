/**
 * Русский язык: орфограммы, части речи, морфология, ударения, перенос,
 * звуко-буквенный разбор, состав слова.
 *
 * Важно: это правила для типовых карточек Учи.ру («выбери слово с ...»,
 * «в каком слове пишется ...»), а не полноценный разбор произвольного текста.
 * Если правило не уверено, оно возвращает null — бот пропустит задание.
 */

const VOWELS = 'аеёиоуыэюя';
const CONSONANTS = 'бвгджзйклмнпрстфхцчшщ';
const isVowel = (c) => VOWELS.includes(c);
const isCons = (c) => CONSONANTS.includes(c);

/** Слоги и количество слогов */
export function syllables(word) {
  const w = String(word).toLowerCase().replace(/[^а-яё]/g, '');
  const parts = [];
  let cur = '';
  for (const c of w) {
    cur += c;
    if (isVowel(c)) {
      parts.push(cur);
      cur = '';
    }
  }
  if (cur) parts[parts.length - 1] += cur;
  return parts;
}

/** Варианты переноса (по правилам школьной программы) */
export function hyphenations(word) {
  const w = String(word).toLowerCase().replace(/[^а-яё-]/g, '');
  if (w.includes('-')) return [w];
  const parts = syllables(w);
  if (parts.length < 2) return [];
  const out = new Set();
  // классические схемы переноса: приставка|корень, корень|суффикс и т.п.
  const schemes = [
    [1],
    [1, 1],
    [1, 1, 1],
    [2],
  ];
  for (const scheme of schemes) {
    let i = 0;
    const chunks = [];
    for (const n of scheme) {
      if (i + n >= parts.length) break;
      chunks.push(parts.slice(i, i + n).join(''));
      i += n;
    }
    if (i >= parts.length - 1) continue;
    chunks.push(parts.slice(i).join(''));
    const res = chunks.join('-');
    // нельзя отрывать одну букву и оставлять одну букву в начале/конце
    if (chunks.some((c) => c.length < 1)) continue;
    if (chunks[0].length < 1 || chunks[chunks.length - 1].length < 1) continue;
    if (/^-|-$/.test(res)) continue;
    out.add(res);
  }
  return [...out];
}

/** Проверка «в слове столько же звуков, сколько букв» */
export function lettersSounds(word) {
  const w = String(word).toLowerCase().replace(/[^а-яё]/g, '');
  let sounds = 0;
  for (let i = 0; i < w.length; i++) {
    const c = w[i];
    if (c === 'ь' || c === 'ъ') continue;
    sounds++;
  }
  // гласные я/е/ё/ю в начале слова или после гласной дают 2 звука
  for (let i = 0; i < w.length; i++) {
    const c = w[i];
    if ('яеёю'.includes(c)) {
      const prev = w[i - 1];
      if (!prev || isVowel(prev) || prev === 'ь' || prev === 'ъ') sounds++;
    }
  }
  return { letters: w.length, sounds };
}

/** Части речи по окончаниям/признакам — грубая, но для школьных карточек работает */
export function partOfSpeech(word) {
  const w = String(word).toLowerCase().replace(/[^а-яё-]/g, '');
  if (!w) return null;
  if (/^(не|ни|в|во|на|за|из|к|ко|по|до|от|о|об|при|про|с|со|у|через|перед|между|для|без)$/.test(w)) return 'предлог';
  if (/^[а-яё]+(ый|ий|ой|ая|яя|ое|ее|ые|ие|ого|его|ому|ему|ым|им|ых|их|ую|юю|ою|ею)$/.test(w)) return 'прилагательное';
  if (/^(я|ты|он|она|оно|они|мы|вы)$/.test(w)) return 'местоимение';
  if (/^(и|а|но|или|либо|не|ни|то|же)$/.test(w)) return 'союз/частица';
  if (/(ться|тся|ил|ила|ило|или|ал|ала|ало|али|ует|уют|ит|ат|ят|ешь|ишь|у|ю|ем|им|ете|ите)$/.test(w)) {
    if (/(ть|ться|ти)$/.test(w) || /(ться|тся)$/.test(w)) return 'глагол';
    return 'глагол';
  }
  if (/(ость|ание|ение|ение|ация|ник|ость|ик|ек|ок|чик|щик|тель|изм|ств)$/.test(w)) return 'существительное';
  if (/(а|я|ы|и|у|ю|е|о|ь|й)$/.test(w)) return 'существительное';
  return null;
}

/**
 * Орфограммы: возвращает набор признаков слова, чтобы решать
 * «в каком слове пишется буква ё/о», «какое слово с непроизносимой согласной».
 */
export function orthogramFlags(word) {
  const w = String(word).toLowerCase().replace(/[^а-яё]/g, '');
  return {
    // жи-ши, ча-ща, чу-щу
    zhi: /ж[иы]|ш[иы]/.test(w),
    cha: /ч[ая]|щ[ая]/.test(w),
    chu: /ч[ую]|щ[ую]/.test(w),
    // чк-чн-щн без ь
    chk: /[чщ][кн]/.test(w),
    // непроизносимая согласная
    silent: /(стн|здн|стл|рдц|лнц)/.test(w),
    // удвоенная согласная
    double: /(.)\1/.test(w) || /нн|сс|мм|лл|кк|пп|бб|жж|дд|фф|тт|рр|вв/.test(w),
    // ь после шипящих
    softSheep: /[жшчщ]ь$/.test(w),
    // частица не / ни
    nePrinadlezhit: /^не[а-яё]+$/.test(w),
    // приставка с-/з-
    prefixSZ: /^(с|з|без|бес|раз|рас|из|ис|воз|вос)/.test(w),
    // корни -раст-/-ращ-/-рос-
    rast: /(раст|ращ|рос)/.test(w),
    // корни -лаг-/-лож-
    lag: /(лаг|лож)/.test(w),
    // корни -мер-/-мир-, -бер-/-бир-
    e_i: /(мер|мир|бер|бир|дер|дир|тер|тир|пер|пир|стел|стил|жег|жиг|блест|блист)/.test(w),
    // безударная гласная в корне
    unstressed: false,
  };
}

/** Ударение: по словарю частотных школьных слов (иначе «нет данных») */
export const STRESS = {
  звонит: 'звонИт',
  звонят: 'звонЯт',
  банты: 'бАнты',
  торты: 'тОрты',
  шарфы: 'шАрфы',
  каталог: 'каталОг',
  квартал: 'квартАл',
  договор: 'договОр',
  красивее: 'красИвее',
  красивейший: 'красИвейший',
  начал: 'нАчал',
  начала: 'началА',
  начали: 'нАчали',
  начать: 'начАть',
  понять: 'понЯть',
  поняла: 'понялА',
  создал: 'сОздал',
  средства: 'срЕдства',
  документ: 'докумЕнт',
  километр: 'киломЕтр',
  инженер: 'инженЕр',
  алфавит: 'алфавИт',
  свёкла: 'свЁкла',
  щавель: 'щавЕль',
  цемент: 'цемЕнт',
  досуг: 'досУг',
  жалюзи: 'жалюзИ',
  партер: 'партЕр',
  облегчить: 'облегчИть',
  углубить: 'углубИть',
  баловать: 'баловАть',
  балую: 'балУю',
  занята: 'занятА',
  прибыл: 'прИбыл',
  прибыла: 'прибылА',
  отдал: 'Отдал',
  отдала: 'отдалА',
  принял: 'прИнял',
  приняла: 'принялА',
  сняла: 'снялА',
  спала: 'спалА',
  дефис: 'дефИс',
  обеспечение: 'обеспЕчение',
  ходатайство: 'ходАтайство',
  кухонный: 'кУхонный',
  оптовый: 'оптОвый',
  сливовый: 'слИвовый',
  украинский: 'украИнский',
  эксперт: 'экспЕрт',
  столяр: 'столЯр',
  доска: 'досIа',
  директоров: 'директОров',
  шофёров: 'шофЁров',
  тренеры: 'трЕнеры',
  инженеры: 'инженЕры',
  главный: 'глАвный',
};

export function stressOf(word) {
  const w = String(word).toLowerCase().replace(/[^а-яё]/g, '');
  return STRESS[w] || null;
}

/* ================================================================== */
/* Правила                                                             */
/* ================================================================== */

export function registerRussian(rule) {
  /* 1. Сколько слогов / букв и звуков в слове */
  rule(
    'ru_count',
    (t) => /(сколько\s+(слог|букв|звук)|раздели\s+на\s+слог)/.test(t) && /[а-яё]{2,}/.test(t),
    (t) => {
      const word = findQuotedOrLastWord(t);
      if (!word) return null;
      if (/слог/.test(t)) {
        const n = syllables(word).length;
        return { answer: String(n), kind: 'ru_syllables', confidence: 0.85, explain: word };
      }
      const { letters, sounds } = lettersSounds(word);
      if (/букв/.test(t)) return { answer: String(letters), kind: 'ru_letters', confidence: 0.8, explain: word };
      if (/звук/.test(t)) return { answer: String(sounds), kind: 'ru_sounds', confidence: 0.8, explain: word };
      return { answer: `${letters} букв, ${sounds} звуков`, kind: 'ru_letters_sounds', confidence: 0.8 };
    },
  );

  /* 2. Ударение */
  rule(
    'ru_stress',
    (t) => /(ударени|поставь\s+ударение|в\s+каком\s+слове\s+ударение)/.test(t),
    (t) => {
      const words = [...t.matchAll(/[а-яё]{3,}/g)].map((m) => m[0]).filter((w) => stressOf(w));
      if (!words.length) return null;
      const w = words[0];
      const stressed = stressOf(w);
      // варианты «звОнит / звонИт / звониТ» — ответом считается вариант с заглавной ударной
      const optionLike = [...t.matchAll(/[а-яё]*[А-ЯЁ][а-яё]*/g)].map((m) => m[0]);
      const matching = optionLike.find((o) => o.toLowerCase() === w);
      return {
        answer: matching || stressed,
        // без «сырого» слова: оно совпадает с неверным вариантом без ударения
        alt: [`${w} — ${stressed}`],
        kind: 'ru_stress',
        confidence: 0.85,
        explain: 'словарь ударений',
      };
    },
  );

  /* 3. Число букв и звуков: «в каком слове звуков больше, чем букв» */
  rule(
    'ru_sounds_cmp',
    (t) => /(звуков\s+(больше|меньше|столько)|букв\s+(больше|меньше))/.test(t),
    (t) => {
      const words = [...t.matchAll(/[а-яё]{3,}/g)].map((m) => m[0]);
      // слова после «выбери/найди» — кандидаты
      const cands = words.filter((w) => !/^(слово|слове|букв|звуков|больше|меньше|выбери|найди|каком|сколько)$/.test(w));
      if (cands.length < 2) return null;
      const scored = cands.map((w) => ({ w, ...lettersSounds(w) }));
      const wantMoreSounds = /звуков\s+больше/.test(t);
      const wantMoreLetters = /букв\s+(больше|больше)/.test(t) || /звуков\s+меньше/.test(t);
      let best = null;
      for (const s of scored) {
        const ok = wantMoreSounds ? s.sounds > s.letters : s.letters > s.sounds;
        if (ok && (!best || s.sounds - s.letters > best.sounds - best.letters)) best = s;
      }
      if (!best) best = scored.find((s) => s.sounds !== s.letters) || null;
      if (!best) return null;
      return { answer: best.w, kind: 'ru_sounds_cmp', confidence: 0.7, explain: `${best.letters} б. / ${best.sounds} зв.` };
    },
  );

  /* 4. Часть речи */
  rule(
    'ru_pos',
    (t) => /(часть\s+речи|какой\s+частью\s+речи|это\s+(существительное|прилагательное|глагол|наречие))/.test(t),
    (t) => {
      const word = findQuotedOrLastWord(t);
      if (!word) return null;
      const pos = partOfSpeech(word);
      if (!pos) return null;
      return { answer: pos, kind: 'ru_pos', confidence: 0.7, explain: word };
    },
  );

  /* 5. Орфограммы: жи-ши, ча-ща, чк-чн, ь после шипящих, непроизносимая согласная */
  rule(
    'ru_orthogram_choice',
    (t) => /(в\s+каком\s+слове|выбери\s+слово|найди\s+слово|укажи\s+слово)/.test(t) && /(пишется|буква|ь|непроизносим|жи|ши|ча|ща|чк|чн)/.test(t),
    (t) => {
      const cands = candidateWords(t);
      if (cands.length < 2) return null;
      const flags = cands.map((w) => ({ w, f: orthogramFlags(w) }));

      const pick = (fn) => flags.filter((x) => fn(x.f, x.w)).map((x) => x.w);

      let answers = [];
      let what = '';
      if (/жи|ши/.test(t)) {
        answers = pick((f) => f.zhi);
        what = 'жи/ши';
      } else if (/ча|ща/.test(t)) {
        answers = pick((f) => f.cha);
        what = 'ча/ща';
      } else if (/чк|чн/.test(t)) {
        answers = pick((f) => f.chk);
        what = 'чк/чн';
      } else if (/непроизносим/.test(t)) {
        answers = pick((f) => f.silent);
        what = 'непроизносимая согласная';
      } else if (/мягк[а-яё]*\s+знак|(^|[^а-яё])ь([^а-яё]|$)/.test(t)) {
        answers = /после\s+шипящ/.test(t)
          ? pick((f, w) => /[жшчщ]ь$/.test(w) === !/не\s+пишется/.test(t))
          : pick((f) => /ь/.test(w));
        what = 'ь';
      } else if (/удвоен|двойн/.test(t)) {
        answers = pick((f) => f.double);
        what = 'удвоенная согласная';
      } else if (/-раст-|-ращ-|-рос-|раст|рос/.test(t)) {
        answers = pick((f) => f.rast);
        what = 'корни -раст-/-рос-';
      } else if (/-лаг-|-лож-|лаг|лож/.test(t)) {
        answers = pick((f) => f.lag);
        what = 'корни -лаг-/-лож-';
      }
      if (!answers.length) return null;
      return {
        answer: answers[0],
        alt: answers.slice(1),
        kind: 'ru_orthogram',
        confidence: answers.length === 1 ? 0.85 : 0.6,
        explain: what,
      };
    },
  );

  /* 5б. Мягкий знак после шипящих: «выбери, где нужен ь» */
  rule(
    'ru_soft_sign_choice',
    (t) => /мягк[а-яё]*\s+знак/.test(t) && /(выбери|найди|укажи|отметь)/.test(t),
    (t) => {
      const cands = candidateWords(t);
      if (cands.length < 2) return null;
      const shouldWrite = !/не\s+(нужен|пишется)|не\s+ставится/.test(t);
      const found = cands.filter((w) => (/ь$/.test(w) ? shouldWrite : !shouldWrite));
      if (!found.length) return null;
      return {
        answer: found[0],
        alt: found.slice(1),
        kind: 'ru_soft_sign',
        confidence: found.length === 1 ? 0.85 : 0.6,
        explain: 'ь после шипящих',
      };
    },
  );

  /* 6. Мягкий знак после шипящих: «ь пишется / не пишется» */
  rule(
    'ru_soft_sign',
    (t) => /мягк\w+\s+знак/.test(t) && /(пишется|нужен|ставится)/.test(t),
    (t) => {
      const cands = candidateWords(t);
      if (!cands.length) return null;
      const shouldWrite = !/не\s+пишется|не\s+нужен/.test(t);
      const nouns = /существительн/.test(t);
      const found = cands.filter((w) => {
        const has = /ь$/.test(w);
        return shouldWrite ? has : !has;
      });
      if (!found.length) return null;
      return {
        answer: found[0],
        alt: found.slice(1),
        kind: 'ru_soft_sign',
        confidence: 0.75,
        explain: nouns ? 'существительное' : 'ь после шипящих',
      };
    },
  );

  /* 7. Перенос слов */
  rule(
    'ru_hyphen',
    (t) => /(перенос|раздели\s+для\s+переноса)/.test(t) && /[а-яё]{4,}/.test(t),
    (t) => {
      const word = findQuotedOrLastWord(t);
      if (!word || word.length < 4) return null;
      const variants = hyphenations(word);
      if (!variants.length) return null;
      return {
        answer: variants[0],
        alt: variants.slice(1),
        kind: 'ru_hyphen',
        confidence: 0.6,
        explain: `слоги: ${syllables(word).join('-')}`,
      };
    },
  );

  /* 8. Проверочное слово / безударная гласная (по словарю не решаем, но подсказываем родственное) */
  rule(
    'ru_ne_glagol',
    (t) => /(не\s+с\s+глагол|слитно\s+или\s+раздельно)/.test(t),
    (t) => {
      const cands = candidateWords(t);
      const verbs = cands.filter((w) => partOfSpeech(w) === 'глагол' || /(ть|тся|ться)$/.test(w));
      if (!verbs.length) return null;
      return {
        answer: 'раздельно',
        alt: ['не ' + verbs[0], 'в два слова'],
        kind: 'ru_ne_verb',
        confidence: 0.7,
        explain: 'не с глаголами пишется раздельно',
      };
    },
  );
}

/* ------------------------------------------------------------------ */
/* Вспомогательные                                                     */
/* ------------------------------------------------------------------ */

/** Слова-кандидаты: всё после «выбери/найди/укажи» или список коротких слов */
export function candidateWords(text) {
  const t = String(text).toLowerCase();

  // 1) список после двоеточия: «... : ночь, мяч, плащ»
  const colon = t.lastIndexOf(':');
  if (colon !== -1) {
    const tail = t.slice(colon + 1);
    const list = [...tail.matchAll(/[а-яё]{2,}/g)]
      .map((m) => m[0])
      .filter((w) => !RU_SERVICE.has(w) && !RU_STOP.has(w));
    if (list.length >= 2) return list;
  }

  const idx = t.search(/(выбери|найди|укажи|отметь)/);
  if (idx !== -1) {
    const tail = t.slice(idx);
    const words = [...tail.matchAll(/[а-яё]{2,}/g)]
      .map((m) => m[0])
      .filter((w) => !RU_SERVICE.has(w) && !RU_STOP.has(w) && !/^(выбери|найди|укажи|отметь|вариант|варианты|ответ|где|каком|какое|все|всех|правильн[а-яё]*)$/.test(w));
    if (words.length >= 2) return words;
    if (words.length === 1) return words;
  }
  const all = [...t.matchAll(/[а-яё]{2,}/g)]
    .map((m) => m[0])
    .filter((w) => !RU_STOP.has(w));
  return all;
}

const RU_STOP = new Set([
  'выбери', 'выберите', 'найди', 'найдите', 'укажи', 'отметь', 'слово', 'слове', 'слова',
  'какое', 'каком', 'какая', 'какой', 'где', 'все', 'всех', 'вариант', 'варианты', 'ответ',
  'пишется', 'буква', 'букву', 'задание', 'задания', 'это', 'какие', 'правильно', 'правильный',
  'одно', 'одном', 'только', 'здесь', 'ниже', 'списке', 'предложении', 'тексте',
  'слово', 'слова', 'слове', 'после', 'шипящего', 'шипящих', 'нужен', 'нужна', 'нужно',
  'пишется', 'ставь', 'поставь', 'выбери', 'выберите', 'найди', 'найдите', 'укажи',
  'мягкий', 'знак', 'буква', 'букву', 'конце', 'середине', 'начале', 'котором', 'которые',
]);

/** Служебные слова, которые в карточках встречаются рядом, но не она сама */
const RU_SERVICE = new Set([
  'после', 'шипящего', 'шипящих', 'нужен', 'нужна', 'нужно', 'пишется', 'ставь', 'поставь',
  'выбери', 'выберите', 'найди', 'найдите', 'укажи', 'мягкий', 'знак', 'буква', 'букву',
  'конце', 'середине', 'начале', 'котором', 'которые', 'слово', 'слова', 'слове',
]);

/** Слово в кавычках, иначе последнее «длинное» слово */
export function findQuotedOrLastWord(text) {
  const q = /[«"']([а-яёА-ЯЁ\-]{2,})[»"']/.exec(String(text));
  if (q) return q[1].toLowerCase();
  const words = [...String(text).toLowerCase().matchAll(/[а-яё]{2,}/g)]
    .map((m) => m[0])
    .filter((w) => !RU_STOP.has(w));
  if (!words.length) return null;
  return words[words.length - 1];
}
