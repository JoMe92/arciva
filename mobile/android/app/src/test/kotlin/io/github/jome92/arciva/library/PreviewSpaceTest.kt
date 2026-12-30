package io.github.jome92.arciva.library

import io.github.jome92.arciva.offline.AnswerStore
import io.github.jome92.arciva.offline.AnswerStore.Kind.PICTURE
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class PreviewSpaceTest {
    @get:Rule val folder = TemporaryFolder()

    @Test
    fun `one walk for ten thousand small previews under budget`() {
        var walks = 0
        val space = PreviewSpace(256L shl 20) { it() }
        repeat(10_000) {
            space.written(20L * 1024) { _, _ ->
                walks++
                20L * 1024
            }
        }
        assertEquals(1, walks)
    }

    @Test
    fun `a nearly full cache is checked as soon as the next write exceeds the budget`() {
        val space = PreviewSpace(80) { it() }
        var walks = 0
        space.written(1) { _, _ -> walks++; 79L }
        space.written(1) { _, _ -> walks++; 80L }
        assertEquals(1, walks)
        space.written(1) { _, _ -> walks++; 70L }
        assertEquals(2, walks)
    }

    @Test
    fun `only one walk runs even when a write fills the cache during a scan`() {
        val work = mutableListOf<() -> Unit>()
        val space = PreviewSpace(80) { work.add(it) }
        var walks = 0
        space.written(1) { limit, target ->
            assertEquals(80L, limit)
            assertEquals(70L, target)
            if (++walks == 1) space.written(12) { _, _ -> error("second walker") }
            70L
        }
        work.single().invoke()
        assertEquals(2, walks)
    }

    @Test
    fun `pinned files and lists survive the low watermark`() {
        val store = AnswerStore(folder.root, 0)
        store.keep(PICTURE, "kept", "image/jpeg", ByteArray(100))
        store.keep(PICTURE, "other", "image/jpeg", ByteArray(100))
        store.keep(AnswerStore.Kind.LIST, "list", "application/json", ByteArray(20))
        store.setKept("a", listOf("kept"))
        assertTrue(store.trimTo(200, 0) > 0)
        assertTrue(store.has(PICTURE, "kept"))
        assertFalse(store.has(PICTURE, "other"))
        assertTrue(store.has(AnswerStore.Kind.LIST, "list"))
    }

    @Test
    fun `repeated hits can share a timestamp`() {
        val store = AnswerStore(folder.root, 0)
        store.keep(PICTURE, "tile", "image/jpeg", ByteArray(10))
        val file = folder.root.walk().single { it.isFile }
        assertTrue(file.setLastModified(10_000))
        val old = file.lastModified()
        assertNotNull(store.find(PICTURE, "tile", Long.MAX_VALUE))
        assertEquals(old, file.lastModified())
        assertNotNull(store.find(PICTURE, "tile"))
        assertTrue(file.lastModified() > old)
    }
}
