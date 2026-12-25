import UIKit

/// Icons of the system that can be seen on the page. The app only knows the mode of the phone.
final class SystemBarsPlugin: Plugin {
    let name = "SystemBars"
    weak var owner: UIViewController?
    private(set) var style = UIStatusBarStyle.default

    func call(_ method: String, _ options: [String: Any]) async throws -> [String: Any] {
        guard method == "setStyle" else { throw PluginError("Unknown method") }
        style = options["style"] as? String == "DARK" ? .lightContent : .darkContent
        owner?.setNeedsStatusBarAppearanceUpdate()
        return [:]
    }
}
