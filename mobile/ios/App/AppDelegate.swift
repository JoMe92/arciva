import UIKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?
    ) -> Bool {
        Backup.shared.prepare()
        return true
    }
}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        self.window = window
        open()
        window.makeKeyAndVisible()
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        Backup.shared.start()
        CardImporter.shared.start()
    }

    func sceneDidEnterBackground(_ scene: UIScene) { Backup.shared.leave() }

    /// Shows the interface for the server that is chosen now.
    func open() {
        window?.rootViewController = PageController(origin: Server.saved) { [weak self] in self?.open() }
    }
}
