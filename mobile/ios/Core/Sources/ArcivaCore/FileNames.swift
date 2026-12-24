import Foundation

public enum FileNames {
    /// A name that cannot leave its folder.
    public static func safe(_ name: String) -> String {
        let last = name.split(whereSeparator: { $0 == "/" || $0 == "\\" }).last.map(String.init) ?? ""
        let allowed = last.unicodeScalars.filter {
            !CharacterSet.controlCharacters.contains($0) && !":*?\"<>|".unicodeScalars.contains($0)
        }
        let cleaned = String(String.UnicodeScalarView(allowed)).trimmingCharacters(in: CharacterSet(charactersIn: " ."))
        return cleaned.isEmpty ? "file" : String(cleaned.suffix(120))
    }
}
