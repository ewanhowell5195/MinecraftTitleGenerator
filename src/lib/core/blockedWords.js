import { DataSet, RegExpMatcher, englishDataset, englishRecommendedTransformers, parseRawPattern, pattern } from "obscenity"

const TRANSLITERATED = ["|blyat", "|blyad", "|suka|", "pizd", "|nahui", "|nahuy", "|pidor", "|pidar", "|mudak", "|ebat", "|yebat", "|ebal", "|yeban"]

const blocked = TRANSLITERATED.reduce((set, word) => set.addPhrase(phrase => phrase.setMetadata({ originalWord: word }).addPattern(parseRawPattern(word))), new DataSet().addAll(englishDataset).addPhrase(phrase => phrase.setMetadata({ originalWord: "kill yourself" }).addPattern(pattern`|kill[?][?]your[?][?]self|`)))
const rude = new RegExpMatcher({ ...blocked.build(), ...englishRecommendedTransformers })

const RUSSIAN_ANYWHERE = ["хуй", "хуё", "хуя", "хуев", "хуил", "наху", "пизд", "пидор", "пидар", "пидр", "мудак", "мудил", "мудач", "залуп", "гандон", "гондон", "шлюх", "дроч", "ублюд", "долбое", "долбоё", "ёб", "заеб", "наеб", "уеб", "выеб", "проеб", "отъеб", "съеб", "доеб", "поеб", "разъеб"]
const RUSSIAN_STARTS = ["бляд", "блят", "еба", "ебл", "ебу", "еби", "ебн", "сукин", "сучк", "сучар"]
const RUSSIAN_WORDS = ["бля", "сука", "суки", "суку"]
const RUSSIAN_LOOKALIKES = { a: "а", "@": "а", 4: "а", 6: "б", b: "в", c: "с", $: "с", e: "е", 3: "з", z: "з", h: "н", k: "к", m: "м", o: "о", 0: "о", p: "р", t: "т", u: "и", x: "х", y: "у" }
const russian = new RegExp(`${RUSSIAN_ANYWHERE.join("|")}|(?<!\\p{L})(?:${RUSSIAN_STARTS.join("|")})|(?<!\\p{L})(?:${RUSSIAN_WORDS.join("|")})(?!\\p{L})`, "u")

function russianText(text) {
  return Array.from(text.toLowerCase(), char => RUSSIAN_LOOKALIKES[char] ?? char).join("").replace(/[^\p{L}\s]/gu, "").replace(/(\p{L})\1+/gu, "$1")
}

export function blockedWordProblem(label, text) {
  return rude.hasMatch(text) || russian.test(russianText(text)) ? `The ${label} has a word in it that isn't allowed.` : null
}
