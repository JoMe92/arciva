import UIKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?
    ) -> Bool {
        Server.watchNetwork()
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
        AppLock.shared.start(in: scene)
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        AppLock.shared.becomeActive()
        Backup.shared.start()
        CardImporter.shared.start()
    }

    func sceneDidEnterBackground(_ scene: UIScene) {
        if let scene = scene as? UIWindowScene { AppLock.shared.leave(scene) }
        Backup.shared.leave()
    }

    /// The device may have moved while the app was not running.
    func sceneWillEnterForeground(_ scene: UIScene) {
        Server.networkMayHaveChanged()
        AppLock.shared.comeBack()
    }

    /// Shows the interface for the server that is chosen now.
    func open() {
        window?.rootViewController = PageController(origin: Server.saved) { [weak self] in self?.open() }
    }
}
