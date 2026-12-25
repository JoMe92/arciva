import Foundation

/// What the user wants to have imported from a memory card or drive.
struct CardImport: Codable, Equatable {
    /// Lets the app open the folder again.
    let card: Data
    let name: String
    let account: String
    /// The project for the photos. Without one, they go into the library only.
    let project: String?
    /// If the project is new. The server may not know it yet.
    let title: String?
    /// To this device first. The app sends the copies later.
    let copy: Bool
    /// The name of the folder for the copies.
    let folder: String
    let photos: Int

    /// The user finds the copies in the app Files as well.
    var copies: URL { Self.documents.appendingPathComponent(folder) }

    private static let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]

    /// A folder of its own for each import, so that the app knows the project of the copies.
    static func freeFolder(_ title: String) -> String {
        let allowed = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: " -_.,()&"))
        let safe = String(String.UnicodeScalarView(title.unicodeScalars.map { allowed.contains($0) ? $0 : " " }))
            .trimmingCharacters(in: CharacterSet(charactersIn: " ."))
        let name = safe.isEmpty ? "Import" : String(safe.prefix(60)).trimmingCharacters(in: .whitespaces)
        let names = [name] + (2...10_000).map { "\(name) \($0)" }
        return names.first { !FileManager.default.fileExists(atPath: documents.appendingPathComponent($0).path) } ?? UUID().uuidString
    }
}

/// The imports of cards, and how the last one ended.
struct CardState: Codable {
    struct Failure: Codable {
        let name: String
        let reason: String
    }

    var current: CardImport?
    /// Copies that still have to be sent. Their cards may already be empty.
    var copied: [CardImport] = []
    var finished = false
    var problem: String?
    var done = 0
    var failures: [Failure] = []

    private static let key = "card-import"

    static func load() -> CardState {
        let data = UserDefaults.standard.data(forKey: key)
        return data.flatMap { try? JSONDecoder().decode(CardState.self, from: $0) } ?? CardState()
    }

    func save() { UserDefaults.standard.set(try? JSONEncoder().encode(self), forKey: Self.key) }
}
