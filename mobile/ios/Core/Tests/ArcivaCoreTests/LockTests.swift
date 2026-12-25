import XCTest
@testable import ArcivaCore

final class LockTests: XCTestCase {
    private var time = ContinuousClock.now
    private lazy var state = LockState { [unowned self] in time }

    func testIsLockedUntilSomebodyOpensIt() {
        XCTAssertTrue(state.isLocked())
        state.unlock()
        XCTAssertFalse(state.isLocked())
    }

    func testAShortLookAtAnotherAppCounts() {
        state.unlock()
        state.leave()
        time += .seconds(59)
        XCTAssertFalse(state.isLocked())
        state.comeBack()
        time += .seconds(3600)
        XCTAssertFalse(state.isLocked())
    }

    func testLocksAfterAMinute() {
        state.unlock()
        state.leave()
        time += .seconds(60)
        XCTAssertTrue(state.isLocked())
        // Coming back alone does not open it.
        state.comeBack()
        XCTAssertTrue(state.isLocked())
        state.unlock()
        XCTAssertFalse(state.isLocked())
    }

    func testThePageOnlyRunsScriptsOfTheInterface() {
        let page = Data("<!doctype html><html><head><title>Arciva</title></head></html>".utf8)
        let ruled = String(decoding: PageRequest.withRules(page), as: UTF8.self)
        XCTAssertTrue(ruled.contains("<head><meta http-equiv=\"Content-Security-Policy\" content=\"script-src 'self' 'wasm-unsafe-eval';"), ruled)
        XCTAssertTrue(ruled.hasSuffix("<title>Arciva</title></head></html>"), ruled)
        XCTAssertFalse(ruled.contains("unsafe-inline"))
    }
}
