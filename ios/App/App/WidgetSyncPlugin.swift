import Foundation
import UIKit
import Capacitor
import WidgetKit

/// Local Capacitor 8 plugin replacing capacitor-widgetsbridge-plugin.
/// Uses SharedAppGroupStore (NSFileCoordinator + atomic JSON file) with proper
/// nil handling on missing keys and UIApplication background-task protection.
@objc(WidgetSyncPlugin)
public class WidgetSyncPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "WidgetSyncPlugin"
    public let jsName = "WidgetSync"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getItem", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setItem", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "removeItem", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "reloadAllTimelines", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "reloadTimelines", returnType: CAPPluginReturnPromise),
    ]

    private let ioQueue = DispatchQueue(label: "io.ionic.tracker.widgetsync", qos: .userInitiated)

    private func store(for group: String) -> SharedAppGroupStore {
        if group == SharedAppGroupStore.appGroupId {
            return .shared
        }
        return SharedAppGroupStore(groupId: group)
    }

    private func beginBackgroundWork(name: String) -> UIBackgroundTaskIdentifier {
        var taskId: UIBackgroundTaskIdentifier = .invalid
        let startBlock = {
            taskId = UIApplication.shared.beginBackgroundTask(withName: name) {
                if taskId != .invalid {
                    UIApplication.shared.endBackgroundTask(taskId)
                    taskId = .invalid
                }
            }
        }
        if Thread.isMainThread {
            startBlock()
        } else {
            DispatchQueue.main.sync(execute: startBlock)
        }
        return taskId
    }

    private func endBackgroundWork(_ taskId: UIBackgroundTaskIdentifier) {
        guard taskId != .invalid else { return }
        DispatchQueue.main.async {
            UIApplication.shared.endBackgroundTask(taskId)
        }
    }

    @objc func getItem(_ call: CAPPluginCall) {
        guard let key = call.getString("key") else {
            call.reject("Key must be provided")
            return
        }
        let group = call.getString("group") ?? SharedAppGroupStore.appGroupId

        ioQueue.async {
            do {
                let value = try self.store(for: group).readString(forKey: key)
                if let value {
                    call.resolve(["results": value])
                } else {
                    call.resolve(["results": NSNull()])
                }
            } catch {
                call.reject("Failed to read item: \(error.localizedDescription)", nil, error)
            }
        }
    }

    @objc func setItem(_ call: CAPPluginCall) {
        guard let key = call.getString("key") else {
            call.reject("Key must be provided")
            return
        }
        guard let value = call.getString("value") else {
            call.reject("Value must be provided")
            return
        }
        let group = call.getString("group") ?? SharedAppGroupStore.appGroupId

        let taskId = beginBackgroundWork(name: "WidgetSync.setItem")
        ioQueue.async {
            defer { self.endBackgroundWork(taskId) }
            do {
                try self.store(for: group).writeString(value, forKey: key)
                call.resolve(["results": true])
            } catch {
                call.reject("Failed to write item: \(error.localizedDescription)", nil, error)
            }
        }
    }

    @objc func removeItem(_ call: CAPPluginCall) {
        guard let key = call.getString("key") else {
            call.reject("Key must be provided")
            return
        }
        let group = call.getString("group") ?? SharedAppGroupStore.appGroupId

        let taskId = beginBackgroundWork(name: "WidgetSync.removeItem")
        ioQueue.async {
            defer { self.endBackgroundWork(taskId) }
            do {
                try self.store(for: group).removeItem(forKey: key)
                call.resolve(["results": true])
            } catch {
                call.reject("Failed to remove item: \(error.localizedDescription)", nil, error)
            }
        }
    }

    @objc func reloadAllTimelines(_ call: CAPPluginCall) {
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve(["results": true])
    }

    @objc func reloadTimelines(_ call: CAPPluginCall) {
        guard let ofKind = call.getString("ofKind") else {
            call.reject("ofKind must be provided")
            return
        }
        WidgetCenter.shared.reloadTimelines(ofKind: ofKind)
        call.resolve(["results": true])
    }
}
