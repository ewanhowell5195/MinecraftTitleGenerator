import { describe, test } from "node:test"
import assert from "node:assert/strict"
import { blockedWordProblem } from "#lib/core/blockedWords.js"

describe("blocked words", () => {
  for (const text of ["ИДИ НАХУЙ ПИДОР ЁБАНЫЙ", "Динаху", "хууууй", "х.у.й", "xуй", "пиzда", "пи3да", "блять", "ну бля!", "сука", "cyka", "ебать", "ебанный", "заебись", "долбоёб", "мудак", "suka blyat", "nahui", "Pizdec"]) {
    test(`blocks ${text}`, () => {
      assert.equal(blockedWordProblem("name", text), "The name has a word in it that isn't allowed.")
    })
  }

  for (const text of ["небо", "хлебать", "колебание", "колебался", "барсука", "команда", "учебный", "рубля", "употреблять", "сукно", "педикюр", "ребята", "вебсайт", "Охотника Vs Faz-time", "Пещеры и скалы", "debate", "celebrate", "Hui", "Sukarno", "Kebab"]) {
    test(`allows ${text}`, () => {
      assert.equal(blockedWordProblem("name", text), null)
    })
  }
})
