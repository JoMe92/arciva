import UIKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?
    ) -> Bool {
        Server.watchNetwork()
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

    /// The device may have moved while the app was not running.
    func sceneWillEnterForeground(_ scene: UIScene) { Server.networkMayHaveChanged() }

    /// Shows the interface for the server that is chosen now.
    func open() {
        window?.rootViewController = PageController(origin: Server.saved) { [weak self] in self?.open() }
    }
}
