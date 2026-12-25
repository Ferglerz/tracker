import Foundation

struct HistoryEntry: Codable, Hashable {
    var quantity: Double
    var goal: Double
    var note: String? = nil
    var updatedAt: Double? = nil
}

struct HabitEffect: Codable, Hashable {
    var targetHabitId: String
    var amount: Double
}

struct WidgetAssignment: Codable, Hashable {
    var type: String
    var order: Int
}

struct WidgetsData: Codable, Hashable {
    var assignments: [WidgetAssignment]
}

enum HabitType: String, Codable {
    case checkbox
    case quantity
}

struct Habit: Codable, Identifiable, Hashable {
    let id: String
    var name: String
    var type: HabitType
    var unit: String?
    var goal: Double
    var bgColor: String
    var icon: String?
    var quantity: Double
    var history: [String: HistoryEntry]
    var listOrder: Int?
    var widgets: WidgetsData?
    var frequency: String? = nil
    var effects: [HabitEffect]? = nil
}

/// Decodes an array of habits resiliently so one malformed item never blanks all widgets.
private struct LossyHabitList: Decodable {
    let habits: [Habit]

    private enum CodingKeys: String, CodingKey {
        case habits
    }

    private struct AnyDecodable: Decodable {}

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        var arrayContainer = try container.nestedUnkeyedContainer(forKey: .habits)
        var decoded: [Habit] = []
        while !arrayContainer.isAtEnd {
            if let habit = try? arrayContainer.decode(Habit.self) {
                decoded.append(habit)
            } else {
                _ = try? arrayContainer.decode(AnyDecodable.self)
            }
        }
        self.habits = decoded
    }
}

final class IonicStorageManager {
    static let shared = IonicStorageManager()

    private init() {}

    func loadHabits() throws -> [Habit] {
        guard let rawString = try SharedAppGroupStore.shared.readString(
            forKey: SharedAppGroupStore.habitsKey
        ),
        let data = rawString.data(using: .utf8) else {
            return []
        }

        let parsed = try JSONDecoder().decode(LossyHabitList.self, from: data)
        return parsed.habits.sorted { ($0.listOrder ?? 0) < ($1.listOrder ?? 0) }
    }

    private static func roundQuantity(_ value: Double) -> Double {
        guard value.isFinite else { return 0 }
        let rounded = (value * 10000).rounded() / 10000
        return rounded == 0 ? 0 : rounded
    }

    private static func asDouble(_ value: Any?) -> Double? {
        if let d = value as? Double { return d }
        if let i = value as? Int { return Double(i) }
        if let n = value as? NSNumber { return n.doubleValue }
        return nil
    }

