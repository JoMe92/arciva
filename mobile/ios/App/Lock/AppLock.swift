import ArcivaCore
import LocalAuthentication
import UIKit

/// Hides the photos until somebody has shown the face, the finger or the code of the device. It
/// protects from others who hold the unlocked device. The files themselves are encrypted by iOS.
@MainActor
final class AppLock {
    /// Who can say whose device it is. The tests have no finger.
    struct Owner {
        /// Without a code, a device has nothing to ask for.
        var isKnown: () -> Bool
        var isHere: () async -> Bool

        static let ofDevice = Owner(
            isKnown: { LAContext().canEvaluatePolicy(.deviceOwnerAuthentication, error: nil) },
            isHere: {
                let answer = try? await LAContext().evaluatePolicy(.deviceOwnerAuthentication, localizedReason: "Show your photos.")
                return answer == true
            }
        )
    }

    static let shared = AppLock()
    private static let key = "app-lock"

    var owner = Owner.ofDevice
    var state = LockState()
    /// Lies above everything, also above a sheet that is open.
    private var cover: UIWindow?
    private var isAsking = false
    /// After the user has refused, the app only asks again if they want it.
    private var hasAsked = false

    var isPossible: Bool { owner.isKnown() }
    var isOn: Bool { UserDefaults.standard.bool(forKey: Self.key) && isPossible }
    var isCovered: Bool { cover != nil }

    /// Whoever holds the device cannot simply turn it off.
    func change(_ on: Bool) async {
        if await ask() { UserDefaults.standard.set(on, forKey: Self.key) }
    }

    // MARK: What happens to the app

    func start(in scene: UIWindowScene) {
        if isOn, state.isLocked() { hide(scene) }
    }

    /// iOS then takes the picture for the overview of open apps.
    func leave(_ scene: UIWindowScene) {
        state.leave()
        hasAsked = false
        if isOn { hide(scene) }
    }

    func comeBack() {
        if !isOn || !state.isLocked() { show() }
        state.comeBack()
    }

    /// Before this, iOS shows no question.
    func becomeActive() {
        if isCovered, !hasAsked { unlock() }
    }

    // MARK: The question

    private func unlock() {
        hasAsked = true
        Task { if await ask() { show() } }
    }

    private func ask() async -> Bool {
        // Two questions at once would answer each other.
        guard !isAsking else { return false }
        isAsking = true
        defer { isAsking = false }
        guard await owner.isHere() else { return false }
        state.unlock()
        return true
    }

    private func hide(_ scene: UIWindowScene) {
        guard cover == nil else { return }
        scene.windows.forEach { $0.endEditing(true) }
        let window = UIWindow(windowScene: scene)
        window.windowLevel = .alert + 1
        window.rootViewController = CoverController { [weak self] in self?.unlock() }
        window.accessibilityViewIsModal = true
        window.isHidden = false
        cover = window
    }

    private func show() {
        cover?.isHidden = true
        cover = nil
    }
}

/// What is there instead of the photos.
private final class CoverController: UIViewController {
    private let onUnlock: () -> Void

    init(onUnlock: @escaping () -> Void) {
        self.onUnlock = onUnlock
        super.init(nibName: nil, bundle: nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError() }

    private static func color(light: Int, dark: Int) -> UIColor {
        UIColor { traits in
            let value = traits.userInterfaceStyle == .dark ? dark : light
            let part = { (shift: Int) in CGFloat(value >> shift & 0xff) / 255 }
            return UIColor(red: part(16), green: part(8), blue: part(0), alpha: 1)
        }
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        let title = UILabel()
        title.text = "Arciva is locked"
        title.font = .preferredFont(forTextStyle: .title3)
        title.adjustsFontForContentSizeCategory = true
        var look = UIButton.Configuration.filled()
        look.title = "Unlock"
        look.buttonSize = .large
        look.cornerStyle = .capsule
        // The colors of the interface, see `index.css`.
        look.baseBackgroundColor = Self.color(light: 0x9d6343, dark: 0xc78772)
        look.baseForegroundColor = Self.color(light: 0xffffff, dark: 0x0f0e0c)
        let button = UIButton(configuration: look, primaryAction: UIAction { [onUnlock] _ in onUnlock() })
        let stack = UIStackView(arrangedSubviews: [title, button])
        stack.axis = .vertical
        stack.alignment = .center
        stack.spacing = 24
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            stack.centerYAnchor.constraint(equalTo: view.centerYAnchor),
        ])
    }
}
