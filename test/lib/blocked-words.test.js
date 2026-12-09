import { describe, test } from "node:test"
import assert from "node:assert/strict"
import { blockedWordProblem } from "#lib/core/blockedWords.js"

describe("blocked words", () => {
  for (const text of ["ИДИ НАХУЙ ПИДОР ЁБАНЫЙ", "Динаху", "хууууй", "х.у.й", "xуй", "пиzда", "пи3да", "блять", "ну бля!", "сука", "cyka", "ебать", "ебанный", "заебись", "долбоёб", "мудак", "suka blyat", "nahui", "Pizdec", "kurwa mać", "c4zz0", "vaffanculo", "mierda", "hijo de puta", "caralho", "putain", "Scheiße", "Hurensohn", "orospu", "kontol", "傻逼", "씨발", "شرموطة"]) {
    test(`blocks ${text}`, () => {
      assert.equal(blockedWordProblem("name", text), "The name has a word in it that isn't allowed.")
    })
  }

  for (const text of ["небо", "хлебать", "колебание", "колебался", "барсука", "команда", "учебный", "рубля", "употреблять", "сукно", "педикюр", "ребята", "вебсайт", "Охотника Vs Faz-time", "Пещеры и скалы", "debate", "celebrate", "Hui", "Sukarno", "Kebab", "puuta", "уебсайт", "похлёбка", "прихлёбывание", "Jag fick", "Verga di Blaze", "Aku suka Minecraft", "kut", "nadmuchuje", "хуяг", "Froschlampe", "Merdeka", "computadora", "Jeb", "fickle", "enviado", "technique", "salopette", "Musik", "Jebediah"]) {
    test(`allows ${text}`, () => {
      assert.equal(blockedWordProblem("name", text), null)
    })
  }
})