    /// Performs a lossless, cross-process coordinated JSON read-modify-write for a habit tap.
    /// Preserves all unknown/future JSON fields on root, habits, and history entries,
    /// propagates linked-habit effects with cycle protection, stamps `updatedAt`, and
    /// increments root `revision` so the main app merges cleanly on foreground.
    func updateHabitValue(habitId: String, value: Double, date: String) throws {
        let todayKey = Self.appHistoryDateKey(for: Date())
        let nowMs = floor(Date().timeIntervalSince1970 * 1000)

        try SharedAppGroupStore.shared.updateJSONObject(
            forKey: SharedAppGroupStore.habitsKey
        ) { root in
            guard var habits = root["habits"] as? [[String: Any]],
                  let sourceIdx = habits.firstIndex(where: { ($0["id"] as? String) == habitId }) else {
                return false
            }

            var sourceHabit = habits[sourceIdx]
            let sourceType = (sourceHabit["type"] as? String) ?? "checkbox"
            let sourceGoal = Self.asDouble(sourceHabit["goal"]) ?? 0
            var sourceHistory = (sourceHabit["history"] as? [String: Any]) ?? [:]
            var sourceEntry = (sourceHistory[date] as? [String: Any]) ?? [
                "quantity": 0.0,
                "goal": sourceGoal
            ]

            let oldSourceQty = Self.asDouble(sourceEntry["quantity"]) ?? 0
            let clampedSourceQty: Double = sourceType == "checkbox"
                ? (value > 0 ? 1 : 0)
                : max(0, Self.roundQuantity(value))
            let actualDelta = Self.roundQuantity(clampedSourceQty - oldSourceQty)

            if actualDelta == 0 {
                return false
            }

            sourceEntry["quantity"] = clampedSourceQty
            if sourceEntry["goal"] == nil {
                sourceEntry["goal"] = sourceGoal
            }
            sourceEntry["updatedAt"] = nowMs
            sourceHistory[date] = sourceEntry
            sourceHabit["history"] = sourceHistory
            if date == todayKey {
                sourceHabit["quantity"] = clampedSourceQty
            }
            habits[sourceIdx] = sourceHabit

            // Propagate linked-habit effects via BFS with visited guard.
            var visited: Set<String> = [habitId]
            var queue: [(habitId: String, delta: Double, newSourceQty: Double)] = [
                (habitId: habitId, delta: actualDelta, newSourceQty: clampedSourceQty)
            ]

            while !queue.isEmpty {
                let current = queue.removeFirst()
                guard let currentHabit = habits.first(where: { ($0["id"] as? String) == current.habitId }),
                      let effects = currentHabit["effects"] as? [[String: Any]],
                      !effects.isEmpty else {
                    continue
                }

                for effect in effects {
                    guard let targetId = effect["targetHabitId"] as? String,
                          let amount = Self.asDouble(effect["amount"]),
                          amount.isFinite, amount != 0,
                          !visited.contains(targetId),
                          let targetIdx = habits.firstIndex(where: { ($0["id"] as? String) == targetId }) else {
                        continue
                    }

                    visited.insert(targetId)
                    var targetHabit = habits[targetIdx]
                    let targetType = (targetHabit["type"] as? String) ?? "checkbox"
                    let targetGoal = Self.asDouble(targetHabit["goal"]) ?? 0
                    var targetHistory = (targetHabit["history"] as? [String: Any]) ?? [:]
                    var targetEntry = (targetHistory[date] as? [String: Any]) ?? [
                        "quantity": 0.0,
                        "goal": targetGoal
                    ]

                    let targetOldQty = Self.asDouble(targetEntry["quantity"]) ?? 0
                    let rawTargetDelta = Self.roundQuantity(current.delta * amount)
                    guard rawTargetDelta != 0 else { continue }

                    let targetNewQty: Double
                    if targetType == "checkbox" {
                        if rawTargetDelta > 0 {
                            targetNewQty = 1
                        } else {
                            targetNewQty = (current.newSourceQty <= 0 || amount < 0) ? 0 : targetOldQty
                        }
                    } else {
                        targetNewQty = max(0, Self.roundQuantity(targetOldQty + rawTargetDelta))
                    }

                    let targetActualDelta = Self.roundQuantity(targetNewQty - targetOldQty)
                    guard targetActualDelta != 0 else { continue }

                    targetEntry["quantity"] = targetNewQty
                    if targetEntry["goal"] == nil {
                        targetEntry["goal"] = targetGoal
                    }
                    targetEntry["updatedAt"] = nowMs
                    targetHistory[date] = targetEntry
                    targetHabit["history"] = targetHistory
                    if date == todayKey {
                        targetHabit["quantity"] = targetNewQty
                    }
                    habits[targetIdx] = targetHabit
                    queue.append((habitId: targetId, delta: targetActualDelta, newSourceQty: targetNewQty))
                }
            }

            root["habits"] = habits
            let currentRevision = Int(Self.asDouble(root["revision"]) ?? 0)
            root["revision"] = currentRevision + 1
            if root["schemaVersion"] == nil {
                root["schemaVersion"] = 1
            }
            return true
        }
    }

    func updateHabitValue(habitId: String, value: Double) throws {
        try updateHabitValue(habitId: habitId, value: value, date: Self.appHistoryDateKey(for: Date()))
    }

    /// Computes period-aware total matching JS `getPeriodProgress` (daily, Monday-start weekly, monthly).
    static func periodQuantity(for habit: Habit, on date: Date) -> Double {
        let frequency = habit.frequency ?? "daily"
        if frequency == "daily" {
            return habit.history[appHistoryDateKey(for: date)]?.quantity ?? 0
        }

        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone.current
        cal.firstWeekday = 2 // Monday, matching JS startOfWeek(..., { weekStartsOn: 1 })

        let startDate: Date
        let endDate: Date

        if frequency == "weekly" {
            let comps = cal.dateComponents([.yearForWeekOfYear, .weekOfYear], from: date)
            guard let weekStart = cal.date(from: comps),
                  let weekEnd = cal.date(byAdding: .day, value: 6, to: weekStart) else {
                return habit.history[appHistoryDateKey(for: date)]?.quantity ?? 0
            }
            startDate = weekStart
            endDate = weekEnd
        } else {
            let comps = cal.dateComponents([.year, .month], from: date)
            guard let monthStart = cal.date(from: comps),
                  let range = cal.range(of: .day, in: .month, for: monthStart),
                  let monthEnd = cal.date(byAdding: .day, value: range.count - 1, to: monthStart) else {
                return habit.history[appHistoryDateKey(for: date)]?.quantity ?? 0
            }
            startDate = monthStart
            endDate = monthEnd
        }

        var total: Double = 0
        var cursor = startDate
        while cursor <= endDate {
            total += habit.history[appHistoryDateKey(for: cursor)]?.quantity ?? 0
            guard let next = cal.date(byAdding: .day, value: 1, to: cursor) else { break }
            cursor = next
        }
        return roundQuantity(total)
    }

    /// Matches JS `formatDateString`, which uses the device's local calendar day.
    static func appHistoryDateKey(for date: Date) -> String {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone.current
        let y = cal.component(.year, from: date)
        let m = cal.component(.month, from: date)
        let d = cal.component(.day, from: date)
        return String(format: "%04d-%02d-%02d", y, m, d)
    }
}
