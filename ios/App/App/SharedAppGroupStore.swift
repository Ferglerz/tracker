import Foundation

/// Coordinated, atomic JSON storage inside the shared App Group container,
/// with automatic one-time migration from legacy UserDefaults storage.
/// Safe for use from both the host App target and the Widget Extension target.
final class SharedAppGroupStore {
    static let appGroupId = "group.io.ionic.tracker"
    static let habitsKey = "habitData"
    static let settingsKey = "settings"

    private let groupId: String
    private let lock = NSLock()

    init(groupId: String = SharedAppGroupStore.appGroupId) {
        self.groupId = groupId
    }

    static let shared = SharedAppGroupStore()

    private func fileURL(for key: String) throws -> URL {
        guard let containerURL = FileManager.default.containerURL(
            forSecurityApplicationGroupIdentifier: groupId
        ) else {
            throw NSError(
                domain: "SharedAppGroupStore",
                code: 1,
                userInfo: [NSLocalizedDescriptionKey: "App group container unavailable for \(groupId)"]
            )
        }
        let sanitizedKey = key.replacingOccurrences(of: "/", with: "_")
        return containerURL.appendingPathComponent("\(sanitizedKey).json")
    }

    private func legacyDefaults() -> UserDefaults? {
        UserDefaults(suiteName: groupId)
    }

    /// Reads the raw UTF-8 string for `key` using NSFileCoordinator.
    /// Automatically migrates legacy UserDefaults data on first read if present.
    /// Returns `nil` when no data has been stored yet.
    func readString(forKey key: String) throws -> String? {
        lock.lock()
        defer { lock.unlock() }

        let url = try fileURL(for: key)
        var coordinationError: NSError?
        var readResult: Result<String?, Error> = .success(nil)

        let coordinator = NSFileCoordinator()
        coordinator.coordinate(readingItemAt: url, options: .withoutChanges, error: &coordinationError) { readURL in
            if FileManager.default.fileExists(atPath: readURL.path) {
                do {
                    let data = try Data(contentsOf: readURL)
                    readResult = .success(String(data: data, encoding: .utf8))
                } catch {
                    readResult = .failure(error)
                }
            }
        }

        if let coordinationError {
            throw coordinationError
        }

        switch readResult {
        case .success(let value?):
            return value
        case .success(nil):
            // One-time migration from legacy UserDefaults if available
            if let legacyValue = legacyDefaults()?.string(forKey: key) {
                try writeStringUnlocked(legacyValue, forKey: key)
                return legacyValue
            }
            return nil
        case .failure(let error):
            throw error
        }
    }

    func writeString(_ value: String, forKey key: String) throws {
        lock.lock()
        defer { lock.unlock() }
        try writeStringUnlocked(value, forKey: key)
    }

    private func writeStringUnlocked(_ value: String, forKey key: String) throws {
        let url = try fileURL(for: key)
        guard let data = value.data(using: .utf8) else {
            throw NSError(
                domain: "SharedAppGroupStore",
                code: 2,
                userInfo: [NSLocalizedDescriptionKey: "Failed to encode UTF-8 string for \(key)"]
            )
        }

        var coordinationError: NSError?
        var writeError: Error?

        let coordinator = NSFileCoordinator()
        coordinator.coordinate(writingItemAt: url, options: .forReplacing, error: &coordinationError) { writeURL in
            do {
                try data.write(to: writeURL, options: [.atomic])
            } catch {
                writeError = error
            }
        }

        if let coordinationError {
            throw coordinationError
        }
        if let writeError {
            throw writeError
        }
    }

    func removeItem(forKey key: String) throws {
        lock.lock()
        defer { lock.unlock() }

        let url = try fileURL(for: key)
        var coordinationError: NSError?
        var removeError: Error?

        let coordinator = NSFileCoordinator()
        coordinator.coordinate(writingItemAt: url, options: .forDeleting, error: &coordinationError) { deleteURL in
            if FileManager.default.fileExists(atPath: deleteURL.path) {
                do {
                    try FileManager.default.removeItem(at: deleteURL)
                } catch {
                    removeError = error
                }
            }
        }

        // Also clear any legacy UserDefaults copy so it doesn't resurrect on next read.
        legacyDefaults()?.removeObject(forKey: key)

        if let coordinationError {
            throw coordinationError
        }
        if let removeError {
            throw removeError
        }
    }

    /// Executes an atomic coordinated read-modify-write JSON transformation on `key`.
    /// Preserves all unknown JSON fields while serializing cross-process access.
    func updateJSONObject(
        forKey key: String,
        transform: (inout [String: Any]) throws -> Bool
    ) throws {
        lock.lock()
        defer { lock.unlock() }

        let url = try fileURL(for: key)
        var coordinationError: NSError?
        var operationError: Error?

        let coordinator = NSFileCoordinator()
        coordinator.coordinate(
            writingItemAt: url,
            options: .forMerging,
            error: &coordinationError
        ) { targetURL in
            do {
                let rawData: Data?
                if FileManager.default.fileExists(atPath: targetURL.path) {
                    rawData = try Data(contentsOf: targetURL)
                } else if let legacyString = legacyDefaults()?.string(forKey: key) {
                    rawData = legacyString.data(using: .utf8)
                } else {
                    rawData = nil
                }

                var jsonObject: [String: Any]
                if let rawData,
                   let parsed = try JSONSerialization.jsonObject(with: rawData) as? [String: Any] {
                    jsonObject = parsed
                } else {
                    jsonObject = ["habits": [], "schemaVersion": 1]
                }

                let didModify = try transform(&jsonObject)
                if didModify {
                    let encoded = try JSONSerialization.data(withJSONObject: jsonObject, options: [])
                    try encoded.write(to: targetURL, options: [.atomic])
                }
            } catch {
                operationError = error
            }
        }

        if let coordinationError {
            throw coordinationError
        }
        if let operationError {
            throw operationError
        }
    }
}
