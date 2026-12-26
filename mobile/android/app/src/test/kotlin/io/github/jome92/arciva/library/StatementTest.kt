package io.github.jome92.arciva.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class StatementTest {
    private fun refused(sql: String) = assertThrows(sql, Refused::class.java) { Statement.of(sql) }

    @Test
    fun `rows can be read and changed`() {
        assertTrue(Statement.of("SELECT * FROM photos").isQuestion)
        assertTrue(Statement.of("  -- the newest\n select id from photos;  /* end */ ").isQuestion)
        assertFalse(Statement.of("INSERT OR REPLACE INTO facts (scope, name, value) VALUES (?, ?, ?)").isQuestion)
        assertFalse(Statement.of("UPDATE photos SET state = 'a;b' WHERE id = ?").isQuestion)
        assertFalse(Statement.of("DELETE FROM changes WHERE id = ?").isQuestion)
    }

    @Test
    fun `the part after WITH decides`() {
        assertTrue(Statement.of("WITH a AS (SELECT 1), b(x) AS (SELECT 2) SELECT * FROM a, b").isQuestion)
        assertTrue(Statement.of("WITH a AS (SELECT 1) SELECT replace(name, 'delete', '') FROM photos").isQuestion)
        assertFalse(Statement.of("WITH a AS (SELECT id FROM photos) DELETE FROM changes WHERE photo IN a").isQuestion)
        assertFalse(Statement.of("WITH a AS (SELECT 1) INSERT INTO facts SELECT '', 'x', 1 FROM a").isQuestion)
    }

    @Test
    fun `everything else is refused`() {
        for (sql in listOf(
            "", ";", "ATTACH DATABASE '/data/x.db' AS x", "attach 'x' as x", "DETACH x", "PRAGMA journal_mode = DELETE",
            "/* SELECT */ PRAGMA user_version", "-- SELECT\nVACUUM INTO '/sdcard/x'", "CREATE TABLE x (a)", "DROP TABLE photos",
            "ALTER TABLE photos ADD x", "BEGIN", "COMMIT", "ROLLBACK", "SAVEPOINT a", "REINDEX", "EXPLAIN SELECT 1", "REPLACE INTO x VALUES (1)",
        )) refused(sql)
    }

    @Test
    fun `one statement at a time`() {
        refused("SELECT 1; SELECT 2")
        refused("SELECT 1; ATTACH 'x' AS x")
        refused("SELECT ';' ; /* */ DELETE FROM photos")
        refused("SELECT 1;\u0000 ATTACH 'x' AS x")
        // What looks like a quote inside of another one.
        refused("""SELECT "'"; DELETE FROM photos --'""")
        refused("SELECT [']; DELETE FROM photos --'")
        assertTrue(Statement.of("SELECT 'it''s; one', \"a\"\"b;\", [c;d], `e;f`").isQuestion)
        refused("SELECT 'open")
    }

    @Test
    fun `nothing reaches beyond the rows`() {
        for (sql in listOf(
            "SELECT load_extension('/data/x.so')", "SELECT \"load_extension\"('x')", "SELECT LOAD_EXTENSION ('x')",
            "SELECT * FROM pragma_database_list", "SELECT * FROM 'pragma_database_list'", "SELECT * FROM [PRAGMA_table_info]('photos')",
            "SELECT fts3_tokenizer('simple')", "SELECT * FROM dbstat", "SELECT data FROM sqlite_dbpage",
        )) refused(sql)
        assertEquals("SELECT 'edit'", Statement.of("SELECT 'edit'").sql)
    }
}
