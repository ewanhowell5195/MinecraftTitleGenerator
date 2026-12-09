import { DataSet, RegExpMatcher, englishDataset, englishRecommendedTransformers, pattern } from "obscenity"

const blocked = new DataSet().addAll(englishDataset).addPhrase(phrase => phrase.setMetadata({ originalWord: "kill yourself" }).addPattern(pattern`|kill[?][?]your[?][?]self|`))
const rude = new RegExpMatcher({ ...blocked.build(), ...englishRecommendedTransformers })

const LATIN = {
  anywhere: ["pizd", "nahui", "nahuy", "kurw", "pierdol", "pierdal", "cazzo", "fanculo", "stronzo", "minchia", "puttan", "coglion", "mierda", "pendej", "cabron", "chinga", "gilipollas", "maricon", "jodete", "hijueputa", "putangina", "tangina", "putain", "encule", "connard", "connasse", "caralh", "buceta", "arrombad", "scheiss", "arschloch", "hurensohn", "wichser", "fotze", "gefickt", "klootzak", "godverdomme", "orospu", "siktir", "yarrak", "pezevenk", "ngentot", "bangsat", "jancok", "jancuk", "chutiya", "madarchod", "behenchod", "bhenchod", "bhosdi", "sharmout", "sharmut"],
  starts: ["blyat", "blyad", "yebat", "yeban", "pidor", "pidar", "mudak", "kurva", "chuj", "jebac", "jebany", "jebana", "jebane", "jebie", "jebn", "foda", "fodid", "niqu", "schlampe"],
  words: ["ebat", "ebal", "ebalo", "puta", "putas", "puto", "putos", "pute", "salope", "salopes", "merde", "merda", "porra", "joder", "ficken", "ficker", "fickt", "kontol", "memek", "amk", "pakyu", "gandu", "viado", "viados"]
}

const CYRILLIC = {
  anywhere: ["хуй", "хуё", "нихуя", "хуев", "хуил", "наху", "пизд", "пидор", "пидар", "пидр", "мудак", "мудил", "мудач", "залуп", "шлюх", "дроч", "ублюд", "курв", "долбое", "долбоё", "заеб", "заёб", "наеб", "наёб", "выеб", "выёб", "проеб", "проёб", "отъеб", "съеб", "доеб", "поеб", "разъеб"],
  starts: ["бляд", "блят", "еба", "ебл", "ебу", "еби", "ебн", "ёб", "уеба", "уебк", "уебл", "уебищ", "уёб", "гандон", "гондон", "сукин", "сучк", "сучар"],
  words: ["бля", "сука", "суки", "суку"]
}

const UNSPACED = {
  anywhere: ["操你", "肏", "傻逼", "煞笔", "他妈的", "你妈的", "草泥马", "婊子", "死ね", "씨발", "병신", "개새끼", "좆", "ㅅㅂ", "شرموط", "كسامك"]
}

const LATIN_LOOKALIKES = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", "@": "a", $: "s", ß: "ss" }
const CYRILLIC_LOOKALIKES = { a: "а", "@": "а", 4: "а", 6: "б", b: "в", c: "с", $: "с", e: "е", 3: "з", z: "з", h: "н", k: "к", m: "м", o: "о", 0: "о", p: "р", t: "т", u: "и", x: "х", y: "у" }

function stretched(word) {
  return Array.from(word, char => `(?:${char}|${char}{3,})`).join("")
}

function wordMatcher({ anywhere = [], starts = [], words = [] }) {
  const either = list => list.map(stretched).join("|")
  return new RegExp([anywhere.length ? either(anywhere) : null, starts.length ? `(?<!\\p{L})(?:${either(starts)})` : null, words.length ? `(?<!\\p{L})(?:${either(words)})(?!\\p{L})` : null].filter(Boolean).join("|"), "u")
}

function swapped(text, lookalikes) {
  return Array.from(text.toLowerCase(), char => lookalikes[char] ?? char).join("")
}

const CHECKS = [
  [wordMatcher(LATIN), text => swapped(text, LATIN_LOOKALIKES).normalize("NFD").replace(/[^\p{L}\s]/gu, "")],
  [wordMatcher(CYRILLIC), text => swapped(text, CYRILLIC_LOOKALIKES).replace(/[^\p{L}\s]/gu, "")],
  [wordMatcher(UNSPACED), text => text.toLowerCase().replace(/[^\p{L}]/gu, "")]
]

export function blockedWordProblem(label, text) {
  return rude.hasMatch(text) || CHECKS.some(([words, prepare]) => words.test(prepare(text))) ? `The ${label} has a word in it that isn't allowed.` : null
}
