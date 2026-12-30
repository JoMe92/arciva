package io.github.jome92.arciva

/**
 * What went wrong and where, for the log of the phone. Reports about errors can contain this log, and the
 * message of an error can name a file, a server or an address. So only its kind and its place count.
 */
fun Throwable.forLog(): Throwable =
    Throwable(javaClass.name, cause?.takeIf { it !== this }?.forLog()).also { it.stackTrace = stackTrace }
