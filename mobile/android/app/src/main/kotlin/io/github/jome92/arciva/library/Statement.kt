package io.github.jome92.arciva.library

/** The interface asked for something that the library does not do. */
class Refused(message: String) : Exception(message)

/**
 * One statement of the interface, which comes from a server. It may read and change the rows of
 * this file, and nothing else: no other file, no settings of the database, no code.
 */
class Statement private constructor(val sql: String, val isQuestion: Boolean) {
    /** What SQLite sees of a text, without comments and texts in quotes. */
    private class Word(val text: String, val depth: Int)

    companion object {
        private val ALLOWED = setOf("SELECT", "INSERT", "UPDATE", "DELETE", "WITH")

        /** What can follow the tables of a `WITH`. */
        private val MAIN = setOf("SELECT", "INSERT", "UPDATE", "DELETE", "REPLACE", "VALUES")

        /** They reach beyond the rows. Names in quotes count as well, as SQLite takes them too. */
        private val FORBIDDEN = setOf("load_extension", "fts3_tokenizer", "dbstat", "sqlite_dbpage")

        @Throws(Refused::class)
        fun of(sql: String): Statement {
            val words = words(sql)
            val first = words.firstOrNull()?.text?.uppercase()
            if (first !in ALLOWED) throw Refused("Only SELECT, INSERT, UPDATE, DELETE and WITH are allowed.")
            val main = if (first == "WITH") {
                words.drop(1).firstOrNull { it.depth == 0 && it.text.uppercase() in MAIN }?.text?.uppercase()
            } else {
                first
            }
            return Statement(sql, isQuestion = main == "SELECT" || main == "VALUES")
        }

        private fun words(sql: String): List<Word> {
            // SQLite would stop reading there.
            if ('\u0000' in sql) throw Refused("The statement contains a zero.")
            val words = mutableListOf<Word>()
            var depth = 0
            var ended = false
            var at = 0
            while (at < sql.length) {
                val char = sql[at]
                val start = at
                when {
                    char.isWhitespace() -> at++
                    sql.startsWith("--", at) -> at = sql.indexOf('\n', at).let { if (it < 0) sql.length else it }
                    sql.startsWith("/*", at) -> at = sql.indexOf("*/", at + 2).let { if (it < 0) sql.length else it + 2 }
                    char == ';' -> {
                        ended = true
                        at++
                    }
                    ended -> throw Refused("Only one statement at a time.")
                    char == '\'' || char == '"' || char == '`' || char == '[' -> {
                        at = endOfQuote(sql, at)
                        checkName(sql.substring(start + 1, at - 1))
                    }
                    isPartOfWord(char) -> {
                        while (at < sql.length && isPartOfWord(sql[at])) at++
                        val word = sql.substring(start, at)
                        checkName(word)
                        words += Word(word, depth)
                    }
                    else -> {
                        if (char == '(') depth++
                        if (char == ')') depth--
                        at++
                    }
                }
            }
            return words
        }

        private fun isPartOfWord(char: Char) = char.isLetterOrDigit() || char == '_' || char == '$' || char.code > 127

        /** Behind the closing sign. A doubled one is part of the text. */
        private fun endOfQuote(sql: String, start: Int): Int {
            val close = if (sql[start] == '[') ']' else sql[start]
            var at = start + 1
            while (true) {
                at = sql.indexOf(close, at)
                if (at < 0) throw Refused("A quote has no end.")
                if (close == ']' || sql.getOrNull(at + 1) != close) return at + 1
                at += 2
            }
        }

        private fun checkName(name: String) {
            val small = name.lowercase()
            if (small in FORBIDDEN || small.startsWith("pragma_")) throw Refused("$name is not allowed.")
        }
    }
}
