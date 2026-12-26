import ArcivaCore
import Foundation

/// Lets the interface say whose photos are kept on this device, and which projects.
final class OfflinePlugin: Plugin {
    private static let atOnce = 3

    let name = "ArcivaOffline"
    /// The projects whose pictures are still being loaded.
    private var loading: [String: (id: UUID, task: Task<Void, Never>)] = [:]
    private var refreshing: Task<Void, Never>?

    func call(_ method: String, _ options: [String: Any]) async throws -> [String: Any] {
        switch method {
        case "status":
            return status()
        case "has":
            // Those of the addresses that can be shown without a connection.
            let paths = options["paths"] as? [String] ?? []
            return ["here": paths.filter { Offline.shared.server?.has($0) == true }]
        case "use":
            // Somebody has logged in.
            Offline.shared.owner?.account = options["account"] as? String
            lookWhoIsThere()
        case "clear":
            // Somebody has logged out. Whoever comes next does not find anything here.
            for project in loading.keys { stop(project) }
            refreshing?.cancel()
            Offline.shared.server?.clear()
            Server.session.configuration.urlCache?.removeAllCachedResponses()
            lookWhoIsThere()
        case "keep":
            guard let project = options["project"] as? String else { throw PluginError("Which project?") }
            guard let store = Offline.shared.store else { throw PluginError("Nobody is logged in.") }
            let wanted = (options["pictures"] as? [String] ?? []).map(OfflineServer.key)
            let pictures = NSOrderedSet(array: wanted).array as? [String] ?? []
            do { try store.setKept(project, pictures) } catch { throw PluginError("There is not enough free space.") }
            load(project, (options["lists"] as? [String] ?? []) + pictures)
            return status()
        case "forget":
            guard let project = options["project"] as? String else { throw PluginError("Which project?") }
            stop(project)
            try? Offline.shared.store?.setKept(project, nil)
            return status()
        case "refresh":
            // After a change of the user, what is kept is not up to date any more.
            guard let prefix = options["prefix"] as? String else { throw PluginError("Of what?") }
            let server = Offline.shared.server, before = refreshing
            refreshing = Task {
                await before?.value
                // Otherwise the next visit with a connection brings it.
                try? await server?.refresh(prefix)
            }
        default:
            throw PluginError("Unknown method")
        }
        return [:]
    }

    /// The backup and the import of a card look only at their start who is logged in. Without a
    /// new start, they would send the photos to whoever logs in next.
    @MainActor
    private func lookWhoIsThere() {
        Backup.shared.start(anew: true)
        CardImporter.shared.start(anew: true)
    }

    @MainActor
    private func status() -> [String: Any] {
        let store = Offline.shared.store
        let kept: [String] = store?.keptProjects() ?? []
        let projects = kept.map { project -> [String: Any] in
            let pictures = store?.keptPictures(project) ?? (wanted: 0, here: 0)
            return ["id": project, "pictures": pictures.wanted, "here": pictures.here, "running": loading[project] != nil]
        }
        return ["connected": Offline.shared.server?.connected ?? true, "projects": projects]
    }

    private func stop(_ project: String) {
        loading.removeValue(forKey: project)?.task.cancel()
    }

    @MainActor
    private func load(_ project: String, _ paths: [String]) {
        guard let server = Offline.shared.server else { return }
        stop(project)
        let id = UUID()
        loading[project] = (id, Task {
            await withTaskGroup(of: Void.self) { group in
                for (index, path) in paths.enumerated() {
                    if index >= Self.atOnce { await group.next() }
                    if Task.isCancelled || !Offline.hasSpace() { break }
                    // The interface asks again when the project is opened the next time.
                    group.addTask { try? await server.load(path) }
                }
            }
            if loading[project]?.id == id { loading[project] = nil }
        })
    }
}
